import os
import sys
import pickle
from typing import Dict, List, Optional, Set, Tuple
import numpy as np
import faiss
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel, Field
from sqlalchemy import create_engine, text

# Setup utf-8 encoding safely
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')

# Database connection
DB_URL = os.getenv("DATABASE_URL", "mysql+pymysql://root:01238780545@localhost:3306/movieloom_db")
engine = create_engine(DB_URL)

# Shared memory context references
_faiss_index = None
_movie_vectors = None
_movies_metadata = None
_id_to_idx = None
_global_max_pop = 100.0

def set_hybrid_context(faiss_index, movie_vectors, movies_metadata, id_to_idx, global_max_pop=100.0):
    """Tiếp nhận context chia sẻ từ main.py để không nạp lại FAISS hai lần gây tốn RAM"""
    global _faiss_index, _movie_vectors, _movies_metadata, _id_to_idx, _global_max_pop
    _faiss_index = faiss_index
    _movie_vectors = movie_vectors
    _movies_metadata = movies_metadata
    _id_to_idx = id_to_idx
    _global_max_pop = global_max_pop
    print(f"[HYBRID-ENGINE] Context đã nạp thành công: {len(_movies_metadata)} phim, {movie_vectors.shape[0]} vectors.")

def ensure_context_loaded():
    """Nếu chạy độc lập không qua main.py, tự động nạp artifacts từ đĩa"""
    global _faiss_index, _movie_vectors, _movies_metadata, _id_to_idx, _global_max_pop
    if _faiss_index is not None and _movie_vectors is not None and _movies_metadata is not None:
        return

    base_dir = os.path.dirname(os.path.abspath(__file__))
    emb_dir = os.getenv("EMBEDDINGS_DIR")
    if not emb_dir or not os.path.exists(emb_dir):
        local_emb = os.path.join(base_dir, "embeddings")
        if os.path.exists(local_emb):
            emb_dir = local_emb
        else:
            emb_dir = os.path.abspath(os.path.join(base_dir, "..", "movie-data-prep", "embeddings"))
    faiss_path = os.path.join(emb_dir, "faiss_index.bin")
    metadata_path = os.path.join(emb_dir, "movies_metadata.pkl")
    vectors_path = os.path.join(emb_dir, "movie_vectors.npy")

    if not os.path.exists(faiss_path) or not os.path.exists(metadata_path) or not os.path.exists(vectors_path):
        raise RuntimeError("Không tìm thấy các file embeddings (faiss_index.bin, movies_metadata.pkl, movie_vectors.npy)")

    print("[HYBRID-ENGINE] Đang nạp độc lập FAISS index và movie vectors...")
    _faiss_index = faiss.read_index(faiss_path)
    _movie_vectors = np.load(vectors_path).astype(np.float32)
    with open(metadata_path, "rb") as f:
        payload = pickle.load(f)
        _movies_metadata = payload["movies"]
        _global_max_pop = payload.get("global_max_popularity", 100.0)

    _id_to_idx = {m['id']: idx for idx, m in enumerate(_movies_metadata)}
    print(f"[HYBRID-ENGINE] Tải độc lập hoàn tất: {len(_movies_metadata)} phim.")

# Import Collaborative Service modules
try:
    from collaborative_service import (
        cached_ratings_by_user,
        cached_ratings_by_item,
        user_mean_ratings,
        recommend_item_based,
        load_data_from_db as load_cf_data
    )
except ImportError:
    from .collaborative_service import (
        cached_ratings_by_user,
        cached_ratings_by_item,
        user_mean_ratings,
        recommend_item_based,
        load_data_from_db as load_cf_data
    )


# ==============================================================================
# PYDANTIC SCHEMAS
# ==============================================================================

class HybridRecommendRequest(BaseModel):
    user_id: int = Field(..., description="ID người dùng cần gợi ý", example=3)
    top_k: int = Field(default=10, ge=1, le=50, description="Số lượng phim đề xuất")
    alpha: Optional[float] = Field(default=None, ge=0.0, le=1.0, description="Trọng số Content-Based (null = tự động tính thích ứng động)")

class HybridMovieItem(BaseModel):
    id: int
    title: str
    genres: str
    genres_text: str
    director: str
    top_cast: str
    overview: str
    poster_path: str
    backdrop_path: str
    trailer_youtube_key: str
    release_date: str
    vote_average: float
    popularity: float
    runtime: int
    cb_score: float = Field(..., description="Điểm tương đồng nội dung [0.0, 1.0]")
    cf_predicted_score: float = Field(..., description="Điểm rating CF dự đoán [1.0, 10.0]")
    cf_norm_score: float = Field(..., description="Điểm CF đã chuẩn hóa về [0.0, 1.0]")
    hybrid_score: float = Field(..., description="Điểm lai theo trọng số alpha")
    booking_boosted: bool = Field(..., description="Có được cộng thưởng từ lịch sử đặt vé hay không")
    final_score: float = Field(..., description="Điểm xếp hạng tổng hợp cuối cùng")
    match_percentage: int = Field(..., description="Tỷ lệ phù hợp hiển thị trên UI (%)")
    explanation: str = Field(..., description="Lý do gợi ý giải thích rõ ràng cho người dùng")

