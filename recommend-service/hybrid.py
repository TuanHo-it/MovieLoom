"""
ai-service/recommend/hybrid.py
Thuật toán Hybrid Recommendation điều phối Content-Based (CB) và Collaborative Filtering (CF).

Trách nhiệm duy nhất của Hybrid:
1. Trích xuất tín hiệu người dùng (Ratings & Confirmed Bookings).
2. Gọi `recommend.content_based.compute_content_based_scores(...)` để lấy điểm S_CB.
3. Gọi `recommend.collaborative.recommend_item_based(...)` để lấy điểm S_CF.
4. Chuẩn hóa điểm CF về [0.0, 1.0]: S_CF_norm = clamp((predicted_rating - 1.0) / 9.0, 0.0, 1.0).
5. Tính trọng số thích ứng động (Dynamic Alpha α_u).
6. Kết hợp tuyến tính: S_Hybrid = α_u * S_CB + (1 - α_u) * S_CF_norm.
7. Áp dụng Booking Affinity Boost (+20% khi trùng đạo diễn hoặc thể loại vé đã đặt).
8. Sắp xếp, cắt Top-K và sinh lời giải thích (Explainable AI).

KHÔNG tự tính vector hồ sơ người dùng, KHÔNG tự lặp tính Cosine Similarity của CB,
KHÔNG nhân bản thuật toán CF và KHÔNG giữ bản sao mutable cache gây stale state.
"""

import os
import urllib.error
import urllib.parse
from typing import Any, Dict, List, Optional, Set, Tuple

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

try:
    from . import collaborative, content_based
    from .content_based import ContentBasedContext
except (ImportError, ValueError):
    import collaborative
    import content_based
    from content_based import ContentBasedContext

INTERACTION_SERVICE_URL = (os.getenv("INTERACTION_SERVICE_URL") or "http://localhost:8083").rstrip("/")
IDENTITY_SERVICE_URL = (os.getenv("IDENTITY_SERVICE_URL") or "http://localhost:8081").rstrip("/")
TICKET_SERVICE_URL = (os.getenv("TICKET_SERVICE_URL") or "http://localhost:8002").rstrip("/")


# ==============================================================================
# CONTEXT DELEGATION (Không lưu bản sao vector rời rạc để tránh stale state)
# ==============================================================================

def set_hybrid_context(
    faiss_index: Optional[Any],
    movie_vectors: Any,
    movies_metadata: List[Dict[str, Any]],
    id_to_idx: Optional[Dict[int, int]] = None,
    global_max_pop: float = 100.0,
) -> ContentBasedContext:
    """
    Tiếp nhận context chia sẻ từ main.py và ủy quyền trực tiếp cho `content_based`.
    """
    ctx = content_based.set_content_based_context(
        faiss_index=faiss_index,
        movie_vectors=movie_vectors,
        movies_metadata=movies_metadata,
        id_to_idx=id_to_idx,
        global_max_pop=global_max_pop,
    )
    print(
        f"[HYBRID-ENGINE] Context đã nạp thành công: {len(ctx.movies_metadata)} phim, "
        f"{ctx.movie_vectors.shape[0]} vectors."
    )
    return ctx


def ensure_context_loaded(
    context: Optional[ContentBasedContext] = None,
) -> ContentBasedContext:
    """Đảm bảo ngữ cảnh Content-Based đã sẵn sàng."""
    return content_based.ensure_context_loaded(context=context)


# ==============================================================================
# PYDANTIC SCHEMAS (Bảo toàn 100% hợp đồng API với Frontend & Movie Service)
# ==============================================================================

class HybridRecommendRequest(BaseModel):
    user_id: int = Field(..., description="ID người dùng cần gợi ý", example=3)
    top_k: int = Field(default=10, ge=1, le=50, description="Số lượng phim đề xuất")
    alpha: Optional[float] = Field(
        default=None,
        ge=0.0,
        le=1.0,
        description="Trọng số Content-Based (null = tự động tính thích ứng động)",
    )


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
# HELPER FUNCTIONS: USER SIGNALS & DYNAMIC ALPHA
# ==============================================================================

