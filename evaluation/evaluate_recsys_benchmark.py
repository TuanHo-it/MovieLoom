# Danh gia cac bo xep hang MovieLoom tren cung ban chup du lieu chia theo thoi gian

import argparse
from collections import defaultdict
from contextlib import closing
from datetime import datetime
from math import log2
import os
from pathlib import Path
import re
from statistics import mean
import sqlite3
import sys

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "recommend-service"))

import collaborative
import hybrid
import main as recommend_service

KS = (3, 5, 10, 12)
MODELS = ("CB", "CF", "Hybrid", "Hybrid + boost")
DUMP_TABLES = ("movie_ratings", "bookings")
MYSQL_STRING = re.compile(r"'(?:[^'\\]|\\.)*'")


def sqlite_snapshot(path):
    # Nap hai bang benchmark tu ban sao MySQL trong repo
    db = sqlite3.connect(":memory:")
    try:
        with path.open(encoding="utf-8-sig") as source:
            for line in source:
                for table in DUMP_TABLES:
                    if line.startswith(f"CREATE TABLE `{table}` ("):
                        columns = []
                        for definition in source:
                            if definition.startswith(")"):
                                break
                            if match := re.match(r"\s+`(\w+)`", definition):
                                columns.append(match[1])
                        db.execute(f"CREATE TABLE {table} ({', '.join(columns)})")
                        break
                    if line.startswith(f"INSERT INTO `{table}` VALUES "):
                        # Chuyen cach thoat dau nhay cua MySQL sang cach viet hai dau nhay don cua SQLite
                        def quote(match):
                            literal = re.sub(r"\\(.)", r"\1", match[0][1:-1])
                            return "'" + literal.replace("'", "''") + "'"

                        sql = MYSQL_STRING.sub(quote, line) if "\\" in line else line
                        db.execute(sql)
                        break
        db.commit()
        return db
    except Exception:
        db.close()
        raise


def mysql_rows(args):
    import pymysql

    settings = {
        "host": os.getenv("BENCHMARK_DB_HOST", "localhost"),
        "port": int(os.getenv("BENCHMARK_DB_PORT", "3307")),
        "user": os.getenv("BENCHMARK_DB_USER", "root"),
        "password": os.getenv("BENCHMARK_DB_PASSWORD", ""),
        "connect_timeout": 5,
    }
    ratings_schema = os.getenv("BENCHMARK_RATINGS_SCHEMA", "movieloom_interaction_db")
    tickets_schema = os.getenv("BENCHMARK_TICKETS_SCHEMA", "movieloom_ticket_db")

    def fetch(cursor, database, query, *extra_params):
        cursor.connection.select_db(database)
        cursor.execute(query, (args.first_user_id, args.first_user_id + args.users, *extra_params))
        return cursor.fetchall()

    with closing(pymysql.connect(**settings)) as db, db.cursor() as cursor:
        return (
            fetch(cursor, ratings_schema, RATING_QUERY.format(p="%s")),
            fetch(cursor, tickets_schema, BOOKING_QUERY.format(p="%s"), BOOKING_ID_PATTERN),
        )


RATING_QUERY = """
    SELECT user_id, movie_id, score, created_at, updated_at
    FROM movie_ratings WHERE user_id >= {p} AND user_id < {p} AND score IS NOT NULL
"""
BOOKING_QUERY = """
    SELECT user_id, movie_id, booked_at, payment_time
    FROM bookings
    WHERE CAST(user_id AS DECIMAL) >= {p} AND CAST(user_id AS DECIMAL) < {p}
      AND status = 'CONFIRMED' AND id LIKE {p} ESCAPE '!'
"""
BOOKING_ID_PATTERN = "BK!_BENCHMARK!_%"


def load_rows(args):
    if args.mysql:
        return mysql_rows(args)
    bounds = (args.first_user_id, args.first_user_id + args.users)
    with closing(sqlite_snapshot(args.dump)) as db:
        return (
            db.execute(RATING_QUERY.format(p="?"), bounds).fetchall(),
            db.execute(BOOKING_QUERY.format(p="?"), (*bounds, BOOKING_ID_PATTERN)).fetchall(),
        )