class HybridRecommendResponse(BaseModel):
    status: str
    user_id: int
    algorithm: str
    applied_alpha: float
    cf_weight: float
    user_ratings_count: int
    user_bookings_count: int
    user_status_label: str
    total_recommendations: int
    recommendations: List[HybridMovieItem]


# ==============================================================================
# HELPER FUNCTIONS: DATABASE & USER PROFILES
# ==============================================================================

def get_user_ratings_from_db(user_id: int) -> Dict[int, float]:
    """Lấy danh sách đánh giá của user từ MySQL"""
    ratings = {}
    try:
        with engine.connect() as conn:
            stmt = text("SELECT movie_id, score FROM movie_ratings WHERE user_id = :uid AND score IS NOT NULL")
            rows = conn.execute(stmt, {"uid": user_id}).fetchall()
            for r in rows:
                ratings[int(r[0])] = float(r[1])
    except Exception as e:
        print(f"[HYBRID-WARN] Lỗi lấy ratings của user {user_id}: {e}")
    return ratings

def get_user_bookings_from_db(user_id: int) -> Tuple[List[int], Set[str], Set[str]]:
    """
    Lấy danh sách phim đã đặt vé thành công từ bảng bookings
    Trả về: (booked_movie_ids, booked_genres, booked_directors)
    """
    booked_movie_ids = []
    booked_genres = set()
    booked_directors = set()

    try:
        with engine.connect() as conn:
            # Lấy email của user để tra cứu theo cả id hoặc email
            user_row = conn.execute(text("SELECT email FROM users WHERE id = :uid"), {"uid": user_id}).fetchone()
            user_email = user_row[0] if user_row else ""

            stmt = text("""
                SELECT movie_id 
                FROM bookings 
                WHERE (user_id = :uid_str OR user_id = :u_email) 
                  AND status = 'CONFIRMED'
            """)
            rows = conn.execute(stmt, {"uid_str": str(user_id), "u_email": user_email}).fetchall()
            
            for r in rows:
                try:
                    m_id = int(r[0])
                    booked_movie_ids.append(m_id)
                    if _id_to_idx and m_id in _id_to_idx:
                        idx = _id_to_idx[m_id]
                        m = _movies_metadata[idx]
                        genres_text = m.get("genres_text", "") or ""
                        for g in genres_text.replace(",", " ").split():
                            if g.strip():
                                booked_genres.add(g.strip().lower())
                        director = (m.get("director", "") or "").strip().lower()
                        if director:
                            booked_directors.add(director)
                except ValueError:
                    continue
    except Exception as e:
        print(f"[HYBRID-WARN] Lỗi lấy thông tin bookings của user {user_id}: {e}")

    return booked_movie_ids, booked_genres, booked_directors


def compute_dynamic_alpha(ratings_count: int, explicit_alpha: Optional[float] = None) -> Tuple[float, str]:
    """
    Tính trọng số thích ứng động (Dynamic Adaptive Weight) αu dựa trên số lượng đánh giá của user
    """
    if explicit_alpha is not None:
        alpha = max(0.0, min(1.0, float(explicit_alpha)))
        return alpha, f"Tùy chỉnh thủ công (α = {alpha:.2f})"

    if ratings_count == 0:
        return 1.0, "Người dùng mới (Cold-Start: 100% Content-Based)"
    elif 1 <= ratings_count <= 4:
        return 0.70, "Người dùng mới có ít tương tác (70% Content-Based, 30% CF)"
    elif 5 <= ratings_count <= 14:
        return 0.50, "Người dùng tích cực trung bình (Cân bằng 50% CB, 50% CF)"
    else:
        return 0.35, "Người dùng thâm niên giàu dữ liệu (35% CB, 65% CF)"


# ==============================================================================
# CORE HYBRID RECOMMENDATION ALGORITHM
# ==============================================================================

