import os
import sys
import subprocess
import argparse
import pickle
import numpy as np
import pymysql

# 1. Tự động chuyển sang môi trường ảo .venv của ai-service nếu chạy với Python toàn cục
VENV_PYTHON = os.path.abspath(os.path.join(os.path.dirname(__file__), "ai-service", ".venv", "Scripts", "python.exe"))
try:
    import fastapi
except ModuleNotFoundError:
    if os.path.exists(VENV_PYTHON) and sys.executable.lower() != VENV_PYTHON.lower():
        result = subprocess.run([VENV_PYTHON] + sys.argv)
        sys.exit(result.returncode)
    else:
        raise

# Đảm bảo in tiếng Việt có dấu an toàn trên Terminal Windows
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')

# Import trực tiếp hàm lõi từ hybrid_service
sys.path.append(os.path.abspath("ai-service"))
import hybrid_service

# Cấu hình kết nối MySQL
DB_HOST = os.getenv("DB_HOST", "localhost")
DB_PORT = int(os.getenv("DB_PORT", "3306"))
DB_USER = os.getenv("DB_USER", "root")
DB_PASS = os.getenv("DB_PASS", "01238780545")
DB_NAME = os.getenv("DB_NAME", "movieloom_db")

def trace_user_hybrid_calculation(user_id: int, top_k: int = 5):
    print("=" * 100)
    print(f" QUY TRÌNH TÍNH TOÁN CHI TIẾT GỢI Ý PHIM HYBRID CHO NGƯỜI DÙNG (USER ID: {user_id})")
    print("   Công nghệ: Vector 384-d FAISS + Adjusted Cosine CF + Dynamic Weighting + Booking Boost")
    print("=" * 100)

    # Nạp context FAISS và metadata nếu chưa có
    hybrid_service.ensure_context_loaded()
    movies_meta = hybrid_service._movies_metadata
    id_to_idx = hybrid_service._id_to_idx
    movie_vectors = hybrid_service._movie_vectors
    global_max_pop = hybrid_service._global_max_pop

    # -------------------------------------------------------------------------
    # BƯỚC 1: TRÍCH XUẤT HỒ SƠ NGƯỜI DÙNG TỪ CƠ SỞ DỮ LIỆU
    # -------------------------------------------------------------------------
    print(f"\n[BƯỚC 1] TRÍCH XUẤT HỒ SƠ NGƯỜI DÙNG TỪ DATABASE (User ID: {user_id})")
    conn = pymysql.connect(host=DB_HOST, port=DB_PORT, user=DB_USER, password=DB_PASS, database=DB_NAME, charset="utf8mb4")
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT id, email, full_name FROM users WHERE id = %s", (user_id,))
            user_info = cur.fetchone()
    finally:
        conn.close()

    if user_info:
        print(f"  • Họ tên / Email : {user_info[2] or 'N/A'} ({user_info[1]})")
    else:
        print(f"  • Người dùng mới (ID {user_id} chưa lưu trong bảng users hoặc kiểm thử Cold-Start)")

    # 1.1 Lịch sử đánh giá (Ratings)
    user_ratings = hybrid_service.get_user_ratings_from_db(user_id)
    num_ratings = len(user_ratings)
    print(f"  • Tổng số lượt đánh giá phim: {num_ratings} ratings")

    if num_ratings > 0:
        scores = list(user_ratings.values())
        user_mean = np.mean(scores)
        print(f"  • Điểm đánh giá trung bình (r̄_u): {user_mean:.2f} / 10.0 điểm")
        
        # In mẫu 4 phim đánh giá cao nhất
        top_rated = sorted(user_ratings.items(), key=lambda x: x[1], reverse=True)[:4]
        print("  • Mẫu các phim đánh giá cao nhất:")
        for m_id, s in top_rated:
            title = movies_meta[id_to_idx[m_id]]["title"] if m_id in id_to_idx else f"Movie #{m_id}"
            print(f"     + [{s:>4.1f}★] {title:<35} (Movie ID: {m_id})")
    else:
        user_mean = 6.0
        print("  • Chưa có lịch sử đánh giá phim nào.")

    # 1.2 Lịch sử đặt vé (Bookings)
    booked_ids, booked_genres, booked_directors = hybrid_service.get_user_bookings_from_db(user_id)
    print(f"  • Tổng số vé xem phim đã đặt thành công: {len(booked_ids)} vé")
    if booked_ids:
        for b_id in booked_ids:
            b_title = movies_meta[id_to_idx[b_id]]["title"] if b_id in id_to_idx else f"Movie #{b_id}"
            print(f"     + [🎟️ ĐÃ ĐẶT VÉ] {b_title} (ID: {b_id})")
        print(f"  • Thể loại rạp yêu thích ghi nhận: {', '.join(sorted(list(booked_genres))) if booked_genres else 'Không rõ'}")
        print(f"  • Đạo diễn rạp yêu thích ghi nhận: {', '.join(sorted(list(booked_directors))) if booked_directors else 'Không rõ'}")

    # -------------------------------------------------------------------------
    # BƯỚC 2: XÁC ĐỊNH TRỌNG SỐ THÍCH ỨNG ĐỘNG (DYNAMIC ADAPTIVE WEIGHTS)
    # -------------------------------------------------------------------------
    print(f"\n" + "-" * 100)
    print("[BƯỚC 2] XÁC ĐỊNH TRỌNG SỐ LAI THÍCH ỨNG ĐỘNG α_u DỰA TRÊN SỐ LƯỢNG ĐÁNH GIÁ")
    alpha_cb, status_label = hybrid_service.compute_dynamic_alpha(num_ratings)
    alpha_cf = round(1.0 - alpha_cb, 4)

    print(f"  • Công thức quy đổi: Dựa trên số đánh giá |R_u| = {num_ratings}")
    print(f"  • Phân loại đối tượng : {status_label}")
    print(f"  • Trọng số Content-Based (α_cb)         : {alpha_cb:.2f} ({alpha_cb*100:.0f}%)")
    print(f"  • Trọng số Collaborative Filtering (α_cf): {alpha_cf:.2f} ({alpha_cf*100:.0f}%)")
    print(f"  --> Tổng kiểm tra chuẩn hóa: α_cb + α_cf = {alpha_cb + alpha_cf:.2f} = 100%")

    # -------------------------------------------------------------------------
    # BƯỚC 3: XÂY DỰNG VECTOR SỞ THÍCH NGƯỜI DÙNG & TÍNH ĐIỂM CONTENT-BASED
    # -------------------------------------------------------------------------
    print(f"\n" + "-" * 100)
    print("[BƯỚC 3] TỔNG HỢP VECTOR SỞ THÍCH p_u (384-D) & TÍNH ĐIỂM CONTENT-BASED (S_CB)")
    profile_vector = np.zeros(384, dtype=np.float32)
    has_profile = False

    # Phim đánh giá cao
    rated_count_used = 0
    for m_id, score in user_ratings.items():
        if score >= 6.0 and m_id in id_to_idx:
            weight = (score - 5.0) / 5.0
            idx = id_to_idx[m_id]
            profile_vector += weight * movie_vectors[idx]
            has_profile = True
            rated_count_used += 1

    # Phim đã đặt vé
    booked_count_used = 0
    for b_id in booked_ids:
        if b_id in id_to_idx:
            idx = id_to_idx[b_id]
            profile_vector += 1.25 * movie_vectors[idx]  # Hệ số cam kết mạnh
            has_profile = True
            booked_count_used += 1

    print(f"  • Sử dụng {rated_count_used} phim đánh giá cao (trọng số w = (rating - 5)/5)")
    print(f"  • Sử dụng {booked_count_used} phim đã đặt vé (trọng số cam kết w = 1.25)")
    
    cb_scores = {}
    interacted_ids = set(user_ratings.keys()).union(set(booked_ids))

    if has_profile:
        norm = np.linalg.norm(profile_vector)
        print(f"  • Chuẩn Euclid L2 ban đầu của vector p_u: ||p_u|| = {norm:.4f}")
        if norm > 0:
            profile_vector /= norm
        print(f"  • Sau chuẩn hóa L2: ||p_u|| = {np.linalg.norm(profile_vector):.4f} (sẵn sàng cho Cosine Similarity)")

        # Tính Cosine Similarity
        cosine_sims = np.dot(movie_vectors, profile_vector)
        print("  • Công thức chấm điểm Content-Based đa tiêu chí:")
        print("      S_CB = 0.70 × Cosine_Similarity + 0.20 × Bayesian_Rating + 0.10 × Log_Popularity")
        
        for idx, cand_m in enumerate(movies_meta):
            cand_id = cand_m["id"]
            if cand_id in interacted_ids:
                continue
            sim = max(0.0, min(1.0, float(cosine_sims[idx])))
            bayesian = float(cand_m.get("bayesian_rating", 0.5))
            pop = np.log1p(float(cand_m.get("popularity", 1.0))) / np.log1p(global_max_pop)
            s_cb = 0.70 * sim + 0.20 * bayesian + 0.10 * pop
            cb_scores[cand_id] = round(float(s_cb), 4)
    else:
        print("  • User Cold-Start: Không có vector sở thích cá nhân.")
        print("  • S_CB dự phòng: 0.70 × Bayesian_Rating + 0.30 × Log_Popularity")
        for cand_m in movies_meta:
            cand_id = cand_m["id"]
            if cand_id in interacted_ids:
                continue
            bayesian = float(cand_m.get("bayesian_rating", 0.5))
            pop = np.log1p(float(cand_m.get("popularity", 1.0))) / np.log1p(global_max_pop)
            s_cb = 0.70 * bayesian + 0.30 * pop
            cb_scores[cand_id] = round(float(s_cb), 4)

    # -------------------------------------------------------------------------
    # BƯỚC 4: TÍNH ĐIỂM COLLABORATIVE FILTERING & CHUẨN HÓA MIN-MAX
    # -------------------------------------------------------------------------
    print(f"\n" + "-" * 100)
    print("[BƯỚC 4] TÍNH ĐIỂM DỰ ĐOÁN COLLABORATIVE FILTERING & CHUẨN HÓA MIN-MAX (S_CF_norm)")
    cf_scores = {}
    if num_ratings > 0 and alpha_cf > 0:
        try:
            cf_raw_recs = hybrid_service.recommend_item_based(user_id=user_id, top_k=60)
            for item in cf_raw_recs:
                cf_scores[item.movie_id] = float(item.predicted_score)
            print(f"  • CF Item-Item thành công tính toán điểm số cho {len(cf_scores)} phim ứng viên.")
        except Exception as e:
            print(f"  • Lỗi tính CF: {e}")
    else:
        print("  • Bỏ qua bước CF vì user chưa có rating hoặc trọng số CF = 0.")

    print("  • Công thức chuẩn hóa điểm CF về thang [0.0, 1.0]:")
    print("      S_CF_norm = (Predicted_Score - 1.0) / 9.0  (với fallback = r̄_u = {:.2f})".format(user_mean))

    # -------------------------------------------------------------------------
    # BƯỚC 5: TÍNH ĐIỂM LAI TỔNG HỢP & XÉT DUYỆT BOOKING BOOSTING (+20%)
    # -------------------------------------------------------------------------
    print(f"\n" + "-" * 100)
    print("[BƯỚC 5] TỔ HỢP ĐIỂM LAI & ÁP DỤNG HỆ SỐ KHUẾCH ĐẠI ĐẶT VÉ (BOOKING BOOST +20%)")
    print(f"  • Công thức điểm lai gốc : S_hybrid = ({alpha_cb:.2f} × S_CB) + ({alpha_cf:.2f} × S_CF_norm)")
    print(f"  • Điều kiện Booking Boost: Nếu phim cùng Đạo diễn hoặc cùng Thể loại user đã đặt vé -> S_final = S_hybrid × 1.20")

    # Gọi hàm chính thức để lấy kết quả chuẩn
    res = hybrid_service.generate_hybrid_recommendations(user_id=user_id, top_k=top_k)

    print("\n" + "=" * 100)
    print(f" BẢNG TRACE LOG TÍNH TOÁN CHO TOP {top_k} PHIM ĐỀ XUẤT CUỐI CÙNG:")
    print("=" * 100)
    print(f"{'#':<3} | {'Tên phim':<26} | {'S_CB':<7} | {'S_CF':<7} | {'S_CF_norm':<9} | {'S_Hybrid':<8} | {'Boost':<7} | {'S_Final':<8} | {'Match %':<7}")
    print("-" * 100)

    for idx, item in enumerate(res.recommendations):
        boost_str = "x1.20" if item.booking_boosted else "x1.00"
        print(f"{idx+1:<3} | {item.title[:26]:<26} | {item.cb_score:<7.3f} | {item.cf_predicted_score:<7.2f} | {item.cf_norm_score:<9.3f} | {item.hybrid_score:<8.3f} | {boost_str:<7} | {item.final_score:<8.3f} | {item.match_percentage:>6}%")

    print("\n" + "=" * 100)
    print(" CHI TIẾT GIẢI THÍCH TRỰC QUAN (EXPLAINABLE AI) HIỂN THỊ CHO NGƯỜI DÙNG:")
    print("=" * 100)
    for idx, item in enumerate(res.recommendations):
        boost_icon = "🎟️ [Ưu tiên theo vé rạp]" if item.booking_boosted else "🎯 [Gu phim & Cộng đồng]"
        print(f"  #{idx+1}. {item.title} ({item.release_date[:4] if item.release_date else 'N/A'})")
        print(f"      Thể loại : {item.genres_text or item.genres}")
        print(f"      Đạo diễn : {item.director or 'N/A'}")
        print(f"      Điểm số  : {item.match_percentage}% Match (S_Final = {item.final_score:.3f}) | {boost_icon}")
        print(f"      Lý do    : \"{item.explanation}\"")
        print()

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Trace chi tiết phép tính Hybrid Recommendation cho một User cụ thể")
    parser.add_argument("--user_id", type=int, default=3, help="ID người dùng cần kiểm tra (mặc định: 3)")
    parser.add_argument("--top_k", type=int, default=5, help="Số lượng phim cần trace (mặc định: 5)")
    args = parser.parse_args()

    trace_user_hybrid_calculation(user_id=args.user_id, top_k=args.top_k)
