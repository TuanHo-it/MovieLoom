import os
import sys

# Setup utf-8 output encoding safely
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')

from dotenv import load_dotenv
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"))
load_dotenv(os.path.join(BASE_DIR, "..", ".env"))

from fastapi import FastAPI, Header, HTTPException
from contextlib import asynccontextmanager
from apscheduler.schedulers.background import BackgroundScheduler
from collections import defaultdict
from math import sqrt
from typing import Dict, List, Tuple

from pydantic import BaseModel, Field
from sqlalchemy import create_engine, text

DB_HOST = os.getenv("DB_HOST", "localhost")
DB_PORT = os.getenv("DB_PORT", "3306")
DB_USER = os.getenv("DB_USER", "root")
DB_PASS = os.getenv("DB_PASS") or os.getenv("DB_PASSWORD", "123456")
DB_NAME = os.getenv("DB_NAME", "movieloom_db")

DEFAULT_DB_URL = f"mysql+pymysql://{DB_USER}:{DB_PASS}@{DB_HOST}:{DB_PORT}/{DB_NAME}"
DB_URL = os.getenv("DATABASE_URL", DEFAULT_DB_URL)
engine = create_engine(DB_URL)

INTERNAL_SECRET = os.getenv("CF_INTERNAL_SECRET", "movieloom-secret-key-2026")

scheduler = BackgroundScheduler()

# Kích hoạt việc load dữ liệu ngay khi FastAPI khởi động
@asynccontextmanager
async def lifespan(app: FastAPI):
    # STARTUP 
    load_data_from_db()
    scheduler.add_job(load_data_from_db, 'interval', minutes=5)
    scheduler.start()
    print("[INFO] Đã khởi động Background Task: Cập nhật cache rating mỗi 5 phút.")
    
    yield
    
    # SHUTDOWN 
    scheduler.shutdown()
    print("[INFO] Đã tắt Background Task và giải phóng bộ nhớ.")
    
app = FastAPI(
    title="MovieLoom Item-based Collaborative Filtering",
    version="1.0",
    lifespan=lifespan
)

class CollaborativeRequest(BaseModel):
    user_id: int
    top_k: int = Field(default=10, ge=1, le=50)

class RecommendationItem(BaseModel):
    movie_id: int
    predicted_score: float
    similarity_support: int

class CollaborativeResponse(BaseModel):
    algorithm: str
    user_id: int
    recommendations: List[RecommendationItem]

# Cache chứa dữ liệu rating
cached_ratings_by_user = defaultdict(dict) #cac phim nguoi nguoi dung danh gia
cached_ratings_by_item = defaultdict(dict) #cac nguoi dung danh gia phim
user_mean_ratings = {}

#trung binh rating cua user
def calculate_user_means(ratings_by_user: Dict[int, Dict[int, float]]) -> Dict[int, float]:
    means = {}
    for user_id, ratings in ratings_by_user.items():
        if ratings:
            means[user_id] = sum(ratings.values()) / len(ratings)
    return means

def load_data_from_db():
    global cached_ratings_by_user, cached_ratings_by_item, user_mean_ratings
    
    # Tạo các dict tạm thời
    new_ratings_by_user = defaultdict(dict)
    new_ratings_by_item = defaultdict(dict)
    
    try:
        with engine.connect() as conn:
            query = text("SELECT user_id, movie_id, score FROM movie_ratings WHERE score IS NOT NULL")
            result = conn.execute(query)
            
            for row in result:
                new_ratings_by_user[row.user_id][row.movie_id] = float(row.score)
                new_ratings_by_item[row.movie_id][row.user_id] = float(row.score)
                
        new_user_mean_ratings = calculate_user_means(new_ratings_by_user)
        
        # TRÁO ĐỔI THAM CHIẾU (Atomic Swap): Đảm bảo không bị gián đoạn giữa chừng khi request khác đang đọc
        cached_ratings_by_user = new_ratings_by_user
        cached_ratings_by_item = new_ratings_by_item
        user_mean_ratings = new_user_mean_ratings
        
        print(f"[SUCCESS] Đã load {len(cached_ratings_by_user)} users và {len(cached_ratings_by_item)} movies.")
    except Exception as e:
        print(f"[ERROR] Lỗi khi kéo dữ liệu từ DB: {e}")
        

