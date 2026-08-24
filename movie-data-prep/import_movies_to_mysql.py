import os
import sys
import io
import pickle
import requests
import pymysql
import numpy as np
import pandas as pd
from datetime import datetime
from dotenv import load_dotenv
from tqdm import tqdm

# Setup utf-8 stdout
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
load_dotenv()

TMDB_KEY = os.getenv("TMDB_API_KEY", "")
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
METADATA_PATH = os.path.join(BASE_DIR, "embeddings", "movies_metadata.pkl")

# MySQL Configuration
DB_HOST = os.getenv("DB_HOST", "localhost")
DB_PORT = int(os.getenv("DB_PORT", "3306"))
DB_USER = os.getenv("DB_USER", "root")
DB_PASS = os.getenv("DB_PASS", "")
DB_NAME = os.getenv("DB_NAME", "movieloom_db")

print("[1/4] Loading metadata from movies_metadata.pkl...")
if not os.path.exists(METADATA_PATH):
    print(f"Error: File not found at {METADATA_PATH}")
    sys.exit(1)

with open(METADATA_PATH, "rb") as f:
    payload = pickle.load(f)
    movies = payload.get("movies", [])

df = pd.DataFrame(movies).drop_duplicates(subset=['id']).reset_index(drop=True)
print(f"Total unique movies found: {len(df)}")

# Fetch poster, backdrop, trailer from TMDb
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

print(f"[2/4] Fetching Poster, Backdrop, Trailer from TMDb...")
posters, backdrops, trailers = [], [], []

for m_id in tqdm(df['id'], desc="Fetching TMDb"):
    p, b, t = get_tmdb_media(m_id)
    posters.append(p)
    backdrops.append(b)
    trailers.append(t)

df['poster_path'] = posters
df['backdrop_path'] = backdrops
df['trailer_youtube_key'] = trailers

print("[3/4] Sanitizing data and converting NaN values...")
safe_records = []
today = datetime.now().date()
for _, row in df.iterrows():
    # Parse release date
    raw_date = row.get('release_date')
    parsed_date = None
    if pd.notna(raw_date) and str(raw_date).strip() != "":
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

    # Parse numeric fields safely
    vote_avg = row.get('vote_average')
    vote_avg_val = float(vote_avg) if pd.notna(vote_avg) else 0.0

    vote_cnt = row.get('vote_count')
    vote_cnt_val = int(vote_cnt) if pd.notna(vote_cnt) else 0

    pop = row.get('popularity')
    pop_val = float(pop) if pd.notna(pop) else 0.0

    # Build safe record
    record = {
        'id': int(row['id']),
        'title': str(row.get('title') or '').strip(),
        'original_title': str(row.get('original_title') or '').strip(),
        'overview': str(row.get('overview') or '').strip(),
        'release_date': parsed_date,
        'vote_average': vote_avg_val,
        'vote_count': vote_cnt_val,
        'popularity': pop_val,
        'poster_path': str(row.get('poster_path') or '').strip(),
        'backdrop_path': str(row.get('backdrop_path') or '').strip(),
        'trailer_youtube_key': str(row.get('trailer_youtube_key') or '').strip(),
        'director': str(row.get('director') or '').strip(),
        'top_cast': str(row.get('top_cast') or '').strip(),
        'genres_text': str(row.get('genres_text') or '').strip(),
        'status': status
    }
    safe_records.append(record)

print(f"[4/4] Inserting {len(safe_records)} movies into MySQL database...")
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
        id, title, original_title, overview, release_date,
        vote_average, vote_count, popularity, poster_path,
        backdrop_path, trailer_youtube_key, director, top_cast,
        genres_text, status
    ) VALUES (
        %(id)s, %(title)s, %(original_title)s, %(overview)s, %(release_date)s,
        %(vote_average)s, %(vote_count)s, %(popularity)s, %(poster_path)s,
        %(backdrop_path)s, %(trailer_youtube_key)s, %(director)s, %(top_cast)s,
        %(genres_text)s, %(status)s
    ) ON DUPLICATE KEY UPDATE
        title = VALUES(title),
        overview = VALUES(overview),
        poster_path = VALUES(poster_path),
        backdrop_path = VALUES(backdrop_path),
        trailer_youtube_key = VALUES(trailer_youtube_key),
        popularity = VALUES(popularity),
        vote_average = VALUES(vote_average);
"""

try:
    with conn.cursor() as cursor:
        cursor.executemany(insert_query, safe_records)
        conn.commit()
    print("Database sync completed successfully without errors!")
finally:
    conn.close()