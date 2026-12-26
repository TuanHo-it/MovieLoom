"""Bảng 6.6 – phát lại các trạng thái vé với bộ xếp hạng thật, không ghi đơn."""

import argparse
from collections import defaultdict
from contextlib import closing
import json
from pathlib import Path
import sys
from zipfile import ZipFile

from _common import K, ROOT, check_list, title
from evaluate_recsys_benchmark import RATING_QUERY, collaborative, hybrid, recommend_service, sqlite_snapshot

sys.path.insert(0, str(ROOT / "scripts"))
from verify_movie_consistency import dump_ids

RATED = 157336  # Interstellar
BOOKED = 62     # 2001: A Space Odyssey


def replay(dump, ctx):
    # Tái hiện thao tác của tài khoản mới với toàn bộ lịch sử của 100 tài khoản mẫu.
    # Mốc chia trong phép đo dự báo ở Bảng 6.1 không áp dụng cho Bảng 6.6.
    ratings = defaultdict(dict)
    with closing(sqlite_snapshot(dump)) as db:
        for uid, mid, score, _, _ in db.execute(RATING_QUERY.format(p="?"), (1, 101)):
            ratings[int(uid)][int(mid)] = float(score)
    catalog = set(dump_ids(dump))
    user = 101
    history = ratings[user]

    def rank(status=None):
        confirmed = [BOOKED] if status == "CONFIRMED" else []
        result = hybrid.rank_hybrid_recommendations(
            user, history, hybrid.build_booking_signals(confirmed, ctx),
            context=ctx, top_k=K + 5, snapshot=collaborative.set_cache_data(ratings)
        )
        ids = [item.id for item in result.recommendations if item.id in catalog][:K]
        check_list(RATED if history else None, ids)
        return ids

    cold = rank()
    history[RATED] = 5
    rank()
    history[RATED] = 8
    before, pending, paid = rank(), rank("PENDING_PAYMENT"), rank("CONFIRMED")
    if before != pending or BOOKED not in pending or BOOKED in paid:
        raise ValueError("Kiểm tra lại tác động của trạng thái vé lên danh sách gợi ý.")
    print("Tài khoản mới, phim đầu tiên:", title(ctx, cold[0]))
    print("Bảng 6.6 | Phim | Trước khi đặt | Chờ thanh toán | Đã xác nhận")
    for mid in (BOOKED, 118340, 13475, 105):
        ranks = [ids.index(mid) + 1 if mid in ids else "–" for ids in (before, pending, paid)]
        print(title(ctx, mid), *ranks, sep=" | ")
    print("Số vị trí giữ nguyên khi chờ thanh toán:", sum(a == b for a, b in zip(before, pending)))
    return cold, before, pending, paid


def compare_evidence(path, lists):
    # Chỉ đọc 3 tệp kết quả API, không giải nén hoặc in dữ liệu tài khoản.
    with ZipFile(path) as archive:
        def read(name):
            return json.loads(archive.read(name).decode("utf-8-sig"))

        explore = read("explore.json")
        entries = [explore["cold"], explore["nextone"], read("race.json")["recommendPending"],
                   read("replay.json")["afterRec"]]
    for label, entry, ids in zip(("Mới", "Trước", "Chờ", "Xác nhận"), entries, lists, strict=True):
        if entry["http"] != 200 or entry["user_id"] != entries[0]["user_id"]:
            raise ValueError(f"Minh chứng không cùng tài khoản hoặc lỗi HTTP ở bước {label}")
        if entry["films"] != ids:
            raise ValueError(f"{label}: danh sách phát lại {ids} khác minh chứng {entry['films']}")
    print("Khớp thứ tự cả 12 phim trong từng phản hồi API đã lưu ở 4 trạng thái.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dump", type=Path, default=ROOT / "data.sql")
    parser.add_argument("--evidence", type=Path, help="Tệp ZIP minh chứng tích hợp v26, nếu có.")
    args = parser.parse_args()
    recommend_service.load_artifacts(allow_missing=False)
    lists = replay(args.dump, hybrid.ensure_context_loaded())
    if args.evidence:
        compare_evidence(args.evidence, lists)
