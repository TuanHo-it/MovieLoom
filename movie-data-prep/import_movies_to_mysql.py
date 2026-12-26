import os
import sys
import io
import pickle
import requests
import pymysql
import numpy as np
import pandas as pd
from datetime import datetime, timezone, timedelta
from dotenv import load_dotenv
from tqdm import tqdm

# Thiet lap ma hoa UTF-8 cho stdout
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(dotenv_path=os.path.join(BASE_DIR, ".env"), override=True)

TMDB_KEY = os.getenv("TMDB_API_KEY", "").strip()
METADATA_PATH = os.path.join(BASE_DIR, "embeddings", "movies_metadata.pkl")

# Cau hinh ket noi MySQL cho Movie Service
DB_HOST = os.getenv("DB_HOST", "127.0.0.1")
DB_PORT = int(os.getenv("DB_PORT", "3307"))
DB_USER = os.getenv("DB_USER", "ml_movie")
DB_PASS = os.getenv("DB_PASS", "")
DB_NAME = os.getenv("DB_NAME", "movieloom_movie_db")

print("[1/4] Loading metadata from movies_metadata.pkl...")
if not os.path.exists(METADATA_PATH):
    print(f"Error: File not found at {METADATA_PATH}")
    sys.exit(1)

with open(METADATA_PATH, "rb") as f:
    payload = pickle.load(f)
    movies = payload.get("movies", [])

df = pd.DataFrame(movies).drop_duplicates(subset=['id']).reset_index(drop=True)
print(f"Total unique movies found: {len(df)}")

# Lay poster, backdrop va trailer tu TMDB
session = requests.Session()

def get_tmdb_media(movie_id):
    if not TMDB_KEY:
        return "", "", ""
    url = f"https://api.themoviedb.org/3/movie/{movie_id}?api_key={TMDB_KEY}&append_to_response=videos"
    try:
        res = session.get(url, timeout=3)
        if res.status_code == 200:
            data = res.json()
            poster = data.get("poster_path") or ""
            backdrop = data.get("backdrop_path") or ""
            trailer = ""
            for v in data.get("videos", {}).get("results", []):
                if v.get("site") == "YouTube" and v.get("type") in ["Trailer", "Teaser"]:
                    trailer = v.get("key")
                    break
            return poster, backdrop, trailer
    except Exception:
        pass
    return "", "", ""

def clean_media_value(val) -> str:
    if val is None or (isinstance(val, float) and np.isnan(val)):
        return ""
    s = str(val).strip()
    return "" if s.lower() in ("nan", "none", "null") else s


print("[2/4] Checking existing media & fetching missing Poster/Backdrop/Trailer from TMDb...")
posters, backdrops, trailers = [], [], []

for _, row in tqdm(df.iterrows(), total=len(df), desc="Checking TMDb Media"):
    existing_p = clean_media_value(row.get("poster_path"))
    existing_b = clean_media_value(row.get("backdrop_path"))
    existing_t = clean_media_value(row.get("trailer_youtube_key"))

    if existing_p or not TMDB_KEY:
        posters.append(existing_p)
        backdrops.append(existing_b)
        trailers.append(existing_t)
    else:
        p, b, t = get_tmdb_media(row["id"])
        posters.append(p or existing_p)
        backdrops.append(b or existing_b)
        trailers.append(t or existing_t)

df['poster_path'] = posters
df['backdrop_path'] = backdrops
df['trailer_youtube_key'] = trailers

print("[3/4] Sanitizing data and converting NaN values...")
safe_records = []
today = datetime.now(timezone(timedelta(hours=7))).date()
for _, row in df.iterrows():
    # Chuan hoa ngay phat hanh
    raw_date = row.get('release_date')
    parsed_date = None
    if pd.notna(raw_date) and str(raw_date).strip().lower() not in ("", "nan", "nat", "none"):
        try:
            parsed_date = pd.to_datetime(raw_date).strftime('%Y-%m-%d')
        except Exception:
            parsed_date = None

    status = 'released'
    if parsed_date:
        try:
            release_dt = datetime.strptime(parsed_date, '%Y-%m-%d').date()
            status = 'upcoming' if release_dt > today else 'released'
        except Exception:
            status = 'released'

    # Chuan hoa cac truong so
    runtime_raw = row.get('runtime')
    runtime_val = None
    if pd.notna(runtime_raw) and str(runtime_raw).strip() != "":
        try:
            runtime_val = int(float(runtime_raw))
        except (ValueError, TypeError):
            runtime_val = None

    vote_avg = row.get('vote_average')
    vote_avg_val = float(vote_avg) if pd.notna(vote_avg) else 0.0

    vote_cnt = row.get('vote_count')
    vote_cnt_val = int(vote_cnt) if pd.notna(vote_cnt) else 0

    pop = row.get('popularity')
    pop_val = float(pop) if pd.notna(pop) else 0.0

    record = {
        'id': int(row['id']),
        'title': str(row.get('title') or '').strip(),
        'original_title': str(row.get('original_title') or '').strip(),
        'overview': str(row.get('overview') or '').strip(),
        'release_date': parsed_date,
        'runtime': runtime_val,
        'vote_average': vote_avg_val,
        'vote_count': vote_cnt_val,
        'popularity': pop_val,
        'poster_path': clean_media_value(row.get('poster_path')),
        'backdrop_path': clean_media_value(row.get('backdrop_path')),
        'trailer_youtube_key': clean_media_value(row.get('trailer_youtube_key')),
        'director': str(row.get('director') or '').strip(),
        'top_cast': str(row.get('top_cast') or '').strip(),
        'genres_text': str(row.get('genres_text') or '').strip(),
        'status': status
    }
    safe_records.append(record)

print(f"[4/4] Inserting {len(safe_records)} movies into MySQL database ({DB_HOST}:{DB_PORT}/{DB_NAME})...")
conn = pymysql.connect(
    host=DB_HOST,
    port=DB_PORT,
    user=DB_USER,
    password=DB_PASS,
    database=DB_NAME,
    charset="utf8mb4",
    cursorclass=pymysql.cursors.DictCursor
)

insert_query = """
    INSERT INTO movies (
        id, title, original_title, overview, release_date, runtime,
        vote_average, vote_count, popularity, poster_path,
        backdrop_path, trailer_youtube_key, director, top_cast,
        genres_text, status
    ) VALUES (
        %(id)s, %(title)s, %(original_title)s, %(overview)s, %(release_date)s, %(runtime)s,
        %(vote_average)s, %(vote_count)s, %(popularity)s, %(poster_path)s,
        %(backdrop_path)s, %(trailer_youtube_key)s, %(director)s, %(top_cast)s,
        %(genres_text)s, %(status)s
    ) ON DUPLICATE KEY UPDATE
        title = VALUES(title),
        overview = VALUES(overview),
        runtime = COALESCE(VALUES(runtime), runtime),
        poster_path = COALESCE(NULLIF(VALUES(poster_path), ''), poster_path),
        backdrop_path = COALESCE(NULLIF(VALUES(backdrop_path), ''), backdrop_path),
        trailer_youtube_key = COALESCE(NULLIF(VALUES(trailer_youtube_key), ''), trailer_youtube_key),
        popularity = VALUES(popularity),
        vote_average = VALUES(vote_average),
        vote_count = VALUES(vote_count);
"""

try:
    with conn.cursor() as cursor:
        cursor.executemany(insert_query, safe_records)
        conn.commit()
    print("Database sync completed successfully without errors!")
finally:
    conn.close()