def generate_hybrid_recommendations(
    user_id: int,
    top_k: int = 10,
    custom_alpha: Optional[float] = None
) -> HybridRecommendResponse:
    ensure_context_loaded()

    # 1. Trích xuất dữ liệu tương tác của người dùng
    user_ratings = get_user_ratings_from_db(user_id)
    booked_movie_ids, booked_genres, booked_directors = get_user_bookings_from_db(user_id)
    ratings_count = len(user_ratings)
    bookings_count = len(booked_movie_ids)

    # Tập các phim đã tương tác (đã vote hoặc đã đặt vé) để loại trừ khỏi đề xuất
    interacted_ids = set(user_ratings.keys()).union(set(booked_movie_ids))

    # 2. Xác định trọng số lai thích ứng αu
    alpha_cb, status_label = compute_dynamic_alpha(ratings_count, custom_alpha)
    alpha_cf = round(1.0 - alpha_cb, 4)

    # 3. Bước A: Xây dựng Vector Hồ sơ Sở thích & Tính điểm Content-Based (S_CB)
    # Gom các phim user thích (rating >= 6.0) và phim đã đặt vé
    profile_vector = np.zeros(384, dtype=np.float32)
    has_profile = False

    # Phim đánh giá cao (Trọng số từ 0.2 đến 1.0)
    for m_id, score in user_ratings.items():
        if score >= 6.0 and m_id in _id_to_idx:
            weight = (score - 5.0) / 5.0
            idx = _id_to_idx[m_id]
            profile_vector += weight * _movie_vectors[idx]
            has_profile = True

    # Phim đã đặt vé (Trọng số cam kết mạnh nhất: 1.25)
    for b_id in booked_movie_ids:
        if b_id in _id_to_idx:
            idx = _id_to_idx[b_id]
            profile_vector += 1.25 * _movie_vectors[idx]
            has_profile = True

    cb_scores: Dict[int, float] = {}

    if has_profile:
        # Chuẩn hóa L2 vector hồ sơ người dùng
        norm = np.linalg.norm(profile_vector)
        if norm > 0:
            profile_vector = profile_vector / norm

        # Tính độ tương đồng Cosine với toàn bộ kho phim bằng tích vô hướng
        cosine_sims = np.dot(_movie_vectors, profile_vector)  # shape (N,)
        for idx, cand_m in enumerate(_movies_metadata):
            cand_id = cand_m.get("id")
            if cand_id in interacted_ids:
                continue

            sim = max(0.0, min(1.0, float(cosine_sims[idx])))
            bayesian = float(cand_m.get("bayesian_rating", 0.5))
            pop = np.log1p(float(cand_m.get("popularity", 1.0))) / np.log1p(_global_max_pop)

            # Công thức xếp hạng nội dung kết hợp độ uy tín
            s_cb = 0.70 * sim + 0.20 * bayesian + 0.10 * pop
            cb_scores[cand_id] = round(float(s_cb), 4)
    else:
        # Cold Start: Người dùng chưa có rating/vé -> Dùng Bayesian Rating và Popularity
        for cand_m in _movies_metadata:
            cand_id = cand_m.get("id")
            if cand_id in interacted_ids:
                continue
            bayesian = float(cand_m.get("bayesian_rating", 0.5))
            pop = np.log1p(float(cand_m.get("popularity", 1.0))) / np.log1p(_global_max_pop)
            s_cb = 0.70 * bayesian + 0.30 * pop
            cb_scores[cand_id] = round(float(s_cb), 4)

    # 4. Bước B: Tính điểm Collaborative Filtering (S_CF_norm)
    cf_scores: Dict[int, float] = {}
    
    # Chỉ gọi CF nếu user đã có đánh giá và trọng số CF > 0
    if ratings_count > 0 and alpha_cf > 0:
        try:
            # Lấy top 60 ứng viên từ thuật toán Collaborative Filtering
            cf_raw_recs = recommend_item_based(user_id=user_id, top_k=60)
            for item in cf_raw_recs:
                cf_scores[item.movie_id] = float(item.predicted_score)
        except Exception as e:
            print(f"[HYBRID-WARN] Lỗi khi tính CF cho user {user_id}: {e}")

    # Tính điểm trung bình của user để làm giá trị fallback cho CF
    user_mean = user_mean_ratings.get(user_id, 6.5) if ratings_count > 0 else 6.0

    # 5. Bước C: Phối hợp Trọng số Lai & Tăng cường Đặt vé (Booking Boosting)
    scored_candidates = []

    for cand_m in _movies_metadata:
        cand_id = cand_m.get("id")
        if cand_id in interacted_ids:
            continue

        s_cb = cb_scores.get(cand_id, 0.5)

        # Chuẩn hóa điểm CF về thang [0.0, 1.0]: (score - 1.0) / 9.0
        if cand_id in cf_scores:
            cf_pred = cf_scores[cand_id]
        else:
            cf_pred = user_mean  # Fallback nếu CF không phủ sóng phim này

        cf_norm = max(0.0, min(1.0, (cf_pred - 1.0) / 9.0))

        # Công thức lai theo trọng số cốt lõi:
        s_hybrid = (alpha_cb * s_cb) + (alpha_cf * cf_norm)

        # Kiểm tra tăng cường từ lịch sử đặt vé (Booking Affinity Boosting)
        booking_boosted = False
        cand_genres_text = (cand_m.get("genres_text", "") or "").lower()
        cand_director = (cand_m.get("director", "") or "").lower().strip()

        if booked_directors and cand_director and cand_director in booked_directors:
            booking_boosted = True
        elif booked_genres:
            for g in cand_genres_text.replace(",", " ").split():
                if g.strip() in booked_genres:
                    booking_boosted = True
                    break

        if booking_boosted:
            s_final = s_hybrid * 1.20  # Thưởng thêm 20% điểm số
        else:
            s_final = s_hybrid

        # Tạo giải thích trực quan (Explainable AI)
        if booking_boosted:
            exp = f"Gợi ý kết hợp {int(alpha_cb*100)}% gu phim & {int(alpha_cf*100)}% đánh giá cộng đồng. Đặc biệt ưu tiên vì cùng gu phim bạn đã đặt vé."
        elif alpha_cb == 1.0:
            exp = "Gợi ý dựa trên các tác phẩm có nội dung và đánh giá xuất sắc nhất."
        else:
            exp = f"Cân đối {int(alpha_cb*100)}% sở thích cá nhân và {int(alpha_cf*100)}% từ người xem có cùng thị hiếu."

        match_pct = int(round(min(s_final, 1.0) * 100))

        item = HybridMovieItem(
            id=int(cand_id),
            title=str(cand_m.get("title", "")),
            genres=str(cand_m.get("genres_text", "") or ""),
            genres_text=str(cand_m.get("genres_text", "") or ""),
            director=str(cand_m.get("director", "") or ""),
            top_cast=str(cand_m.get("top_cast", "") or ""),
            overview=str(cand_m.get("overview", "") or ""),
            poster_path=str(cand_m.get("poster_path", "") or ""),
            backdrop_path=str(cand_m.get("backdrop_path", "") or ""),
            trailer_youtube_key=str(cand_m.get("trailer_youtube_key", "") or ""),
            release_date=str(cand_m.get("release_date", "") or ""),
            vote_average=float(cand_m.get("vote_average", 0.0) or 0.0),
            popularity=float(cand_m.get("popularity", 0.0) or 0.0),
            runtime=int(cand_m.get("runtime", 0) or 0),
            cb_score=round(float(s_cb), 4),
            cf_predicted_score=round(float(cf_pred), 2),
            cf_norm_score=round(float(cf_norm), 4),
            hybrid_score=round(float(s_hybrid), 4),
            booking_boosted=booking_boosted,
            final_score=round(float(s_final), 4),
            match_percentage=match_pct,
            explanation=exp
        )
        scored_candidates.append(item)

    # 6. Sắp xếp điểm giảm dần và cắt lấy Top-K
    scored_candidates.sort(key=lambda x: x.final_score, reverse=True)
    top_recommendations = scored_candidates[:top_k]

    return HybridRecommendResponse(
        status="success",
        user_id=user_id,
        algorithm="weighted_adaptive_hybrid",
        applied_alpha=alpha_cb,
        cf_weight=alpha_cf,
        user_ratings_count=ratings_count,
        user_bookings_count=bookings_count,
        user_status_label=status_label,
        total_recommendations=len(top_recommendations),
        recommendations=top_recommendations
    )