def item_similarity_adjusted_cosine(
    first_item_id: int,
    second_item_id: int,
) -> Tuple[float, set]:
    first_ratings = cached_ratings_by_item.get(first_item_id, {})
    second_ratings = cached_ratings_by_item.get(second_item_id, {})

    # tim cac user cung danh gia ca hai phim
    common_users = set(first_ratings).intersection(second_ratings)

    if len(common_users) < 2:
        return 0.0, set()

    numerator = 0.0
    first_denominator = 0.0
    second_denominator = 0.0

    for user_id in common_users:
        user_mean = user_mean_ratings.get(user_id, 0)
        
        diff_1 = first_ratings[user_id] - user_mean
        diff_2 = second_ratings[user_id] - user_mean
        
        numerator += (diff_1 * diff_2)
        first_denominator += (diff_1 * diff_1)
        second_denominator += (diff_2 * diff_2)

    denominator = sqrt(first_denominator) * sqrt(second_denominator)

    if denominator == 0:
        return 0.0, set()

    return numerator / denominator, common_users

def recommend_item_based(user_id: int, top_k: int) -> List[RecommendationItem]:
    target_user_ratings = cached_ratings_by_user.get(user_id, {})
    if not target_user_ratings:
        return []

    #loc ung vien phim chua duoc danh gia boi user hien tai
    all_movie_ids = set(cached_ratings_by_item)
    rated_movie_ids = set(target_user_ratings)
    candidate_movie_ids = all_movie_ids - rated_movie_ids

    recommendations = []

    for candidate_movie_id in candidate_movie_ids:
        weighted_score = 0.0
        similarity_total = 0.0
        
        # Dùng set để lưu danh sách user duy nhất hỗ trợ sự tương đồng này
        supporting_users = set()

        for rated_movie_id, user_score in target_user_ratings.items():
            similarity, common_users = item_similarity_adjusted_cosine(
                candidate_movie_id,
                rated_movie_id
            )

            if similarity <= 0:
                continue

            weighted_score += similarity * user_score
            similarity_total += similarity
            
            # gộp các user chung vào set để tránh đếm trùng
            supporting_users.update(common_users)

        if similarity_total == 0:
            continue

        predicted_score = min(max(weighted_score / similarity_total, 1.0), 10.0)

        recommendations.append(
            RecommendationItem(
                movie_id=candidate_movie_id,
                predicted_score=round(predicted_score, 4),
                similarity_support=len(supporting_users), # Số user chung
            )
        )

    recommendations.sort(key=lambda item: item.predicted_score, reverse=True)
    return recommendations[:top_k]

@app.get("/api/v1/cf/health")
def health_check():
    return {
        "status": "ok",
        "algorithm": "item-based-collaborative-filtering",
    }
    
@app.post("/api/v1/cf/recommend", response_model=CollaborativeResponse)
def collaborative_recommend(request: CollaborativeRequest):
    recommendations = recommend_item_based(
        user_id=request.user_id,
        top_k=request.top_k,
    )

    return CollaborativeResponse(
        algorithm="item-based-collaborative-filtering (adjusted cosine)",
        user_id=request.user_id,
        recommendations=recommendations,
    )
    
@app.post("/api/v1/cf/refresh")
def refresh_cache(x_internal_secret: str = Header(None)):
    """API để làm mới dữ liệu thủ công, yêu cầu Header bảo mật"""
    if x_internal_secret and x_internal_secret != INTERNAL_SECRET:
        raise HTTPException(status_code=403, detail="Forbidden: Sai khóa bảo mật nội bộ")
        
    load_data_from_db()
    return {
        "status": "success",
        "message": "Đã làm mới cache nguyên tử"
    }