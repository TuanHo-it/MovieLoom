import os
import sys
import io
import json
import pickle
import requests
import warnings
import numpy as np
import pandas as pd
from datetime import datetime, timezone, timedelta
from sentence_transformers import SentenceTransformer
import faiss
from dotenv import load_dotenv
from tqdm import tqdm

# Tat canh bao symlink tu HuggingFace tren Windows
os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"
warnings.filterwarnings("ignore", category=UserWarning, module="huggingface_hub")

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(dotenv_path=os.path.join(BASE_DIR, ".env"), override=True)

EMB_DIR = os.path.join(BASE_DIR, "embeddings")
os.makedirs(EMB_DIR, exist_ok=True)

MOVIES_CSV = os.path.join(BASE_DIR, "data", "tmdb_5000_movies.csv")
CREDITS_CSV = os.path.join(BASE_DIR, "data", "tmdb_5000_credits.csv")
FAISS_PATH = os.path.join(EMB_DIR, "faiss_index.bin")
METADATA_PATH = os.path.join(EMB_DIR, "movies_metadata.pkl")
VECTORS_PATH = os.path.join(EMB_DIR, "movie_vectors.npy")
TMDB_KEY = os.getenv("TMDB_API_KEY", "")

# Doc va gop du lieu phim va dien vien
print("[1/5] Load và Merge TMDB Dataset...")
m_df = pd.read_csv(MOVIES_CSV)
c_df = pd.read_csv(CREDITS_CSV).rename(columns={'movie_id': 'id'})
df = m_df.merge(c_df[['id', 'cast', 'crew']], on='id', how='inner')

# Loai bo cac dong thieu tieu de hoac mo ta
df = df.dropna(subset=['overview', 'title']).reset_index(drop=True)
df['release_date'] = df['release_date'].fillna("")
df['popularity'] = df['popularity'].fillna(0.0)
df['vote_average'] = df['vote_average'].fillna(0.0)
df['vote_count'] = df['vote_count'].fillna(0)

# Trich xuat dac trung va tinh diem Bayesian
def parse_names(json_str, limit=None):
    try:
        items = json.loads(json_str)
        names = [item['name'] for item in items]
        return " ".join(names[:limit] if limit else names)
    except Exception:
        return ""

def get_director(crew_json):
    try:
        for m in json.loads(crew_json):
            if m.get('job') == 'Director':
                return m.get('name', '')
        return ""
    except Exception:
        return ""

print("[2/5] Trích xuất thực thể và tính Bayesian Weighted Rating...")
df['genres_text'] = df['genres'].apply(parse_names)
df['keywords_text'] = df['keywords'].apply(parse_names)
df['top_cast'] = df['cast'].apply(lambda x: parse_names(x, limit=3))
df['director'] = df['crew'].apply(get_director)
df['countries_text'] = df['production_countries'].apply(parse_names)
df['companies_text'] = df['production_companies'].apply(parse_names)
df['release_year'] = pd.to_datetime(df['release_date'], errors='coerce').dt.year.fillna(0).astype(int)

# Cong thuc Bayesian Rating: WR = (v/(v+m))*R + (m/(v+m))*C
C = df['vote_average'].mean()
m = df['vote_count'].quantile(0.70)

def calc_bayesian(row):
    v = row['vote_count']
    R = row['vote_average']
    if v + m == 0:
        return float(R / 10.0)
    wr = (v / (v + m)) * R + (m / (v + m)) * C
    return float(np.clip(wr / 10.0, 0.0, 1.0))

df['bayesian_rating'] = df.apply(calc_bayesian, axis=1)

# Anh xa ma ngon ngu thanh tu khoa mo ta
LANG_MAP = {
    'ja': 'Japanese Anime Japan',
    'ko': 'Korean K-Drama Korea',
    'zh': 'Chinese Hong Kong China Martial Arts',
    'cn': 'Chinese Hong Kong China Martial Arts',
    'fr': 'French France Cinema',
    'es': 'Spanish Spain Latin America',
    'de': 'German Germany Cinema',
    'hi': 'Indian Bollywood India Hindi',
    'it': 'Italian Italy Cinema',
    'en': 'English Hollywood'
}