def _get_internal_secret() -> str:
    return (
        collaborative.INTERNAL_SECRET
        or os.getenv("INTERNAL_SECRET")
        or os.getenv("CF_INTERNAL_SECRET")
        or ""
    )


def get_user_ratings_from_api(
    user_id: int,
    interaction_url: Optional[str] = None,
    internal_secret: Optional[str] = None,
) -> Dict[int, float]:
    """
    Lấy danh sách đánh giá của user qua Interaction Service Internal API.
    Fallback sang snapshot cache in-memory nếu Interaction Service tạm thời không khả dụng.
    """
    base_url = (interaction_url or os.getenv("INTERACTION_SERVICE_URL") or INTERACTION_SERVICE_URL).rstrip("/")
    secret = internal_secret if internal_secret is not None else _get_internal_secret()

    if not secret:
        print(f"[HYBRID-WARN] Thiếu internal secret khi lấy ratings user {user_id}; fallback CF snapshot.")
        return collaborative.get_user_ratings_from_cache(user_id)

    try:
        url = f"{base_url}/internal/ratings/user/{int(user_id)}"
        payload = collaborative._fetch_internal_json(url, secret=secret, timeout=3.0)
        ratings: Dict[int, float] = {}
        for item in payload.get("ratings") or []:
            mid = item.get("movieId")
            score = item.get("score")
            if mid is not None and score is not None:
                ratings[int(mid)] = float(score)
        return ratings
    except Exception as e:
        print(f"[HYBRID-WARN] Lỗi lấy ratings của user {user_id} qua API ({e}); fallback CF snapshot.")
        return collaborative.get_user_ratings_from_cache(user_id)


def get_user_ratings_from_db(
    user_id: int,
    *_args: Any,
    **_kwargs: Any,
) -> Dict[int, float]:
    """Entrypoint tương thích ngược; ủy quyền qua Internal API của Interaction Service."""
    return get_user_ratings_from_api(user_id)


def _lookup_user_email_from_identity(
    user_id: int,
    identity_url: Optional[str] = None,
    internal_secret: Optional[str] = None,
) -> str:
    """Tra cứu email của user từ Identity Service để ánh xạ legacy bookings keyed by email."""
    base_url = (identity_url or os.getenv("IDENTITY_SERVICE_URL") or IDENTITY_SERVICE_URL).rstrip("/")
    secret = internal_secret if internal_secret is not None else _get_internal_secret()
    if not secret:
        return ""

    try:
        url = f"{base_url}/internal/users/{int(user_id)}"
        payload = collaborative._fetch_internal_json(url, secret=secret, timeout=2.0)
        return str(payload.get("email") or "").strip()
    except urllib.error.HTTPError as e:
        if e.code != 404:
            print(f"[HYBRID-WARN] Identity lookup HTTP {e.code} cho user {user_id}: {e}")
        return ""
    except Exception as e:
        print(f"[HYBRID-WARN] Identity Service không khả dụng khi tra email user {user_id}: {e}")
        return ""


def get_user_bookings_from_api(
    user_id: int,
    context: Optional[ContentBasedContext] = None,
    identity_url: Optional[str] = None,
    ticket_url: Optional[str] = None,
    internal_secret: Optional[str] = None,
) -> Tuple[List[int], Set[str], Set[str]]:
    """
    Lấy danh sách phim đã đặt vé thành công (CONFIRMED) qua Identity + Ticket Internal APIs.
    Hỗ trợ ánh xạ legacy user_id số lẫn email. Fallback an toàn ([], set(), set()) khi upstream lỗi.
    """
    booked_movie_ids: List[int] = []
    booked_genres: Set[str] = set()
    booked_directors: Set[str] = set()

    active_ctx = context if context is not None else content_based.get_context()
    secret = internal_secret if internal_secret is not None else _get_internal_secret()
    if not secret:
        print(f"[HYBRID-WARN] Thiếu internal secret khi lấy bookings user {user_id}.")
        return booked_movie_ids, booked_genres, booked_directors

    user_email = _lookup_user_email_from_identity(
        user_id,
        identity_url=identity_url,
        internal_secret=secret,
    )

    base_ticket_url = (ticket_url or os.getenv("TICKET_SERVICE_URL") or TICKET_SERVICE_URL).rstrip("/")
    try:
        params: Dict[str, str] = {"userId": str(int(user_id))}
        if user_email:
            params["email"] = user_email
        query = urllib.parse.urlencode(params)
        url = f"{base_ticket_url}/internal/bookings/confirmed-movies?{query}"
        payload = collaborative._fetch_internal_json(url, secret=secret, timeout=3.0)

        for raw_mid in payload.get("movieIds") or []:
            try:
                m_id = int(raw_mid)
                booked_movie_ids.append(m_id)
                if active_ctx and m_id in active_ctx.id_to_idx:
                    idx = active_ctx.id_to_idx[m_id]
                    m = active_ctx.movies_metadata[idx]
                    genres_text = m.get("genres_text", "") or ""
                    for g in genres_text.replace(",", " ").split():
                        if g.strip():
                            booked_genres.add(g.strip().lower())
                    director = (m.get("director", "") or "").strip().lower()
                    if director:
                        booked_directors.add(director)
            except (ValueError, TypeError):
                continue
    except Exception as e:
        print(f"[HYBRID-WARN] Lỗi lấy thông tin bookings của user {user_id} qua API: {e}")

    return booked_movie_ids, booked_genres, booked_directors


