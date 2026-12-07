import os
import sys
import io
import argparse
import random
from collections import defaultdict
from math import sqrt
import pymysql

# Setup utf-8 encoding for console output
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

# Database configuration
DB_HOST = os.getenv("DB_HOST", "localhost")
DB_PORT = int(os.getenv("DB_PORT", "3306"))
DB_USER = os.getenv("DB_USER", "root")
DB_PASS = os.getenv("DB_PASS", "01238780545")
DB_NAME = os.getenv("DB_NAME", "movieloom_db")

def load_ratings():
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
            cur.execute("SELECT user_id, movie_id, score FROM movie_ratings WHERE score IS NOT NULL")
            ratings = cur.fetchall()
            cur.execute("SELECT id, title FROM movies")
            movies = dict(cur.fetchall())
            cur.execute("SELECT id, email FROM users")
            users = dict(cur.fetchall())
    finally:
        conn.close()
    return ratings, movies, users

def item_similarity_adjusted_cosine(ratings_by_item, user_means, global_mean, first_id, second_id):
    r1 = ratings_by_item.get(first_id, {})
    r2 = ratings_by_item.get(second_id, {})
    common = set(r1).intersection(r2)

    # Dieu kien nguong: Can toi thieu 2 user chung cung danh gia
    if len(common) < 2:
        return 0.0

    numerator = 0.0
    d1 = 0.0
    d2 = 0.0

    for uid in common:
        um = user_means.get(uid, global_mean)
        diff1 = r1[uid] - um
        diff2 = r2[uid] - um
        numerator += (diff1 * diff2)
        d1 += (diff1 * diff1)
        d2 += (diff2 * diff2)

    denominator = sqrt(d1) * sqrt(d2)
    if denominator == 0:
        return 0.0
    return numerator / denominator

def predict_score(ratings_by_user, ratings_by_item, user_means, global_mean, uid, mid):
    u_ratings = ratings_by_user.get(uid, {})
    u_mean = user_means.get(uid, global_mean)

    weighted_score = 0.0
    similarity_total = 0.0

    for rated_mid, score in u_ratings.items():
        sim = item_similarity_adjusted_cosine(ratings_by_item, user_means, global_mean, mid, rated_mid)
        if sim > 0:
            weighted_score += sim * score
            similarity_total += sim

    if similarity_total > 0:
        pred = min(max(weighted_score / similarity_total, 1.0), 10.0)
        return pred, True  # True: Tinh duoc bang CF
    return u_mean, False  # False: Fallback ve trung binh user

