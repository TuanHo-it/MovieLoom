import os
from urllib.parse import quote_plus
import requests
from datetime import datetime
from sqlalchemy import create_engine
from dotenv import load_dotenv, dotenv_values

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(dotenv_path=os.path.join(BASE_DIR, ".env"), override=True)

TMDB_KEY = os.getenv("TMDB_API_KEY", "").strip()
DB_HOST = os.getenv("DB_HOST", "127.0.0.1")
DB_PORT = os.getenv("DB_PORT", "3307")
DB_USER = os.getenv("DB_USER", "ml_movie")
DB_PASS = os.getenv("DB_PASS", "")
DB_NAME = os.getenv("DB_NAME", "movieloom_movie_db")
_encoded_pass = f":{quote_plus(DB_PASS)}" if DB_PASS else ""
DEFAULT_DB_URL = f"mysql+pymysql://{DB_USER}{_encoded_pass}@{DB_HOST}:{DB_PORT}/{DB_NAME}?charset=utf8mb4"
DB_URL = os.getenv("DB_URL") or DEFAULT_DB_URL
AI_SYNC_URL = os.getenv("AI_SYNC_URL", "http://localhost:8000/api/v1/movies/sync")

_root_env_path = os.path.join(BASE_DIR, "..", ".env")
_root_secret = dotenv_values(_root_env_path).get("CF_INTERNAL_SECRET", "") if os.path.exists(_root_env_path) else ""
CF_INTERNAL_SECRET = (os.getenv("CF_INTERNAL_SECRET") or _root_secret or "movieloom-secret-key-2026").strip()

session = requests.Session()

def get_upcoming_movies(page=1):
    """Goi endpoint upcoming chinh thuc cua TMDB"""
    if not TMDB_KEY:
        print(" Loi: Chua co TMDB_API_KEY trong file .env!")
        return []
    
    url = f"https://api.themoviedb.org/3/movie/upcoming?api_key={TMDB_KEY}&language=vi-VN&page={page}&region=US"
    res = session.get(url, timeout=10)
    if res.status_code != 200 or not res.json().get("results"):
        # Fallback sang tieng Anh neu tieng Viet khong co
        url = f"https://api.themoviedb.org/3/movie/upcoming?api_key={TMDB_KEY}&language=en-US&page={page}&region=US"
        res = session.get(url, timeout=10)
    
    return res.json().get("results", []) if res.status_code == 200 else []

def get_movie_details(movie_id):
    """Lay thong tin chi tiet: Dao dien, Dien vien, Backdrop va Trailer Youtube"""
    url = f"https://api.themoviedb.org/3/movie/{movie_id}?api_key={TMDB_KEY}&append_to_response=videos,credits"
    res = session.get(url, timeout=10)
    if res.status_code != 200:
        return None
    
    data = res.json()
    
    # 1. The loai
    genres = " ".join([g.get("name", "") for g in data.get("genres", [])])
    
    # 2. Dao dien & Dien vien chinh
    credits = data.get("credits", {})
    director = next((c.get("name") for c in credits.get("crew", []) if c.get("job") == "Director"), "Dang cap nhat")
    top_cast = ", ".join([c.get("name") for c in credits.get("cast", [])[:3]]) or "Dang cap nhat"
    
    # 3. Trailer Youtube Key
    trailer_key = ""
    for v in data.get("videos", {}).get("results", []):
        if v.get("site") == "YouTube" and v.get("type") in ["Trailer", "Teaser"]:
            trailer_key = v.get("key")
            break

    return {
        "id": data.get("id"),
        "title": data.get("title") or data.get("original_title"),
        "original_title": data.get("original_title", ""),
        "overview": data.get("overview") or "Chua co tom tat noi dung.",
        "release_date": data.get("release_date") or datetime.now().strftime("%Y-%m-%d"),
        "popularity": float(data.get("popularity", 50.0)),
        "vote_average": float(data.get("vote_average", 0.0)),
        "vote_count": int(data.get("vote_count", 0)),
        "runtime": int(data.get("runtime") or 110),
        "poster_path": data.get("poster_path") or "",
        "backdrop_path": data.get("backdrop_path") or "",
        "trailer_youtube_key": trailer_key,
        "director": director,
        "top_cast": top_cast,
        "genres_text": genres,
        "status": "upcoming"
    }

def main():
    print("[1/3] Dang cao du lieu phim sap chieu rap tu TMDB...")
    raw_list = get_upcoming_movies(page=1)
    if not raw_list:
        print("Khong tim thay phim sap chieu.")
        return

    processed = []
    for item in raw_list[:12]:  # Lay 12 phim sap chieu noi bat nhat
        detail = get_movie_details(item["id"])
        if detail and detail["poster_path"]:
            processed.append(detail)
            print(f" -> Da lay: {detail['title']} (Ngay chieu: {detail['release_date']})")

    if not processed:
        return

    # [2/2] Luu truc tiep vao MySQL
    print("\n[2/3] Dang luu vao bang `movies` cua MySQL...")
    engine = create_engine(DB_URL)
    
    sql = """
    INSERT INTO movies (id, title, original_title, overview, release_date, popularity, 
                        vote_average, vote_count, runtime, poster_path, backdrop_path, 
                        trailer_youtube_key, director, top_cast, genres_text, status)
    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
    ON DUPLICATE KEY UPDATE 
        status = 'upcoming',
        release_date = VALUES(release_date),
        poster_path = VALUES(poster_path),
        backdrop_path = VALUES(backdrop_path),
        trailer_youtube_key = VALUES(trailer_youtube_key);
    """

    with engine.begin() as conn:
        for m in processed:
            conn.exec_driver_sql(sql, (
                m["id"], m["title"], m["original_title"], m["overview"], m["release_date"],
                m["popularity"], m["vote_average"], m["vote_count"], m["runtime"],
                m["poster_path"], m["backdrop_path"], m["trailer_youtube_key"],
                m["director"], m["top_cast"], m["genres_text"], m["status"]
            ))

    print(" Hoan tat! Da luu toan bo phim Upcoming thuc te vao MySQL Database.")
    
    # [3/3] Đồng bộ tự động sang AI để tạo Vector
    print("\n[3/3] Dang dong bo du lieu sang AI Engine (FastAPI) de tao Vector...")
    try:
        # Gửi mảng `processed` dưới dạng JSON tới endpoint /api/v1/movies/sync
        sync_headers = {"X-Internal-Secret": CF_INTERNAL_SECRET} if CF_INTERNAL_SECRET else {}
        ai_res = requests.post(AI_SYNC_URL, json=processed, headers=sync_headers, timeout=60)
        
        if ai_res.status_code == 200:
            print(f" Dong bo AI thanh cong: {ai_res.json()}")
        else:
            print(f" Loi dong bo AI (Status {ai_res.status_code}): {ai_res.text}")
    except requests.exceptions.RequestException as e:
        print(f" Khong the ket noi toi AI Service (FastAPI chua chay?): {e}")

if __name__ == "__main__":
    main()