def get_user_bookings_from_db(
    user_id: int,
    context: Optional[ContentBasedContext] = None,
    *_args: Any,
    **_kwargs: Any,
) -> Tuple[List[int], Set[str], Set[str]]:
    """Entrypoint tương thích ngược; ủy quyền qua Identity + Ticket Internal APIs."""
    return get_user_bookings_from_api(user_id, context=context)


def compute_dynamic_alpha(
    ratings_count: int,
    explicit_alpha: Optional[float] = None,
) -> Tuple[float, str]:
    """
    Tính trọng số thích ứng động (Dynamic Adaptive Weight) α_u dựa trên số lượng đánh giá của user.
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


def normalize_cf_score(predicted_rating: float) -> float:
    """Chuẩn hóa điểm CF từ thang [1.0, 10.0] về [0.0, 1.0]: clamp((score - 1.0) / 9.0, 0, 1)."""
    return max(0.0, min(1.0, (float(predicted_rating) - 1.0) / 9.0))


# ==============================================================================
# CORE HYBRID ORCHESTRATION ALGORITHM
# ==============================================================================

def generate_hybrid_recommendations(
    user_id: int,
    top_k: int = 10,
    custom_alpha: Optional[float] = None,
    context: Optional[ContentBasedContext] = None,
) -> HybridRecommendResponse:
    """
    Điều phối gợi ý lai (Hybrid Recommendation) bằng cách gọi module `content_based` và `collaborative`.
    """
    active_ctx = ensure_context_loaded(context=context)

    # 1. Trích xuất tín hiệu tương tác của người dùng
    user_ratings = get_user_ratings_from_db(user_id)
    booked_movie_ids, booked_genres, booked_directors = get_user_bookings_from_db(
        user_id, context=active_ctx
    )
    ratings_count = len(user_ratings)
    bookings_count = len(booked_movie_ids)

    # Tập các phim đã tương tác (đã vote hoặc đã đặt vé) để loại trừ khỏi đề xuất
    interacted_ids: Set[int] = set(user_ratings.keys()).union(set(booked_movie_ids))

    # 2. Xác định trọng số lai thích ứng α_u
    alpha_cb, status_label = compute_dynamic_alpha(ratings_count, custom_alpha)
    alpha_cf = round(1.0 - alpha_cb, 4)

    # 3. Bước A: Gọi module Content-Based để nhận điểm S_CB (không tự tính lại ở Hybrid)
    cb_scores = content_based.compute_content_based_scores(
        user_ratings=user_ratings,
        booked_movie_ids=booked_movie_ids,
        excluded_movie_ids=interacted_ids,
        context=active_ctx,
        return_details=False,
    )
    assert isinstance(cb_scores, dict)

    # 4. Bước B: Gọi module Collaborative Filtering để nhận điểm dự đoán S_CF
    cf_scores: Dict[int, float] = {}
    cf_snapshot = collaborative.get_snapshot()
    if ratings_count > 0 and alpha_cf > 0:
        try:
            collaborative.ensure_cache_loaded()
            cf_snapshot = collaborative.get_snapshot()
            cf_raw_recs = collaborative.recommend_item_based(
                user_id=user_id, top_k=60, snapshot=cf_snapshot
            )
            for item in cf_raw_recs:
                cf_scores[int(item.movie_id)] = float(item.predicted_score)
        except Exception as e:
            print(f"[HYBRID-WARN] Lỗi khi tính CF cho user {user_id}: {e}")

    # Đọc user_mean qua cùng snapshot cache nhất quán của module collaborative
    user_mean = (
        collaborative.get_user_mean_rating(user_id, default=6.5, snapshot=cf_snapshot)
        if ratings_count > 0
        else 6.0
    )

    # 5. Bước C: Kết hợp trọng số lai & áp dụng Booking Affinity Boost
    scored_candidates: List[HybridMovieItem] = []

    for cand_m in active_ctx.movies_metadata:
        cand_id = int(cand_m.get("id"))
        if cand_id in interacted_ids:
            continue

        s_cb = float(cb_scores.get(cand_id, 0.5))

        if cand_id in cf_scores:
            cf_pred = float(cf_scores[cand_id])
        else:
            cf_pred = float(user_mean)

        cf_norm = normalize_cf_score(cf_pred)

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
            exp = (
                f"Gợi ý kết hợp {int(alpha_cb*100)}% gu phim & {int(alpha_cf*100)}% đánh giá cộng đồng. "
                f"Đặc biệt ưu tiên vì cùng gu phim bạn đã đặt vé."
            )
        elif alpha_cb == 1.0:
            exp = "Gợi ý dựa trên các tác phẩm có nội dung và đánh giá xuất sắc nhất."
        else:
            exp = (
                f"Cân đối {int(alpha_cb*100)}% sở thích cá nhân và "
                f"{int(alpha_cf*100)}% từ người xem có cùng thị hiếu."
            )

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
            explanation=exp,
        )
        scored_candidates.append(item)

    # 6. Sắp xếp điểm giảm dần và cắt lấy Top-K
    scored_candidates.sort(key=lambda x: x.final_score, reverse=True)
    top_recommendations = scored_candidates[: int(top_k)]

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
        recommendations=top_recommendations,
    )


# ==============================================================================
# FASTAPI ROUTER DEFINITION
# ==============================================================================

router = APIRouter(prefix="/api/v1/recommend/hybrid", tags=["Hybrid Recommendation"])


@router.get("/health", summary="Kiểm tra trạng thái Hybrid Recommendation", description="Kiểm tra trạng thái hệ thống gợi ý kết hợp thích ứng động (Dynamic Alpha Hybrid).")
def hybrid_health():
    ctx = ensure_context_loaded()
    return {
        "status": "ok",
        "algorithm": "weighted_adaptive_hybrid",
        "movies_loaded": len(ctx.movies_metadata) if ctx and ctx.movies_metadata else 0,
        "features": [
            "Content-Based FAISS",
            "Item-Based CF Adjusted Cosine",
            "Dynamic Alpha",
            "Booking Boosting",
        ],
    }


@router.post("", response_model=HybridRecommendResponse, summary="Đề xuất phim kết hợp qua POST", description="Đề xuất danh sách phim kết hợp Content-Based và Collaborative Filtering theo payload JSON.")
def get_hybrid_recommendations_post(req: HybridRecommendRequest):
    try:
        return generate_hybrid_recommendations(
            user_id=req.user_id,
            top_k=req.top_k,
            custom_alpha=req.alpha,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Lỗi phân hệ gợi ý lai: {str(e)}")


@router.get("/{user_id}", response_model=HybridRecommendResponse, summary="Đề xuất phim kết hợp qua GET", description="Đề xuất danh sách phim kết hợp thích ứng cho người dùng theo User ID.")
def get_hybrid_recommendations_get(
    user_id: int,
    top_k: int = 10,
    alpha: Optional[float] = None,
):
    try:
        return generate_hybrid_recommendations(
            user_id=user_id,
            top_k=top_k,
            custom_alpha=alpha,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Lỗi phân hệ gợi ý lai: {str(e)}")
