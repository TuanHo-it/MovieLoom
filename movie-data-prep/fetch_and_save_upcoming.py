import os
from urllib.parse import quote_plus, unquote
import requests
from datetime import datetime, timezone, timedelta
from sqlalchemy import create_engine
from sqlalchemy.engine import URL
from dotenv import load_dotenv

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
_root_env_path = os.path.join(BASE_DIR, "..", ".env")
load_dotenv(dotenv_path=os.path.join(BASE_DIR, ".env"), override=False)
if os.path.exists(_root_env_path):
    load_dotenv(dotenv_path=_root_env_path, override=False)

TMDB_KEY = (os.getenv("TMDB_API_KEY") or os.getenv("VITE_TMDB_API_KEY") or "").strip()
DB_HOST = os.getenv("DB_HOST", "127.0.0.1").strip()
DB_PORT = int(os.getenv("DB_PORT", "3307").strip())
DB_USER = (os.getenv("MOVIE_DB_USER") or os.getenv("DB_USER") or "ml_movie").strip()
DB_PASS = os.getenv("MOVIE_DB_PASS") or os.getenv("DB_PASS") or ""
DB_NAME = (os.getenv("MOVIE_DB_NAME") or os.getenv("DB_NAME") or "movieloom_movie_db").strip()


def build_safe_engine():
    """Tao SQLAlchemy Engine va ma hoa URL neu mat khau chua ky tu dac biet."""
    raw_url = (os.getenv("DB_URL") or "").strip()
    if raw_url and "://" in raw_url:
        scheme, rest = raw_url.split("://", 1)
        if "@" in rest:
            userinfo, hostpart = rest.rsplit("@", 1)
            if ":" in userinfo:
                u, p = userinfo.split(":", 1)
                safe_u = quote_plus(unquote(u))
                safe_p = quote_plus(unquote(p))
                return create_engine(f"{scheme}://{safe_u}:{safe_p}@{hostpart}")
        return create_engine(raw_url)

    url_obj = URL.create(
        drivername="mysql+pymysql",
        username=DB_USER,
        password=DB_PASS or None,
        host=DB_HOST,
        port=DB_PORT,
        database=DB_NAME,
        query={"charset": "utf8mb4"},
    )
    return create_engine(url_obj)


AI_SYNC_URL = os.getenv("AI_SYNC_URL", "http://localhost:8000/api/v1/movies/sync")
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
    
    # Lay the loai
    genres = " ".join([g.get("name", "") for g in data.get("genres", [])])
    
    # Lay dao dien va dien vien chinh
    credits = data.get("credits", {})
    director = next((c.get("name") for c in credits.get("crew", []) if c.get("job") == "Director"), "Dang cap nhat")
    top_cast = ", ".join([c.get("name") for c in credits.get("cast", [])[:3]]) or "Dang cap nhat"
    
    # Lay ma trailer YouTube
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
        "release_date": data.get("release_date") or "",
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
    raw_list = get_upcoming_movies(page=1) + get_upcoming_movies(page=2)
    if not raw_list:
        print("Khong tim thay phim sap chieu.")
        return

    today_vn = datetime.now(timezone(timedelta(hours=7))).date().isoformat()
    seen_ids = set()
    processed = []
    for item in raw_list:
        if len(processed) >= 12:
            break
        m_id = item.get("id")
        if not m_id or m_id in seen_ids:
            continue
        seen_ids.add(m_id)
        detail = get_movie_details(m_id)
        if not detail or not detail["poster_path"]:
            continue
        # Bo qua cac phim kinh dien cu chieu lai (vd 2006) de khong ghi de status='upcoming' len phim cu
        rel_date = str(detail.get("release_date") or "")
        if len(rel_date) != 10 or rel_date <= today_vn:
            continue
        processed.append(detail)
        print(f" -> Da lay: {detail['title']} (Ngay chieu: {detail['release_date']})")

    if not processed:
        return

    # Luu danh sach phim vao MySQL
    print("\n[2/3] Dang luu vao bang `movies` cua MySQL...")
    engine = build_safe_engine()
    
    sql = """
    INSERT INTO movies (id, title, original_title, overview, release_date, popularity, 
                        vote_average, vote_count, runtime, poster_path, backdrop_path, 
                        trailer_youtube_key, director, top_cast, genres_text, status)
    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
    ON DUPLICATE KEY UPDATE 
        status = 'upcoming',
        vote_average = VALUES(vote_average),
        vote_count = VALUES(vote_count),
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

    print("[3/3] Dang dong bo voi AI Service...")
    secret = os.getenv("CF_INTERNAL_SECRET") or os.getenv("INTERNAL_SECRET", "")
    try:
        response = session.post(AI_SYNC_URL, json=processed,
                                headers={"X-Internal-Secret": secret}, timeout=90)
        response.raise_for_status()
        result = response.json()
    except (requests.RequestException, ValueError) as exc:
        raise RuntimeError("Đã lưu vào MySQL nhưng chưa đồng bộ được chỉ mục phim.") from exc
    print(f"Thêm {result.get('added_count', 0)}, cập nhật {result.get('updated_count', 0)}, "
          f"tổng số phim trong chỉ mục {result['total_movies']}.")


if __name__ == "__main__":
    main()