import os
import sys
import io
import requests
import pymysql
from dotenv import load_dotenv
from concurrent.futures import ThreadPoolExecutor, as_completed
from tqdm import tqdm

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

# 1. Load chính xác đường dẫn file .env
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ENV_PATH = os.path.join(BASE_DIR, ".env")
load_dotenv(dotenv_path=ENV_PATH)

TMDB_KEY = os.getenv("TMDB_API_KEY", "").strip()

if not TMDB_KEY:
    print(f"Error: TMDB_API_KEY is missing in {ENV_PATH}")
    sys.exit(1)

print(f"Loaded TMDB API Key: {TMDB_KEY[:6]}******")

# 2. Cấu hình Database (Mặc định trỏ vào Movie Service DB trên cổng 3307)
DB_HOST = os.getenv("DB_HOST", "127.0.0.1")
DB_PORT = int(os.getenv("DB_PORT", "3307"))
DB_USER = os.getenv("DB_USER", "ml_movie")
DB_PASS = os.getenv("DB_PASS", "")
DB_NAME = os.getenv("DB_NAME", "movieloom_movie_db")

conn = pymysql.connect(
    host=DB_HOST,
    port=DB_PORT,
    user=DB_USER,
    password=DB_PASS,
    database=DB_NAME,
    charset="utf8mb4",
    cursorclass=pymysql.cursors.DictCursor
)

# 3. Lấy danh sách phim cần cập nhật
with conn.cursor() as cursor:
    cursor.execute("SELECT id FROM movies")
    movie_ids = [row['id'] for row in cursor.fetchall()]

print(f"Total movies in database to update: {len(movie_ids)}")

session = requests.Session()

def fetch_media(movie_id):
    url = f"https://api.themoviedb.org/3/movie/{movie_id}?api_key={TMDB_KEY}&append_to_response=videos"
    try:
        res = session.get(url, timeout=5)
        if res.status_code == 200:
            data = res.json()
            poster = data.get("poster_path") or ""
            backdrop = data.get("backdrop_path") or ""
            trailer = ""
            for v in data.get("videos", {}).get("results", []):
                if v.get("site") == "YouTube" and v.get("type") in ["Trailer", "Teaser"]:
                    trailer = v.get("key")
                    break
            return (poster, backdrop, trailer, movie_id)
    except Exception:
        pass
    return ("", "", "", movie_id)

# 4. Chạy đa luồng (25 workers) để fetch nhanh trong ~30-40s
print("Fetching Poster, Backdrop and Trailer from TMDb...")
results = []
with ThreadPoolExecutor(max_workers=25) as executor:
    futures = [executor.submit(fetch_media, m_id) for m_id in movie_ids]
    for f in tqdm(as_completed(futures), total=len(futures), desc="Fetching Media"):
        results.append(f.result())

# 5. Cập nhật thẳng vào MySQL
print(f"Updating {len(results)} records in MySQL...")
update_query = """
    UPDATE movies 
    SET poster_path = %s,
        backdrop_path = %s,
        trailer_youtube_key = %s
    WHERE id = %s;
"""

with conn.cursor() as cursor:
    cursor.executemany(update_query, results)
    conn.commit()

conn.close()
print("All media columns updated successfully into MySQL!")