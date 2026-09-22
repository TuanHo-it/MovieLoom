import os
import sys
import io
import argparse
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

def load_data():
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
            movie_titles = dict(cur.fetchall())

            cur.execute("SELECT id, email FROM users")
            user_emails = dict(cur.fetchall())
    finally:
        conn.close()

    cached_ratings_by_user = defaultdict(dict)
    cached_ratings_by_item = defaultdict(dict)
    for u, m, s in ratings:
        cached_ratings_by_user[u][m] = float(s)
        cached_ratings_by_item[m][u] = float(s)

    user_mean_ratings = {
        u: sum(r.values()) / len(r) for u, r in cached_ratings_by_user.items() if r
    }

    return cached_ratings_by_user, cached_ratings_by_item, user_mean_ratings, movie_titles, user_emails

def item_similarity_adjusted_cosine_detailed(first_id, second_id, ratings_by_item, user_means, user_emails):
    r1 = ratings_by_item.get(first_id, {})
    r2 = ratings_by_item.get(second_id, {})
    common = set(r1).intersection(r2)

    if len(common) < 2:
        return 0.0, set(), {"status": "skipped", "reason": f"Chỉ có {len(common)} user chung (< 2)", "common": list(common)}

    numerator = 0.0
    first_denom = 0.0
    second_denom = 0.0
    steps = []

    for uid in sorted(common):
        mean = user_means.get(uid, 0.0)
        diff1 = r1[uid] - mean
        diff2 = r2[uid] - mean
        prod = diff1 * diff2

        numerator += prod
        first_denom += (diff1 * diff1)
        second_denom += (diff2 * diff2)

        steps.append({
            "user_id": uid,
            "email": user_emails.get(uid, f"user_{uid}"),
            "mean": mean,
            "r1": r1[uid],
            "diff1": diff1,
            "r2": r2[uid],
            "diff2": diff2,
            "product": prod
        })

    denom = sqrt(first_denom) * sqrt(second_denom)
    if denom == 0:
        return 0.0, set(), {"status": "skipped", "reason": "Mẫu số bằng 0", "numerator": numerator}

    sim = numerator / denom
    return sim, common, {
        "status": "calculated",
        "common": sorted(list(common)),
        "steps": steps,
        "numerator": numerator,
        "first_denom": first_denom,
        "second_denom": second_denom,
        "denominator": denom,
        "similarity": sim
    }

