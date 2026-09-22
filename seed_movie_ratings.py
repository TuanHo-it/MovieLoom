import os
import sys
import io
import pymysql
import requests

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

# Database configuration
DB_HOST = os.getenv("DB_HOST", "localhost")
DB_PORT = int(os.getenv("DB_PORT", "3306"))
DB_USER = os.getenv("DB_USER", "root")
DB_PASS = os.getenv("DB_PASS", "01238780545")
DB_NAME = os.getenv("DB_NAME", "movieloom_db")

CF_REFRESH_URL = os.getenv("CF_REFRESH_URL", "http://localhost:8001/api/v1/cf/refresh")

MOCK_RATINGS = [
    # User 1: abcd@gmail.com (Khoa học viễn tưởng & Siêu anh hùng DC/Marvel)
    (1, 157336, 10, "Interstellar"),
    (1, 27205, 10, "Inception"),
    (1, 155, 9, "The Dark Knight"),
    (1, 19995, 8, "Avatar"),
    (1, 12, 4, "Finding Nemo"),

    # User 2: admin@movieloom.com (Hoạt hình & Gia đình Pixar/Disney)
    (2, 12, 10, "Finding Nemo"),
    (2, 862, 9, "Toy Story"),
    (2, 14160, 10, "Up"),
    (2, 150540, 9, "Inside Out"),
    (2, 155, 3, "The Dark Knight"),

    # User 3: abc@gmail.com (Hành động, Viễn tưởng & Phiêu lưu)
    (3, 27205, 9, "Inception"),
    (3, 19995, 9, "Avatar"),
    (3, 24428, 8, "The Avengers"),
    (3, 1726, 8, "Iron Man"),
    (3, 12, 4, "Finding Nemo"),

    # User 4: test@moviestream.com (Phim kinh điển, Tâm lý & Kiệt tác điện ảnh)
    (4, 278, 10, "The Shawshank Redemption"),
    (4, 238, 10, "The Godfather"),
    (4, 13, 9, "Forrest Gump"),
    (4, 550, 9, "Fight Club"),
    (4, 12, 4, "Finding Nemo"),

    # User 5: watchlist-test@moviestream.com (Sử thi huyền ảo & Phiêu lưu)
    (5, 120, 10, "The Lord of the Rings: The Fellowship of the Ring"),
    (5, 121, 10, "The Lord of the Rings: The Two Towers"),
    (5, 122, 10, "The Lord of the Rings: The Return of the King"),
    (5, 22, 9, "Pirates of the Caribbean: The Curse of the Black Pearl"),
    (5, 155, 4, "The Dark Knight"),

    # User 6: abc1@gmail.com (Cầu nối Viễn tưởng & Kinh điển)
    (6, 157336, 10, "Interstellar"),
    (6, 278, 9, "The Shawshank Redemption"),
    (6, 238, 9, "The Godfather"),
    (6, 13, 8, "Forrest Gump"),
    (6, 862, 3, "Toy Story"),

    # User 7: abc2@gmail.com (Cầu nối Marvel & Viễn tưởng)
    (7, 19995, 9, "Avatar"),
    (7, 24428, 9, "The Avengers"),
    (7, 1726, 9, "Iron Man"),
    (7, 155, 8, "The Dark Knight"),
    (7, 13, 4, "Forrest Gump"),

    # User 8: abc3@gmail.com (Cầu nối Hành động & Phiêu lưu Sử thi)
    (8, 120, 9, "The Lord of the Rings: The Fellowship of the Ring"),
    (8, 121, 9, "The Lord of the Rings: The Two Towers"),
    (8, 1726, 9, "Iron Man"),
    (8, 118340, 8, "Guardians of the Galaxy"),
    (8, 14160, 4, "Up"),

    # User 9: abc4@gmail.com (Cầu nối Hoạt hình Pixar & Phiêu lưu Huyền ảo)
    (9, 12, 9, "Finding Nemo"),
    (9, 862, 9, "Toy Story"),
    (9, 14160, 8, "Up"),
    (9, 120, 8, "The Lord of the Rings: The Fellowship of the Ring"),
    (9, 155, 4, "The Dark Knight"),

    # User 10: abc5@gmail.com (Cầu nối Phim kinh điển & Siêu anh hùng)
    (10, 278, 9, "The Shawshank Redemption"),
    (10, 550, 9, "Fight Club"),
    (10, 271110, 8, "Captain America: Civil War"),
    (10, 1726, 9, "Iron Man"),
    (10, 12, 3, "Finding Nemo")
]

def seed_ratings():
    print(f"Connecting to MySQL database '{DB_NAME}' at {DB_HOST}:{DB_PORT}...")
    conn = pymysql.connect(
        host=DB_HOST,
        port=DB_PORT,
        user=DB_USER,
        password=DB_PASS,
        database=DB_NAME,
        charset="utf8mb4"
    )

    upsert_sql = """
        INSERT INTO movie_ratings (user_id, movie_id, score, created_at, updated_at)
        VALUES (%s, %s, %s, NOW(6), NOW(6))
        ON DUPLICATE KEY UPDATE
            score = VALUES(score),
            updated_at = VALUES(updated_at)
    """

    inserted_count = 0
    try:
        with conn.cursor() as cursor:
            for user_id, movie_id, score, title in MOCK_RATINGS:
                cursor.execute(upsert_sql, (user_id, movie_id, score))
                inserted_count += 1
            conn.commit()
            print(f"-> Hoàn tất nạp {inserted_count} mock ratings vào bảng 'movie_ratings'!")

            # Thống kê số lượng đánh giá theo từng user
            cursor.execute("""
                SELECT u.id, u.email, COUNT(r.id) as rating_count, ROUND(AVG(r.score), 2) as avg_score
                FROM users u
                LEFT JOIN movie_ratings r ON u.id = r.user_id
                GROUP BY u.id, u.email
                ORDER BY u.id
            """)
            rows = cursor.fetchall()
            print("\n=== THỐNG KÊ ĐÁNH GIÁ CỦA 10 USERS HIỆN TẠI TRONG DATABASE ===")
            print(f"{'User ID':<8} | {'Email':<30} | {'Ratings':<8} | {'Avg Score':<10}")
            print("-" * 64)
            for uid, email, count, avg_score in rows:
                print(f"{uid:<8} | {email:<30} | {count:<8} | {str(avg_score):<10}")

    finally:
        conn.close()

    # Làm mới cache của Collaborative Filtering Service nếu đang chạy
    try:
        res = requests.post(CF_REFRESH_URL, timeout=3)
        if res.status_code == 200:
            print(f"\n[AI-SERVICE] Đã gọi refresh cache thành công: {res.json()}")
    except Exception as e:
        print(f"\n[INFO] AI-service cache refresh hook: {e}")

if __name__ == "__main__":
    seed_ratings()
