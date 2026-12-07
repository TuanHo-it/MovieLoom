import os
import sys
import io
import argparse
from datetime import datetime
from collections import defaultdict
from math import sqrt, log2
import numpy as np
import pymysql

# Setup utf-8 output encoding safely
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')
else:
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

# Database configuration
DB_HOST = os.getenv("DB_HOST", "localhost")
DB_PORT = int(os.getenv("DB_PORT", "3306"))
DB_USER = os.getenv("DB_USER", "root")
DB_PASS = os.getenv("DB_PASS", "01238780545")
DB_NAME = os.getenv("DB_NAME", "movieloom_db")

def load_temporal_ratings():
    conn = pymysql.connect(
        host=DB_HOST,
        port=DB_PORT,
        user=DB_USER,
        password=DB_PASS,
        database=DB_NAME,
        charset="utf8mb4"
    )
    try:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT user_id, movie_id, score, created_at 
                FROM movie_ratings 
                WHERE score IS NOT NULL 
                ORDER BY user_id ASC, created_at ASC
            """)
            rows = cur.fetchall()

            cur.execute("SELECT id, title FROM movies")
            movie_titles = dict(cur.fetchall())
    finally:
        conn.close()

    # 1. Khu trung lap: Neu 1 user danh gia cung 1 phim nhieu lan, giu lai ban ghi moi nhat
    latest_ratings = {}
    for u, m, s, t in rows:
        latest_ratings[(int(u), int(m))] = (float(s), t)

    user_history = defaultdict(list)
    for (u, m), (s, t) in latest_ratings.items():
        user_history[u].append((m, s, t))

    # Sap xep lich su cua tung user tang dan theo created_at
    for u in user_history:
        user_history[u].sort(key=lambda x: x[2])

    return user_history, movie_titles

def dcg_at_k(relevance_scores, k):
    dcg = 0.0
    for i, rel in enumerate(relevance_scores[:k]):
        if rel > 0:
            dcg += (2**rel - 1) / log2(i + 2)
    return dcg

def ndcg_at_k(recommended_ids, test_items, k, rel_threshold=7.0):
    """
    Thong nhat dinh nghia Relevance giua NDCG va Precision/Recall/HitRate/MAP:
    - Neu s < rel_threshold: rel = 0.0 (khong tinh la item thich hop)
    - Neu s >= rel_threshold: rel = s - rel_threshold + 1.0 (7->1, 8->2, 9->3, 10->4)
    - Ideal DCG chi tinh tren cac item thuc su thoa man s >= rel_threshold.
    """
    actual_rels = []
    for mid in recommended_ids[:k]:
        if mid in test_items and test_items[mid] >= rel_threshold:
            s = test_items[mid]
            rel = s - rel_threshold + 1.0
        else:
            rel = 0.0
        actual_rels.append(rel)

    dcg = dcg_at_k(actual_rels, k)

    # Ideal ranking: chi lay cac tac pham nguoi dung thuc su thich (score >= rel_threshold)
    ideal_rels = sorted(
        [s - rel_threshold + 1.0 for s in test_items.values() if s >= rel_threshold],
        reverse=True
    )
    idcg = dcg_at_k(ideal_rels, k)

    if idcg > 0:
        return dcg / idcg
    return 0.0

def run_temporal_evaluation(train_ratio=0.8, threshold=7.0):
    user_history, movie_titles = load_temporal_ratings()
    total_users = len(user_history)
    total_ratings = sum(len(h) for h in user_history.values())

    print("\n" + "=" * 88)
    print(" PIPELINE ĐÁNH GIÁ THUẬT TOÁN COLLABORATIVE FILTERING THEO CHUỖI THỜI GIAN")
    print(f"   Dữ liệu: {total_ratings} ratings (đã khử trùng) | {total_users} users | Phân tách: {int(train_ratio*100)}% Train - {int((1-train_ratio)*100)}% Test")
    print(f"   Chỉ số mục tiêu: NDCG@K, Precision@K, Recall@K, Hit Rate@K, MAP@K, MAE, RMSE")
    print("=" * 88)

    # 1. Phan chia tap du lieu theo thoi gian (created_at) cho tung user
    train_ratings = []
    test_ratings_by_user = {}
    test_flat = []

    for u, hist in user_history.items():
        n_train = max(1, int(len(hist) * train_ratio))
        train_ratings.extend([(u, m, s) for m, s, _ in hist[:n_train]])
        test_by_u = {m: s for m, s, _ in hist[n_train:]}
        test_ratings_by_user[u] = test_by_u
        test_flat.extend([(u, m, s) for m, s, _ in hist[n_train:]])

    print(f"-> Tập Train (Quá khứ trước mốc T) : {len(train_ratings)} ratings ({len(train_ratings)/total_ratings*100:.1f}%)")
    print(f"-> Tập Test  (Tương lai sau mốc T)  : {len(test_flat)} ratings ({len(test_flat)/total_ratings*100:.1f}%)")

    # 2. Xay dung ma tran rating tren tap Huan luyen
    train_ratings_by_user = defaultdict(dict)
    train_ratings_by_item = defaultdict(dict)
    for u, m, s in train_ratings:
        train_ratings_by_user[u][m] = s
        train_ratings_by_item[m][u] = s

    # Chong ro ri du lieu: Tinh toan hoan toan tren tap Train
    user_means = {u: sum(r.values()) / len(r) for u, r in train_ratings_by_user.items() if r}
    global_mean = sum(s for _, _, s in train_ratings) / len(train_ratings) if train_ratings else 6.5

    # Caching tuong dong Item-Item Adjusted Cosine
    sim_cache = {}

    def item_similarity_adjusted_cosine(first_id, second_id):
        if first_id == second_id:
            return 1.0, set()
        pair = (min(first_id, second_id), max(first_id, second_id))
        if pair in sim_cache:
            return sim_cache[pair]

        r1 = train_ratings_by_item.get(first_id, {})
        r2 = train_ratings_by_item.get(second_id, {})
        common = set(r1).intersection(r2)
        if len(common) < 2:
            sim_cache[pair] = (0.0, set())
            return 0.0, set()

        num, d1, d2 = 0.0, 0.0, 0.0
        for uid in common:
            um = user_means.get(uid, global_mean)
            diff1 = r1[uid] - um
            diff2 = r2[uid] - um
            num += (diff1 * diff2)
            d1 += (diff1 * diff1)
            d2 += (diff2 * diff2)
        denom = sqrt(d1) * sqrt(d2)
        sim = num / denom if denom > 0 else 0.0
        res = (sim, common)
        sim_cache[pair] = res
        return res

    # 4. Ham goi y chuan tuong tu collaborative_service.py
    catalog_movies = set(movie_titles.keys())

    def recommend_for_user(uid, top_k=10):
        u_ratings = train_ratings_by_user.get(uid, {})
        if not u_ratings:
            return []
        
        # Ung vien la cac phim trong catalog chua duoc xem trong train
        candidates = catalog_movies - set(u_ratings.keys())

        candidate_scores = []
        for cand in candidates:
            w_score = 0.0
            sim_tot = 0.0
            supp = set()
            for rated_m, score in u_ratings.items():
                sim, common = item_similarity_adjusted_cosine(cand, rated_m)
                if sim <= 0:
                    continue
                w_score += sim * score
                sim_tot += sim
                supp.update(common)
            if sim_tot > 0:
                pred = min(max(w_score / sim_tot, 1.0), 10.0)
                candidate_scores.append((cand, pred, len(supp)))

        candidate_scores.sort(key=lambda x: x[1], reverse=True)
        return candidate_scores[:top_k]

    # 5. Do luong xep hang Top-K (NDCG, Precision, Recall, Hit Rate, MAP)
    k_values = [3, 5, 10]
    metrics = {k: {"ndcg": [], "precision": [], "recall": [], "hit_rate": [], "map": []} for k in k_values}
    recommended_unique_items = set()

    eval_user_count = 0
    for u, test_items in test_ratings_by_user.items():
        if not test_items:
            continue

        relevant_test = {m: s for m, s in test_items.items() if s >= threshold}
        if not relevant_test:
            continue

        eval_user_count += 1
        recommendations = recommend_for_user(u, top_k=10)
        rec_ids = [m for m, _, _ in recommendations]

        for k in k_values:
            top_k_ids = rec_ids[:k]
            recommended_unique_items.update(top_k_ids)

            # Precision & Recall
            hits = len(set(top_k_ids).intersection(set(relevant_test.keys())))
            prec_k = hits / float(k)
            rec_k = hits / float(len(relevant_test))
            hr_k = 1.0 if hits > 0 else 0.0

            # MAP@K
            running_hits = 0
            sum_p = 0.0
            for rank_idx, r_item in enumerate(top_k_ids):
                if r_item in relevant_test:
                    running_hits += 1
                    sum_p += running_hits / (rank_idx + 1)
            map_k = sum_p / min(len(relevant_test), k) if min(len(relevant_test), k) > 0 else 0.0

            # NDCG@K
            ndcg_k = ndcg_at_k(top_k_ids, test_items, k, rel_threshold=threshold)

            metrics[k]["precision"].append(prec_k)
            metrics[k]["recall"].append(rec_k)
            metrics[k]["hit_rate"].append(hr_k)
            metrics[k]["map"].append(map_k)
            metrics[k]["ndcg"].append(ndcg_k)

    # 6. Do luong sai so du doan diem so (MAE & RMSE)
    abs_errors = []
    sq_errors = []
    cf_covered_count = 0
    overall_tp = 0
    overall_fp = 0
    overall_fn = 0
    overall_tn = 0

    for u, m, actual in test_flat:
        u_ratings = train_ratings_by_user.get(u, {})
        u_mean = user_means.get(u, global_mean)

        w_score, sim_tot = 0.0, 0.0
        for rated_m, score in u_ratings.items():
            sim, _ = item_similarity_adjusted_cosine(m, rated_m)
            if sim > 0:
                w_score += sim * score
                sim_tot += sim

        if sim_tot > 0:
            pred = min(max(w_score / sim_tot, 1.0), 10.0)
            cf_covered_count += 1
        else:
            pred = u_mean

        err = actual - pred
        abs_errors.append(abs(err))
        sq_errors.append(err * err)

        actual_pos = (actual >= threshold)
        pred_pos = (pred >= threshold)

        if actual_pos and pred_pos:
            overall_tp += 1
        elif not actual_pos and pred_pos:
            overall_fp += 1
        elif actual_pos and not pred_pos:
            overall_fn += 1
        else:
            overall_tn += 1

    mae = np.mean(abs_errors)
    rmse = sqrt(np.mean(sq_errors))
    coverage = (cf_covered_count / len(test_flat)) * 100.0
    prec_all = (overall_tp / (overall_tp + overall_fp)) * 100.0 if (overall_tp + overall_fp) > 0 else 0.0
    rec_all = (overall_tp / (overall_tp + overall_fn)) * 100.0 if (overall_tp + overall_fn) > 0 else 0.0
    f1_all = 2 * (prec_all * rec_all) / (prec_all + rec_all) if (prec_all + rec_all) > 0 else 0.0
    acc_all = ((overall_tp + overall_tn) / len(test_flat)) * 100.0 if test_flat else 0.0

    print("\n" + "=" * 88)
    print("1. KẾT QUẢ ĐÁNH GIÁ XẾP HẠNG TOP-K (COLLABORATIVE FILTERING RANKING METRICS)")
    print("=" * 88)
    print(f"{'Chỉ số (Metric)':<20} | {'K = 3':<18} | {'K = 5':<18} | {'K = 10':<18}")
    print("-" * 88)
    print(f"{'• NDCG@K':<20} | {np.mean(metrics[3]['ndcg']):<18.4f} | {np.mean(metrics[5]['ndcg']):<18.4f} | {np.mean(metrics[10]['ndcg']):<18.4f}")
    print(f"{'• Precision@K':<20} | {np.mean(metrics[3]['precision'])*100:<17.2f}% | {np.mean(metrics[5]['precision'])*100:<17.2f}% | {np.mean(metrics[10]['precision'])*100:<17.2f}%")
    print(f"{'• Recall@K':<20} | {np.mean(metrics[3]['recall'])*100:<17.2f}% | {np.mean(metrics[5]['recall'])*100:<17.2f}% | {np.mean(metrics[10]['recall'])*100:<17.2f}%")
    print(f"{'• Hit Rate@K':<20} | {np.mean(metrics[3]['hit_rate'])*100:<17.2f}% | {np.mean(metrics[5]['hit_rate'])*100:<17.2f}% | {np.mean(metrics[10]['hit_rate'])*100:<17.2f}%")
    print(f"{'• MAP@K':<20} | {np.mean(metrics[3]['map'])*100:<17.2f}% | {np.mean(metrics[5]['map'])*100:<17.2f}% | {np.mean(metrics[10]['map'])*100:<17.2f}%")
    print("-" * 88)
    print(f"-> Độ phủ danh mục kho phim (Catalog Coverage): Đã đề xuất {len(recommended_unique_items)} phim độc nhất ({len(recommended_unique_items)/len(catalog_movies)*100:.2f}% kho {len(catalog_movies)} phim)")

    print("\n" + "=" * 88)
    print(f"2. MA TRẬN NHẦM LẪN (DỰ ĐOÁN ĐIỂM SỐ TRÊN TẬP TEST @θ ≥ {threshold})")
    print("=" * 88)
    print(f"{'':<30} | {'Thực tế Thích (≥ 7.0)':<25} | {'Thực tế Không thích (< 7.0)':<25}")
    print("-" * 88)
    print(f"{'Dự đoán Thích (≥ 7.0)':<30} | {f'TP = {overall_tp}':<25} | {f'FP = {overall_fp}':<25}")
    print(f"{'Dự đoán Không thích (< 7.0)':<30} | {f'FN = {overall_fn}':<25} | {f'TN = {overall_tn}':<25}")
    print("-" * 88)
    print(f"  • True Positive  (TP) : {overall_tp:<4} (Dự đoán đúng phim user thích)")
    print(f"  • False Positive (FP) : {overall_fp:<4} (Dự đoán nhầm phim user không thích)")
    print(f"  • False Negative (FN) : {overall_fn:<4} (Bỏ sót phim hay đúng gu user)")
    print(f"  • True Negative  (TN) : {overall_tn:<4} (Nhận diện đúng phim không thích)")
    print(f"  --> Precision : {prec_all:.2f}% | Recall : {rec_all:.2f}% | F1-Score : {f1_all:.2f}% | Accuracy : {acc_all:.2f}%")

    print("\n" + "=" * 88)
    print("3. ĐÁNH GIÁ SAI SỐ DỰ ĐOÁN ĐIỂM (RATING PREDICTION ERRORS)")
    print("=" * 88)
    print(f"  • MAE  (Mean Absolute Error)     : {mae:.4f} (Độ lệch trung bình khoảng ~{mae:.2f} điểm)")
    print(f"  • RMSE (Root Mean Squared Error)  : {rmse:.4f} (Độ phạt sai số bình phương chuẩn)")
    print(f"  • Tỷ lệ độ phủ CF trên Test Set   : {cf_covered_count}/{len(test_flat)} ({coverage:.2f}%)")
    print("=" * 88 + "\n")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Đánh giá CF theo chuỗi thời gian created_at")
    parser.add_argument("--train_ratio", type=float, default=0.8, help="Tỷ lệ tập train (mặc định 0.8)")
    parser.add_argument("--threshold", type=float, default=7.0, help="Ngưỡng điểm yêu thích (mặc định 7.0)")
    args = parser.parse_args()
    run_temporal_evaluation(args.train_ratio, args.threshold)