def effective_time(created_at, updated_at):
    # Dung thoi diem cap nhat danh gia hoac thanh toan ve neu muon hon luc tao ban ghi
    return max(datetime.fromisoformat(str(value)) for value in (created_at, updated_at) if value)


def temporal_split(rating_rows, booking_rows, ratio):
    latest = {}
    for user, movie, score, created, updated in rating_rows:
        key = (int(user), int(movie))
        entry = (effective_time(created, updated), float(score))
        if key not in latest or entry[0] >= latest[key][0]:
            latest[key] = entry
    timestamps = sorted(timestamp for timestamp, _ in latest.values())
    if len(timestamps) < 2:
        raise ValueError("Cần ít nhất hai lượt đánh giá để chia tập theo thời gian.")
    cutoff = timestamps[int(len(timestamps) * ratio)]
    train, test, bookings = defaultdict(dict), defaultdict(dict), defaultdict(list)
    for (user, movie), (timestamp, score) in sorted(latest.items()):
        target = train if timestamp < cutoff else test
        target[user][movie] = score
    for user, movie, booked_at, payment_time in booking_rows:
        if effective_time(booked_at, payment_time) < cutoff:
            bookings[int(user)].append(int(movie))
    return cutoff, train, test, bookings


def ranking_metrics(ranked, relevant, k, threshold):
    gains = [2 ** (score - threshold + 1) - 1 for score in relevant.values()]
    ideal = sum(gain / log2(i + 2) for i, gain in enumerate(sorted(gains, reverse=True)[:k]))
    dcg, hits, ap = 0.0, 0, 0.0
    for i, movie in enumerate(ranked[:k]):
        if movie in relevant:
            hits += 1
            dcg += (2 ** (relevant[movie] - threshold + 1) - 1) / log2(i + 2)
            ap += hits / (i + 1)
    return (hits / k, hits / len(relevant), dcg / ideal, float(hits > 0), ap / min(k, len(relevant)))


def rank_user(user, ratings, booked, context, snapshot):
    signals = hybrid.build_booking_signals(booked, context)
    params = dict(context=context, snapshot=snapshot, top_k=max(KS))
    cb = hybrid.rank_hybrid_recommendations(
        user, ratings, signals, **params, custom_alpha=1.0, booking_boost=False
    )
    cf = collaborative.recommend_item_based(user, top_k=max(KS), snapshot=snapshot)
    hybrid_base = hybrid.rank_hybrid_recommendations(user, ratings, signals, **params, booking_boost=False)
    hybrid_boosted = (
        hybrid.rank_hybrid_recommendations(user, ratings, signals, **params)
        if signals[1] or signals[2] else hybrid_base
    )
    return dict(zip(MODELS, (
        [item.id for item in cb.recommendations],
        [item.movie_id for item in cf],
        [item.id for item in hybrid_base.recommendations],
        [item.id for item in hybrid_boosted.recommendations],
    ), strict=True))


def summarize(group, catalog_size):
    for k in KS:
        for model in MODELS:
            averages = np.asarray([metrics[model][k] for _, metrics in group]).mean(axis=0)
            precision, recall, ndcg, hit_rate, map_at_k = averages
            top_lists = [ranks[model][:k] for ranks, _ in group]
            full = mean(len(ranked) == k for ranked in top_lists)
            coverage = len({movie for ranked in top_lists for movie in ranked}) / catalog_size
            print(
                f"{k:2}  {model:15} {precision:8.2%} {recall:8.2%} {ndcg:8.4f}"
                f" {hit_rate:8.2%} {map_at_k:8.4f} {full:8.2%} {coverage:8.2%}"
            )

    print("\nBooking boost (chênh lệch theo từng user, bootstrap 95% CI cho ΔNDCG)")
    rng = np.random.default_rng(42)
    resamples = rng.integers(len(group), size=(10000, len(group)))
    for k in KS:
        differences = np.asarray([
            np.subtract(metrics["Hybrid + boost"][k], metrics["Hybrid"][k]) for _, metrics in group
        ])
        ndcg_deltas = differences[:, 2]
        lo, hi = np.quantile(ndcg_deltas[resamples].mean(axis=1), (0.025, 0.975))
        changed = sum(r["Hybrid"][:k] != r["Hybrid + boost"][:k] for r, _ in group)
        improve = np.count_nonzero(ndcg_deltas > 1e-12)
        decline = np.count_nonzero(ndcg_deltas < -1e-12)
        print(
            f"@{k:<2}  ΔPrecision {differences[:, 0].mean() * 100:+.2f} pp"
            f"  ΔNDCG {ndcg_deltas.mean():+.4f} [{lo:+.4f}, {hi:+.4f}]"
            f"  đổi Top-K {changed}/{len(group)}  NDCG tăng/giảm {improve}/{decline}"
        )


