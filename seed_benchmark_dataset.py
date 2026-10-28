import os
import sys
import io
import random
import argparse
from datetime import datetime, timedelta
import pymysql

# Setup utf-8 encoding safely
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')
else:
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

# Database configuration
DB_HOST = os.getenv("DB_HOST", "localhost")
DB_PORT = int(os.getenv("DB_PORT", "3306"))
DB_USER = os.getenv("DB_USER", "root")
DB_PASS = os.getenv("DB_PASS", "123456")
DB_NAME = os.getenv("DB_NAME", "movieloom_db")

# ==============================================================================
# PHÂN CỤM DANH MỤC PHIM MỞ RỘNG (160 PHIM TỪ TMDB DATASET)
# Các ID đều tồn tại trong bảng movies và có vector embedding FAISS 384-chiều
# ==============================================================================
GENRE_POOLS = {
    "scifi_action": [
        155, 1891, 157336, 27205, 11, 122, 120, 121, 105, 111,
        670, 118340, 603, 98, 348, 78, 62, 16869, 38, 152601,
        1892, 177572, 122906, 1091, 280, 752, 24, 85, 679, 197,
        59440, 96721, 286217, 49026, 82702, 264660, 89, 137113, 100402, 10386
    ],
    "animation_family": [
        129, 128, 4935, 150540, 8587, 105, 1585, 177572, 10681, 14160,
        673, 862, 28178, 82702, 12, 10674, 10386, 10193, 2493, 671,
        585, 674, 10191, 2062, 137106, 10315, 12429, 672, 767, 812,
        675, 9806, 630, 433, 38757, 9444, 165, 9023, 15121, 109445
    ],
    "drama_classics": [
        278, 238, 244786, 550, 240, 424, 13, 510, 497, 539,
        73, 769, 389, 311, 157336, 264644, 629, 207, 598, 274,
        205596, 150540, 8587, 1124, 120467, 103, 423, 28, 1585, 935,
        210577, 76203, 106646, 78, 146233, 14, 857, 1422, 152532, 38
    ],
    "fantasy_adventure": [
        497, 1891, 157336, 27205, 11, 122, 120, 121, 105, 1585,
        118340, 98, 62, 1892, 762, 5915, 752, 673, 85, 141,
        286217, 57158, 1417, 89, 100402, 587, 581, 2493, 329, 22,
        127585, 671, 674, 8358, 578, 162, 293660, 24428, 672, 1726
    ]
}