def run_evaluation(n_folds=5, threshold=7.0, seed=42):
    random.seed(seed)
    all_ratings, movies, users = load_ratings()

    total_records = len(all_ratings)
    user_ratings = defaultdict(list)
    for u, m, s in all_ratings:
        user_ratings[u].append((m, float(s)))

    # Phan chia 5-Fold Cross Validation phan tang theo tung user
    fold_test = [[] for _ in range(n_folds)]
    fold_train = [[] for _ in range(n_folds)]

    for u, r_list in user_ratings.items():
        shuffled = list(r_list)
        random.shuffle(shuffled)
        for i, item in enumerate(shuffled):
            f = i % n_folds
            fold_test[f].append((u, item[0], item[1]))
            for other_f in range(n_folds):
                if other_f != f:
                    fold_train[other_f].append((u, item[0], item[1]))

    print("\n" + "=" * 86)
    print(f"📊 BÁO CÁO THỰC NGHIỆM ĐÁNH GIÁ THUẬT TOÁN ITEM-BASED COLLABORATIVE FILTERING")
    print(f"   Phương pháp kiểm định: {n_folds}-Fold Cross Validation | Ngưỡng yêu thích (\u03b8): \u2265 {threshold} \u2b50")
    print(f"   Dữ liệu: {total_records} đánh giá | {len(user_ratings)} người dùng | {len(set(m for _, m, _ in all_ratings))} bộ phim")
    print("=" * 86)

    fold_metrics = []

    # Toan bo danh sach loi gop
    overall_abs_all = []
    overall_sq_all = []
    overall_tp = 0
    overall_fp = 0
    overall_fn = 0
    overall_tn = 0

    cf_abs_all = []
    cf_sq_all = []
    cf_tp = 0
    cf_fp = 0
    cf_fn = 0
    cf_tn = 0

    for f in range(n_folds):
        train = fold_train[f]
        test = fold_test[f]

        train_user_dict = defaultdict(dict)
        train_item_dict = defaultdict(dict)
        for u, m, s in train:
            train_user_dict[u][m] = s
            train_item_dict[m][u] = s

        user_means = {u: sum(r.values()) / len(r) for u, r in train_user_dict.items() if r}
        global_mean = sum(s for _, _, s in train) / len(train)

        fold_abs = []
        fold_sq = []
        fold_cf_count = 0

        for u, m, actual in test:
            pred, is_cf = predict_score(train_user_dict, train_item_dict, user_means, global_mean, u, m)
            err = actual - pred

            # Tat ca items
            fold_abs.append(abs(err))
            fold_sq.append(err * err)
            overall_abs_all.append(abs(err))
            overall_sq_all.append(err * err)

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

            # Khi CF tinh duoc (Coverage)
            if is_cf:
                fold_cf_count += 1
                cf_abs_all.append(abs(err))
                cf_sq_all.append(err * err)
                if actual_pos and pred_pos:
                    cf_tp += 1
                elif not actual_pos and pred_pos:
                    cf_fp += 1
                elif actual_pos and not pred_pos:
                    cf_fn += 1
                else:
                    cf_tn += 1

        f_mae = sum(fold_abs) / len(fold_abs)
        f_rmse = sqrt(sum(fold_sq) / len(fold_sq))
        fold_metrics.append({
            "fold": f + 1,
            "train_size": len(train),
            "test_size": len(test),
            "cf_coverage": fold_cf_count,
            "mae": f_mae,
            "rmse": f_rmse
        })

    # Tinh toan ket qua tong hop
    mae_all = sum(overall_abs_all) / len(overall_abs_all)
    rmse_all = sqrt(sum(overall_sq_all) / len(overall_sq_all))
    prec_all = overall_tp / (overall_tp + overall_fp) if (overall_tp + overall_fp) > 0 else 0.0
    rec_all = overall_tp / (overall_tp + overall_fn) if (overall_tp + overall_fn) > 0 else 0.0
    f1_all = 2 * prec_all * rec_all / (prec_all + rec_all) if (prec_all + rec_all) > 0 else 0.0
    acc_all = (overall_tp + overall_tn) / len(overall_abs_all)

    # Khi CF tinh duoc
    mae_cf = sum(cf_abs_all) / len(cf_abs_all) if cf_abs_all else 0.0
    rmse_cf = sqrt(sum(cf_sq_all) / len(cf_sq_all)) if cf_sq_all else 0.0
    prec_cf = cf_tp / (cf_tp + cf_fp) if (cf_tp + cf_fp) > 0 else 0.0
    rec_cf = cf_tp / (cf_tp + cf_fn) if (cf_tp + cf_fn) > 0 else 0.0
    f1_cf = 2 * prec_cf * rec_cf / (prec_cf + rec_cf) if (prec_cf + rec_cf) > 0 else 0.0

    print("\n1. CHI TIẾT ĐO LƯỜNG TỪNG FOLD (5-FOLD CROSS VALIDATION):")
    print(f"{'Fold':<6} | {'Train':<7} | {'Test':<6} | {'CF Covered':<12} | {'MAE':<8} | {'RMSE':<8}")
    print("-" * 60)
    for m in fold_metrics:
        print(f"Fold {m['fold']:<2} | {m['train_size']:<7} | {m['test_size']:<6} | {m['cf_coverage']:>2}/{m['test_size']:<8} | {m['mae']:<8.4f} | {m['rmse']:<8.4f}")
    print("-" * 60)

    print("\n2. BẢNG TỔNG HỢP CHỈ SỐ ĐÁNH GIÁ (DÙNG ĐỂ BÁO CÁO TIẾN ĐỘ):")
    print("-" * 75)
    print(f"{'Chỉ số đánh giá (Metric)':<38} | {'Toàn bộ Test set':<16} | {'CF Covered Only':<16}")
    print("-" * 75)
    print(f"{'1. MAE (Mean Absolute Error)':<38} | {mae_all:<16.4f} | {mae_cf:<16.4f}")
    print(f"{'2. RMSE (Root Mean Squared Error)':<38} | {rmse_all:<16.4f} | {rmse_cf:<16.4f}")
    print(f"{'3. Precision (Độ chuẩn xác @\u03b8 \u2265 7.0)':<38} | {prec_all*100:<15.2f}% | {prec_cf*100:<15.2f}%")
    print(f"{'4. Recall (Độ bao phủ @\u03b8 \u2265 7.0)':<38} | {rec_all*100:<15.2f}% | {rec_cf*100:<15.2f}%")
    print(f"{'5. F1-Score (Điểm điều hòa F1)':<38} | {f1_all*100:<15.2f}% | {f1_cf*100:<15.2f}%")
    print(f"{'6. Tỷ lệ độ phủ (Coverage Rate)':<38} | {'100.00%':<16} | {len(cf_abs_all)/total_records*100:<15.2f}%")
    print("-" * 75)

    print(f"\n3. MA TRẬN NHẦM LẪN (CONFUSION MATRIX @θ ≥ {threshold} TRÊN TOÀN BỘ {total_records} MẪU):")
    print("-" * 75)
    print(f"{'':<30} | {'Thực tế Thích (≥ 7.0)':<20} | {'Thực tế Không thích (< 7.0)':<20}")
    print("-" * 75)
    print(f"{'Dự đoán Thích (≥ 7.0)':<30} | {f'TP = {overall_tp}':<20} | {f'FP = {overall_fp}':<20}")
    print(f"{'Dự đoán Không thích (< 7.0)':<30} | {f'FN = {overall_fn}':<20} | {f'TN = {overall_tn}':<20}")
    print("-" * 75)
    print(f"   • True Positive  (TP - Dự đoán đúng phim user thích)   : {overall_tp:>2} mẫu")
    print(f"   • False Positive (FP - Dự đoán nhầm phim user không thích): {overall_fp:>2} mẫu")
    print(f"   • False Negative (FN - Phim hay nhưng bỏ sót)           : {overall_fn:>2} mẫu")
    print(f"   • True Negative  (TN - Nhận diện đúng phim không thích) : {overall_tn:>2} mẫu")
    print(f"   --> Precision: {prec_all*100:.2f}% | Recall: {rec_all*100:.2f}% | F1-Score: {f1_all*100:.2f}% | Accuracy: {acc_all*100:.2f}%")
    print("=" * 86 + "\n")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Đánh giá chỉ số RMSE / MAE / Precision cho Collaborative Filtering")
    parser.add_argument("--folds", type=int, default=5, help="Số folds kiểm định chéo (mặc định 5)")
    parser.add_argument("--threshold", type=float, default=7.0, help="Ngưỡng điểm xem là yêu thích (mặc định 7.0)")
    args = parser.parse_args()
    run_evaluation(args.folds, args.threshold)