def evaluate(args):
    rating_rows, booking_rows = load_rows(args)
    cutoff, train, test, bookings = temporal_split(rating_rows, booking_rows, args.train_ratio)
    recommend_service.load_artifacts(allow_missing=False)
    context = hybrid.ensure_context_loaded()
    catalog = context.id_to_idx
    snapshot = collaborative.set_cache_data(train)
    groups = {"Tất cả": [], "Có vé trước cutoff": [], "Không có vé trước cutoff": []}
    excluded_booked = excluded_catalog = 0
    for user in sorted(test):
        ratings = train.get(user, {})
        booked = bookings.get(user, [])
        booked_set = set(booked)
        relevant = {}
        for movie, score in test[user].items():
            if score < args.threshold:
                continue
            if movie not in catalog:
                excluded_catalog += 1
            elif movie in booked_set:
                excluded_booked += 1
            else:
                relevant[movie] = score
        if not relevant:
            continue

        ranks = rank_user(user, ratings, booked, context, snapshot)
        metrics = {
            model: {k: ranking_metrics(items, relevant, k, args.threshold) for k in KS}
            for model, items in ranks.items()
        }
        groups["Tất cả"].append((ranks, metrics))
        group_name = "Có vé trước cutoff" if booked else "Không có vé trước cutoff"
        groups[group_name].append((ranks, metrics))

    print(f"Nguồn: {'MySQL' if args.mysql else str(args.dump) + ' (SQLite)'}")
    print(
        f"Dữ liệu DB: {len(set(train) | set(test))} users, {len(rating_rows)} rating rows, "
        f"{len(booking_rows)} vé benchmark CONFIRMED, {len(catalog)} phim trong catalog"
    )
    print(
        f"Cutoff chung: {cutoff} | train/test: {sum(map(len, train.values()))}/"
        f"{sum(map(len, test.values()))} cặp user-phim | {sum(map(len, bookings.values()))} vé trước cutoff"
    )
    print(
        f"Tập test: {len(test)} users, {len(groups['Tất cả'])} có phim phù hợp "
        f"(rating >= {args.threshold:g}); bỏ {excluded_booked} nhãn đã đặt vé và "
        f"{excluded_catalog} nhãn ngoài catalog."
    )
    if not groups["Tất cả"]:
        raise ValueError("Tập test không có người dùng đủ điều kiện tính Top-K.")
    for name, group in groups.items():
        if group:
            print(f"\n{name} ({len(group)} users)")
            print(" K  Mô hình          Precision   Recall     NDCG  HitRate      MAP   Full-K Coverage")
            summarize(group, len(catalog))


def main():
    parser = argparse.ArgumentParser(
        description="Evaluate the MovieLoom rankers on a shared, time-ordered database snapshot."
    )
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--dump", type=Path, default=ROOT / "data.sql")
    source.add_argument("--mysql", action="store_true", help="Đọc MySQL qua BENCHMARK_DB_*.")
    parser.add_argument("--users", type=int, default=100)
    parser.add_argument("--first-user-id", type=int, default=1)
    parser.add_argument("--train-ratio", type=float, default=0.8)
    parser.add_argument("--threshold", type=float, default=7.0)
    args = parser.parse_args()
    if args.users < 1 or args.first_user_id < 1 or not 0 < args.train_ratio < 1 or not 1 <= args.threshold <= 10:
        parser.error("Cần user ID dương, 0 < train-ratio < 1 và threshold trong [1, 10].")
    evaluate(args)


if __name__ == "__main__":
    main()