# ==============================================================================
# FASTAPI ROUTER DEFINITION
# ==============================================================================

router = APIRouter(prefix="/api/v1/recommend/hybrid", tags=["Hybrid Recommendation"])

@router.get("/health")
def hybrid_health():
    ensure_context_loaded()
    return {
        "status": "ok",
        "algorithm": "weighted_adaptive_hybrid",
        "movies_loaded": len(_movies_metadata) if _movies_metadata else 0,
        "features": ["Content-Based FAISS", "Item-Based CF Adjusted Cosine", "Dynamic Alpha", "Booking Boosting"]
    }

@router.post("", response_model=HybridRecommendResponse)
def get_hybrid_recommendations_post(req: HybridRecommendRequest):
    try:
        return generate_hybrid_recommendations(
            user_id=req.user_id,
            top_k=req.top_k,
            custom_alpha=req.alpha
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Lỗi phân hệ gợi ý lai: {str(e)}")

@router.get("/{user_id}", response_model=HybridRecommendResponse)
def get_hybrid_recommendations_get(
    user_id: int,
    top_k: int = 10,
    alpha: Optional[float] = None
):
    try:
        return generate_hybrid_recommendations(
            user_id=user_id,
            top_k=top_k,
            custom_alpha=alpha
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Lỗi phân hệ gợi ý lai: {str(e)}")
