"""
ai-service/recommend/hybrid.py
Thuat toan Hybrid Recommendation dieu phoi Content-Based (CB) va Collaborative Filtering (CF).

Trach nhiem duy nhat cua Hybrid:
1. Trich xuat tin hieu nguoi dung (Ratings & Confirmed Bookings).
2. Goi `recommend.content_based.compute_content_based_scores(...)` de lay diem S_CB.
3. Goi `recommend.collaborative.recommend_item_based(...)` de lay diem S_CF.
4. Chuan hoa diem CF ve [0.0, 1.0]: S_CF_norm = clamp((predicted_rating - 1.0) / 9.0, 0.0, 1.0).
5. Tinh trong so thich ung dong (Dynamic Alpha alpha_u).
6. Ket hop tuyen tinh: S_Hybrid = alpha_u * S_CB + (1 - alpha_u) * S_CF_norm.
7. Ap dung Booking Affinity Boost (+20% khi trung dao dien hoac the loai ve da dat).
8. Sap xep, cat Top-K va sinh loi giai thich (Explainable AI).

KHONG tu tinh vector ho so nguoi dung, KHONG tu lap tinh Cosine Similarity cua CB,
KHONG nhan ban thuat toan CF va KHONG giu ban sao mutable cache gay stale state.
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


# CONTEXT DELEGATION (Khong luu ban sao vector roi rac de tranh stale state)

def set_hybrid_context(
    faiss_index: Optional[Any],
    movie_vectors: Any,
    movies_metadata: List[Dict[str, Any]],
    id_to_idx: Optional[Dict[int, int]] = None,
    global_max_pop: float = 100.0,
) -> ContentBasedContext:
    """
    Tiep nhan context chia se tu main.py va uy quyen truc tiep cho `content_based`.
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
    """Dam bao ngu canh Content-Based da san sang."""
    return content_based.ensure_context_loaded(context=context)


# PYDANTIC SCHEMAS (Bao toan 100% hop dong API voi Frontend & Movie Service)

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


# HELPER FUNCTIONS: USER SIGNALS & DYNAMIC ALPHA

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
    Lay danh sach danh gia cua user qua Interaction Service Internal API.
    Fallback sang snapshot cache in-memory neu Interaction Service tam thoi khong kha dung.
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
    """Entrypoint tuong thich nguoc; uy quyen qua Internal API cua Interaction Service."""
    return get_user_ratings_from_api(user_id)


def _lookup_user_email_from_identity(
    user_id: int,
    identity_url: Optional[str] = None,
    internal_secret: Optional[str] = None,
) -> str:
    """Tra cuu email cua user tu Identity Service de anh xa legacy bookings keyed by email."""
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
    Lay danh sach phim da dat ve thanh cong (CONFIRMED) qua Identity + Ticket Internal APIs.
    Ho tro anh xa legacy user_id so lan email. Fallback an toan ([], set(), set()) khi upstream loi.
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
    """Entrypoint tuong thich nguoc; uy quyen qua Identity + Ticket Internal APIs."""
    return get_user_bookings_from_api(user_id, context=context)


def compute_dynamic_alpha(
    ratings_count: int,
    explicit_alpha: Optional[float] = None,
) -> Tuple[float, str]:
    """
    Tinh trong so thich ung dong (Dynamic Adaptive Weight) alpha_u dua tren so luong danh gia cua user.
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
    """Chuan hoa diem CF tu thang [1.0, 10.0] ve [0.0, 1.0]: clamp((score - 1.0) / 9.0, 0, 1)."""
    return max(0.0, min(1.0, (float(predicted_rating) - 1.0) / 9.0))


# Core hybrid orchestration algorithm

def generate_hybrid_recommendations(
    user_id: int,
    top_k: int = 10,
    custom_alpha: Optional[float] = None,
    context: Optional[ContentBasedContext] = None,
) -> HybridRecommendResponse:
    """
    Dieu phoi goi y lai (Hybrid Recommendation) bang cach goi module `content_based` va `collaborative`.
    """
    active_ctx = ensure_context_loaded(context=context)

    # 1. Trich xuat tin hieu tuong tac cua nguoi dung
    user_ratings = get_user_ratings_from_db(user_id)
    booked_movie_ids, booked_genres, booked_directors = get_user_bookings_from_db(
        user_id, context=active_ctx
    )
    ratings_count = len(user_ratings)
    bookings_count = len(booked_movie_ids)

    # Tap cac phim da tuong tac (da vote hoac da dat ve) de loai tru khoi de xuat
    interacted_ids: Set[int] = set(user_ratings.keys()).union(set(booked_movie_ids))

    # 2. Xac dinh trong so lai thich ung alpha_u
    alpha_cb, status_label = compute_dynamic_alpha(ratings_count, custom_alpha)
    alpha_cf = round(1.0 - alpha_cb, 4)

    # 3. Buoc A: Goi module Content-Based de nhan diem S_CB (khong tu tinh lai o Hybrid)
    cb_scores = content_based.compute_content_based_scores(
        user_ratings=user_ratings,
        booked_movie_ids=booked_movie_ids,
        excluded_movie_ids=interacted_ids,
        context=active_ctx,
        return_details=False,
    )
    assert isinstance(cb_scores, dict)

    # 4. Buoc B: Goi module Collaborative Filtering de nhan diem du doan S_CF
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

    # Doc user_mean qua cung snapshot cache nhat quan cua module collaborative
    user_mean = (
        collaborative.get_user_mean_rating(user_id, default=6.5, snapshot=cf_snapshot)
        if ratings_count > 0
        else 6.0
    )

    # 5. Buoc C: Ket hop trong so lai & ap dung Booking Affinity Boost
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

        # Cong thuc lai theo trong so cot loi:
        s_hybrid = (alpha_cb * s_cb) + (alpha_cf * cf_norm)

        # Kiem tra tang cuong tu lich su dat ve (Booking Affinity Boosting)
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
            s_final = s_hybrid * 1.20  # Thuong them 20% diem so
        else:
            s_final = s_hybrid

        # Tao giai thich truc quan (Explainable AI)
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

    # 6. Sap xep diem giam dan va cat lay Top-K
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


# FASTAPI ROUTER DEFINITION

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