def generate_benchmark_data(num_users=100, min_ratings=28, max_ratings=36, seed=42):
    random.seed(seed)
    users_data = []
    ratings_data = []
    bookings_data = []

    # Start date for timeline (khoảng thời gian 9 tháng để mô phỏng tương tác thực)
    base_start_date = datetime(2026, 1, 10, 8, 0, 0)

    for uid in range(1, num_users + 1):
        email = f"user_{uid}@movieloom.vn" if uid > 10 else None  # Giữ nguyên email cho 10 user gốc
        full_name = f"MovieLoom Tester {uid}"
        users_data.append((uid, email, full_name))

        # Phân chia persona người dùng theo tỷ lệ chuẩn
        persona_bucket = uid % 5
        if persona_bucket == 1:
            primary, secondary, dislike = "scifi_action", "fantasy_adventure", "animation_family"
        elif persona_bucket == 2:
            primary, secondary, dislike = "animation_family", "fantasy_adventure", "scifi_action"
        elif persona_bucket == 3:
            primary, secondary, dislike = "drama_classics", "scifi_action", "animation_family"
        elif persona_bucket == 4:
            primary, secondary, dislike = "fantasy_adventure", "animation_family", "drama_classics"
        else:  # Bridge/Omnivore users (Đa gu: giúp kết nối ma trận Adjusted Cosine)
            primary, secondary, dislike = "scifi_action", "drama_classics", None

        # Mỗi user đánh giá từ min_ratings đến max_ratings
        num_ratings = random.randint(min_ratings, max_ratings)
        chosen_movies = []

        # 1. 55% từ thể loại yêu thích chính (Điểm cao: 8, 9, 10)
        p_count = int(num_ratings * 0.55)
        p_candidates = [m for m in GENRE_POOLS[primary] if m not in [x[0] for x in chosen_movies]]
        for m in random.sample(p_candidates, min(p_count, len(p_candidates))):
            score = random.choices([8, 9, 10], weights=[0.25, 0.45, 0.30])[0]
            chosen_movies.append((m, score))

        # 2. 25% từ thể loại phụ (Điểm khá: 7, 8, 9)
        s_count = int(num_ratings * 0.25)
        s_candidates = [m for m in GENRE_POOLS[secondary] if m not in [x[0] for x in chosen_movies]]
        for m in random.sample(s_candidates, min(s_count, len(s_candidates))):
            score = random.choices([7, 8, 9], weights=[0.35, 0.45, 0.20])[0]
            chosen_movies.append((m, score))

        # 3. 15% từ thể loại không thích (Điểm thấp: 2, 3, 4, 5)
        if dislike:
            d_count = num_ratings - len(chosen_movies)
            d_candidates = [m for m in GENRE_POOLS[dislike] if m not in [x[0] for x in chosen_movies]]
            for m in random.sample(d_candidates, min(d_count, len(d_candidates))):
                score = random.choices([2, 3, 4, 5], weights=[0.20, 0.35, 0.30, 0.15])[0]
                chosen_movies.append((m, score))

        # Xáo trộn ngẫu nhiên trước khi gán mốc thời gian để điểm cao và điểm thấp phân bổ tự nhiên trong năm
        random.shuffle(chosen_movies)

        # Sắp xếp thời gian đánh giá tăng dần theo chuỗi thời gian (Chronological Timestamps)
        user_start_day = random.randint(0, 20)
        curr_time = base_start_date + timedelta(days=user_start_day)

        for mid, score in chosen_movies:
            curr_time += timedelta(days=random.randint(4, 8), hours=random.randint(1, 10))
            created_at = curr_time.strftime("%Y-%m-%d %H:%M:%S")
            ratings_data.append((uid, mid, score, created_at, created_at))

        # 4. Sinh dữ liệu Đặt vé (Bookings) cho các users (kích hoạt tính năng Booking Boosting)
        # 50 users đầu tiên sẽ có 1 - 2 lượt đặt vé các phim bom tấn trong gu của họ
        if uid <= 50:
            top_movies_of_user = [m for m, sc in chosen_movies if sc >= 9]
            if top_movies_of_user:
                booked_movie = top_movies_of_user[0]
                b_time = (base_start_date + timedelta(days=random.randint(30, 150))).strftime("%Y-%m-%d %H:%M:%S")
                booking_record = (
                    f"BK_BENCHMARK_{uid}",
                    str(uid),
                    str(booked_movie),
                    f"Movie #{booked_movie}",
                    f"SHOWTIME_BENCHMARK_{uid}",
                    "2026-06-20",
                    "19:30:00",
                    "CGV Vincom Landmark 81",
                    "CINEMA_01",
                    "Hall 01",
                    "IMAX",
                    f"QR_BENCHMARK_{uid}",
                    '[{"code": "G8", "type": "STANDARD", "price": 125000}, {"code": "G9", "type": "STANDARD", "price": 125000}]',
                    250000,
                    "CONFIRMED",
                    b_time
                )
                bookings_data.append(booking_record)

    return users_data, ratings_data, bookings_data