def prove_cf_math(target_user_id: int, top_k: int = 5):
    ratings_by_user, ratings_by_item, user_means, movie_titles, user_emails = load_data()

    if target_user_id not in ratings_by_user:
        print(f"[ERROR] User ID {target_user_id} không có dữ liệu đánh giá nào trong cơ sở dữ liệu!")
        return

    target_ratings = ratings_by_user[target_user_id]
    user_mean = user_means.get(target_user_id, 0.0)
    user_email = user_emails.get(target_user_id, "N/A")

    print("\n" + "=" * 88)
    print(f"🎬 CHỨNG MINH TOÁN HỌC THUẬT TOÁN ITEM-BASED COLLABORATIVE FILTERING (ADJUSTED COSINE)")
    print(f"   Đối tượng khảo sát: USER ID {target_user_id} | Email: {user_email}")
    print("=" * 88)

    # 1. BƯỚC 1: ĐIỂM TRUNG BÌNH USER
    print(f"\n📌 BƯỚC 1: ĐIỂM ĐÁNH GIÁ TRUNG BÌNH CỦA USER MỤC TIÊU (\u0304r_u):")
    formula_str = " + ".join([f"{s:.0f}" for s in target_ratings.values()])
    print(f"   \u0304r_{target_user_id} = ({formula_str}) / {len(target_ratings)} = {user_mean:.2f} điểm.")
    print(f"   Chi tiết các phim User {target_user_id} đã đánh giá:")
    for mid, score in target_ratings.items():
        title = movie_titles.get(mid, f"Movie {mid}")
        diff = score - user_mean
        print(f"   - Phim [{mid:>6}] {title:<38} : {score:>4.1f}đ  (Độ lệch: {diff:>+5.2f} so với \u0304r_{target_user_id})")

    # 2. BƯỚC 2: TÌM TẬP ỨNG VIÊN
    all_movies = set(ratings_by_item)
    candidates = all_movies - set(target_ratings)
    print(f"\n📌 BƯỚC 2: XÁC ĐỊNH TẬP PHIM ỨNG VIÊN (CANDIDATE MOVIES):")
    print(f"   - Tổng số phim có rating trong hệ thống : {len(all_movies)} phim")
    print(f"   - Số phim User {target_user_id} đã xem & đánh giá      : {len(target_ratings)} phim")
    print(f"   - Số phim ứng viên cần dự đoán điểm     : {len(candidates)} phim")

    # 3. BƯỚC 3: TÍNH ĐỘ TƯƠNG ĐỒNG VÀ DỰ ĐOÁN ĐIỂM
    cand_results = []
    for cid in candidates:
        weighted_score = 0.0
        similarity_total = 0.0
        supporting_users = set()
        pairwise_list = []

        for rid, user_score in target_ratings.items():
            sim, common_users, detail = item_similarity_adjusted_cosine_detailed(
                cid, rid, ratings_by_item, user_means, user_emails
            )

            if sim <= 0:
                continue

            weighted_score += sim * user_score
            similarity_total += sim
            supporting_users.update(common_users)
            pairwise_list.append({
                "rid": rid,
                "title": movie_titles.get(rid, f"Movie {rid}"),
                "user_score": user_score,
                "sim": sim,
                "detail": detail
            })

        if similarity_total > 0:
            pred_score = min(max(weighted_score / similarity_total, 1.0), 10.0)
            cand_results.append({
                "cid": cid,
                "title": movie_titles.get(cid, f"Movie {cid}"),
                "pred_score": pred_score,
                "weighted_score": weighted_score,
                "similarity_total": similarity_total,
                "support_count": len(supporting_users),
                "pairwise": pairwise_list
            })

    cand_results.sort(key=lambda x: x["pred_score"], reverse=True)
    top_picks = cand_results[:top_k]

    print(f"\n📌 BƯỚC 3: CHI TIẾT CÔNG THỨC TOÁN TÍNH CHO CÁC PHIM XUẤT SẮC NHẤT:")
    for idx, cand in enumerate(top_picks, 1):
        print(f"\n   ═════════════════════════════════════════════════════════════════════════")
        print(f"   ★ ỨNG VIÊN #{idx}: \"{cand['title']}\" (ID: {cand['cid']})")
        print(f"   ═════════════════════════════════════════════════════════════════════════")
        for pw in cand["pairwise"]:
            calc = pw["detail"]
            print(f"   ▶ So sánh cặp: Ứng viên [{cand['cid']}] vs Phim đã xem [{pw['rid']}] \"{pw['title']}\"")
            print(f"     - User chung ({len(calc['common'])} người): {calc['common']}")
            print(f"     - Phân rã từng user chung trong công thức Adjusted Cosine:")
            for step in calc["steps"]:
                print(f"       * User {step['user_id']} ({step['email']}) [Điểm TB \u0304r = {step['mean']:.2f}]:")
                print(f"         ({step['r1']:.1f} - {step['mean']:.2f}) * ({step['r2']:.1f} - {step['mean']:.2f}) = {step['diff1']:>+5.2f} * {step['diff2']:>+5.2f} = {step['product']:>+7.4f}")
            print(f"     - Tử số  (Numerator)   \u2211(r_{{u,i}}-\u0304r)(r_{{u,j}}-\u0304r) = {calc['numerator']:>+8.4f}")
            print(f"     - Mẫu số (Denominator) \u221A\u2211... * \u221A\u2211...       = {calc['denominator']:>8.4f}")
            print(f"     => Độ tương đồng Sim(i, j) = {calc['numerator']:+.4f} / {calc['denominator']:.4f} = {calc['similarity']:+.4f}")
            print(f"     => Đóng góp vào Weighted Sum: {calc['similarity']:.4f} * {pw['user_score']}đ = {calc['similarity'] * pw['user_score']:+.4f}")
            print(f"     - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -")

        print(f"   🎯 TÍNH ĐIỂM DỰ ĐOÁN CUỐI CÙNG CHO \"{cand['title']}\":")
        print(f"      • Weighted Score Sum  = \u2211 (Sim * Rating) = {cand['weighted_score']:.4f}")
        print(f"      • Similarity Sum      = \u2211 Sim            = {cand['similarity_total']:.4f}")
        print(f"      • Predicted Score     = {cand['weighted_score']:.4f} / {cand['similarity_total']:.4f} = {cand['pred_score']:.4f} ⭐")
        print(f"      • Similarity Support  = {cand['support_count']} user chung tham gia chứng minh")

    # 4. BƯỚC 4: BẢNG TỔNG KẾT
    print("\n" + "=" * 88)
    print(f"🏆 BẢNG TỔNG KẾT TOP {len(top_picks)} GỢI Ý ĐƯỢC CHỌN (RANKING OUTPUT)")
    print("=" * 88)
    print(f"{'Hạng':<5} | {'Movie ID':<9} | {'Tên bộ phim':<38} | {'Dự đoán':<9} | {'Support':<8}")
    print("-" * 88)
    for rank, item in enumerate(top_picks, 1):
        print(f"#{rank:<4} | {item['cid']:<9} | {item['title']:<38} | {item['pred_score']:>5.2f} ⭐   | {item['support_count']} users")
    print("=" * 88 + "\n")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Chứng minh toán học Collaborative Filtering")
    parser.add_argument("--user", type=int, default=3, help="ID của user cần chứng minh (1-10)")
    parser.add_argument("--top_k", type=int, default=10, help="Số lượng gợi ý (mặc định 5)")
    args = parser.parse_args()
    prove_cf_math(args.user, args.top_k)