def build_generic_soup(row):
    title = str(row.get('title', ''))
    orig_title = str(row.get('original_title', ''))
    lang_code = str(row.get('original_language', '')).lower()
    lang_enriched = LANG_MAP.get(lang_code, lang_code)
    countries = str(row.get('countries_text', ''))
    companies = str(row.get('companies_text', ''))
    genres = str(row.get('genres_text', ''))
    keywords = str(row.get('keywords_text', ''))
    director = str(row.get('director', ''))
    cast = str(row.get('top_cast', ''))
    overview = str(row.get('overview', ''))

    soup_tokens = [
        title,
        orig_title if orig_title != title else "",
        f"Language: {lang_enriched}",
        f"Origin: {countries}",
        f"Studios: {companies}",
        f"Genres: {genres}",
        f"Keywords: {keywords}",
        f"Director: {director} Cast: {cast}",
        overview
    ]
    return " ".join([t.strip() for t in soup_tokens if t.strip()])

df['soup'] = df.apply(build_generic_soup, axis=1)

# Lay poster, backdrop va trailer tu TMDB
session = requests.Session()
def fetch_media(movie_id):
    if not TMDB_KEY:
        return "", "", ""
    url = f"https://api.themoviedb.org/3/movie/{movie_id}?api_key={TMDB_KEY}&append_to_response=videos"
    try:
        res = session.get(url, timeout=3)
        if res.status_code == 200:
            data = res.json()
            poster = data.get("poster_path", "") or ""
            backdrop = data.get("backdrop_path", "") or ""
            trailer = ""
            for v in data.get("videos", {}).get("results", []):
                if v.get("site") == "YouTube" and v.get("type") in ["Trailer", "Teaser"]:
                    trailer = v.get("key")
                    break
            return trailer, poster, backdrop
    except Exception:
        pass
    return "", "", ""

print(f"[3/5] Sync Poster & Trailer TMDB cho {len(df)} phim...")
tqdm.pandas(desc="TMDB Sync")
media = df['id'].progress_apply(fetch_media)
df['trailer_youtube_key'] = [r[0] for r in media]
df['poster_path'] = [r[1] for r in media]
df['backdrop_path'] = [r[2] for r in media]

# Gan trang thai phat hanh upcoming hoac released
today = datetime.now(timezone(timedelta(hours=7))).strftime("%Y-%m-%d")
df['status'] = np.where(
    df['release_date'].fillna("") > today,
    'upcoming',
    'released'
)

# Tao vector embedding da ngon ngu
print("[4/5] Encode Vector đa ngôn ngữ (paraphrase-multilingual-MiniLM-L12-v2)...")
model = SentenceTransformer('paraphrase-multilingual-MiniLM-L12-v2')
corpus = df['soup'].tolist()
embeddings = model.encode(corpus, show_progress_bar=True, convert_to_numpy=True)
faiss.normalize_L2(embeddings)

# Luu FAISS index, ma tran vector va metadata
print("[5/5] Ghi các tệp Index, Vectors và Metadata...")
dim = embeddings.shape[1]
index = faiss.IndexFlatIP(dim)
index.add(embeddings)
faiss.write_index(index, FAISS_PATH)

np.save(VECTORS_PATH, embeddings)

meta_cols = [
    'id', 'title', 'original_title', 'overview', 'genres_text',
    'top_cast', 'director', 'vote_average', 'vote_count', 'bayesian_rating',
    'popularity', 'release_date', 'release_year', 'trailer_youtube_key',
    'poster_path', 'backdrop_path', 'runtime', 'status',
    'original_language', 'countries_text'
]
records = df[[c for c in meta_cols if c in df.columns]].to_dict('records')

for i, r in enumerate(records):
    r['matrix_idx'] = i

payload = {
    "global_max_popularity": float(df['popularity'].max()),
    "movies": records
}

with open(METADATA_PATH, 'wb') as f:
    pickle.dump(payload, f)

print(f"Hoàn tất! Dataset: {len(records)} phim | Matrix: {embeddings.shape} | FAISS Index: {index.ntotal}")