def seed_database(num_users=100, min_ratings=28, max_ratings=36):
    print("=" * 86)
    print(f"🎬 BẮT ĐẦU NÂNG CẤP BỘ BENCHMARK CHO HỆ THỐNG GỢI Ý LAI (MOVIELOOM HYBRID)")
    print(f"   Mục tiêu: {num_users} users | ~3.200 ratings | {160} phim | Có dữ liệu Booking")
    print("=" * 86)

    users_data, ratings_data, bookings_data = generate_benchmark_data(
        num_users=num_users,
        min_ratings=min_ratings,
        max_ratings=max_ratings
    )

    print(f"-> Đã sinh: {len(users_data)} users | {len(ratings_data)} ratings | {len(bookings_data)} vé đặt")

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
            # 1. Đảm bảo người dùng trong bảng users (id 11 đến num_users)
            user_insert = """
                INSERT INTO users (id, email, full_name, password, role, created_at)
                VALUES (%s, %s, %s, '$2a$10$DUMMY_BENCHMARK_HASH', 'USER', NOW(6))
                ON DUPLICATE KEY UPDATE full_name = VALUES(full_name);
            """
            for uid, email, full_name in users_data:
                if email:  # Không ghi đè email của 10 users mẫu đầu tiên
                    cur.execute(user_insert, (uid, email, full_name))
            conn.commit()
            print(f"[1/3] Đã đồng bộ tài khoản người dùng (users table).")

            # 2. Xóa sạch bảng movie_ratings và nạp mới toàn bộ bộ benchmark mở rộng
            cur.execute("DELETE FROM movie_ratings WHERE user_id > 0")
            rating_insert = """
                INSERT INTO movie_ratings (user_id, movie_id, score, created_at, updated_at)
                VALUES (%s, %s, %s, %s, %s)
            """
            cur.executemany(rating_insert, ratings_data)
            conn.commit()
            print(f"[2/3] Đã nạp thành công {len(ratings_data)} ratings vào bảng 'movie_ratings'!")

            # 3. Nạp dữ liệu đặt vé mẫu vào bảng bookings để kích hoạt Booking Boosting
            # Xóa các booking benchmark cũ nếu có
            cur.execute("DELETE FROM bookings WHERE qr_code LIKE 'QR_BENCHMARK_%' OR id LIKE 'BK_BENCHMARK_%'")
            booking_insert = """
                INSERT INTO bookings (
                    id, user_id, movie_id, movie_title, showtime_id, booking_date, start_time,
                    cinema_name, cinema_id, hall_name, hall_type, qr_code,
                    seats, total_amount, status, booked_at
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """
            cur.executemany(booking_insert, bookings_data)
            cur.execute("""
                UPDATE bookings b
                JOIN movies m ON b.movie_id = m.id
                SET b.movie_title = m.title, b.movie_poster = m.poster_path
                WHERE b.qr_code LIKE 'QR_BENCHMARK_%' OR b.id LIKE 'BK_BENCHMARK_%'
            """)
            conn.commit()
            print(f"[3/3] Đã nạp thành công {len(bookings_data)} vé xem phim (status='CONFIRMED') vào 'bookings' kèm thông tin phim chuẩn!")

            # 4. Xuất file backup SQL: benchmark_movie_ratings.sql
            sql_file_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "benchmark_movie_ratings.sql")
            with open(sql_file_path, "w", encoding="utf-8") as f:
                f.write("-- ==============================================================================\n")
                f.write(f"-- BENCHMARK DATASET FOR MOVIELOOM COLLABORATIVE FILTERING & HYBRID ({len(ratings_data)} RATINGS)\n")
                f.write(f"-- Generated across {len(users_data)} distinct users with chronological created_at\n")
                f.write(f"-- Includes {len(bookings_data)} confirmed bookings to evaluate Booking Boosting\n")
                f.write("-- ==============================================================================\n\n")
                f.write("INSERT INTO movie_ratings (user_id, movie_id, score, created_at, updated_at) VALUES\n")
                values_lines = [
                    f"({u}, {m}, {s}, '{c}', '{u_time}')"
                    for u, m, s, c, u_time in ratings_data
                ]
                f.write(",\n".join(values_lines))
                f.write("\nON DUPLICATE KEY UPDATE score = VALUES(score), created_at = VALUES(created_at), updated_at = VALUES(updated_at);\n")
            print(f"-> Đã xuất bản sao lưu SQL: {sql_file_path}")

    finally:
        conn.close()

    print("\n[HOÀN TẤT] Bộ dữ liệu Benchmark nâng cấp đã sẵn sàng để kiểm thử!")
    print("=" * 86)

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Tạo bộ dữ liệu Benchmark mở rộng cho MovieLoom")
    parser.add_argument("--users", type=int, default=100, help="Số lượng người dùng (mặc định 100)")
    parser.add_argument("--min_ratings", type=int, default=28, help="Số rating tối thiểu mỗi user (mặc định 28)")
    parser.add_argument("--max_ratings", type=int, default=36, help="Số rating tối đa mỗi user (mặc định 36)")
    args = parser.parse_args()

    seed_database(args.users, args.min_ratings, args.max_ratings)
