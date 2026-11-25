"""
recommend-service/main.py
Microservice Độc lập cho Hệ thống Gợi ý Phim MovieLoom (Port 8001).

Trách nhiệm:
1. Content-Based Filtering (Item-to-Item Cosine Similarity & User Profile Scoring).
2. Item-Based Collaborative Filtering (Adjusted Cosine Similarity & Atomic Cache Snapshot).
3. Adaptive Weighted Hybrid Recommendation (Dynamic Alpha & Booking Affinity Boosting).
4. Đồng bộ / nạp lại dữ liệu embeddings & metadata sau khi Movie Sync hoàn tất.

KHÔNG chứa Gemini Chatbot hay Semantic Search (thuộc về ai-service).
KHÔNG nạp lại SentenceTransformer để tối ưu tài nguyên và RAM.
"""

import io
import os
import pickle
import sys
from contextlib import asynccontextmanager
from typing import Any, Dict, List, Optional

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

import numpy as np
from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

try:
    import faiss
except ImportError:  # pragma: no cover
    faiss = None

# Nạp cấu hình môi trường
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"))
load_dotenv(os.path.join(BASE_DIR, "..", ".env"))

try:
    from . import collaborative, content_based, hybrid
except (ImportError, ValueError):
    import collaborative  # type: ignore
    import content_based  # type: ignore
    import hybrid  # type: ignore

INTERNAL_SECRET = os.getenv("CF_INTERNAL_SECRET") or ""

# Đường dẫn nạp Artifacts (Vectors, Metadata, FAISS)
def resolve_embeddings_dir() -> str:
    env_dir = os.getenv("EMBEDDINGS_DIR")
    if env_dir and os.path.isdir(env_dir):
        return env_dir
    candidates = [
        os.path.join(BASE_DIR, "embeddings"),
        os.path.join(BASE_DIR, "..", "movie-data-prep", "embeddings"),
        os.path.join(BASE_DIR, "..", "ai-service", "embeddings"),
        "/app/embeddings",
    ]
    for c in candidates:
        if os.path.isdir(c):
            return os.path.abspath(c)
    return os.path.join(BASE_DIR, "embeddings")


EMBEDDINGS_DIR = resolve_embeddings_dir()
VECTORS_PATH = os.path.join(EMBEDDINGS_DIR, "movie_vectors.npy")
METADATA_PATH = os.path.join(EMBEDDINGS_DIR, "movies_metadata.pkl")
FAISS_PATH = os.path.join(EMBEDDINGS_DIR, "faiss_index.bin")

_last_loaded_mtime: float = 0.0


def normalize_release_date(val: Any) -> str:
    if val is None:
        return ""
    if isinstance(val, float) and np.isnan(val):
        return ""
    s = str(val).strip()
    if not s or s.lower() in ("nan", "nat", "none", "null"):
        return ""
    return s


def load_artifacts(allow_missing: bool = True) -> bool:
    """
    Nạp dữ liệu ma trận vector và metadata từ artifacts được chuẩn bị sẵn.
    Hoàn toàn read-only, không sửa đổi file trên đĩa.
    """
    global _last_loaded_mtime
    if not (os.path.exists(VECTORS_PATH) and os.path.exists(METADATA_PATH)):
        if allow_missing:
            print(f"[RECOMMEND-SERVICE] Chưa tìm thấy artifacts tại {EMBEDDINGS_DIR}. Chờ khởi tạo...")
            return False
        raise FileNotFoundError(f"Không tìm thấy vectors hoặc metadata tại {EMBEDDINGS_DIR}")

    try:
        movie_vectors = np.load(VECTORS_PATH).astype(np.float32)
        with open(METADATA_PATH, "rb") as f:
            payload = pickle.load(f)
            movies_metadata = [
                {**dict(m), "release_date": normalize_release_date(m.get("release_date"))}
                for m in payload["movies"]
            ]
            global_max_pop = payload.get("global_max_popularity", 100.0)

        faiss_index = None
        if faiss is not None and os.path.exists(FAISS_PATH):
            try:
                faiss_index = faiss.read_index(FAISS_PATH)
            except Exception as e:
                print(f"[WARN] Không thể nạp FAISS index ({e}), sử dụng Exact Vectorized Scan.")

        id_to_idx = {int(m["id"]): idx for idx, m in enumerate(movies_metadata)}

        # Cập nhật context đồng bộ cho cả Content-Based và Hybrid
        hybrid.set_hybrid_context(
            faiss_index=faiss_index,
            movie_vectors=movie_vectors,
            movies_metadata=movies_metadata,
            id_to_idx=id_to_idx,
            global_max_pop=float(global_max_pop),
        )

        _last_loaded_mtime = os.path.getmtime(METADATA_PATH)
        print(f"[RECOMMEND-SERVICE] Nạp thành công {len(movies_metadata)} phim, vector shape {movie_vectors.shape}.")
        return True
    except Exception as exc:
        print(f"[ERROR] Lỗi khi nạp artifacts: {exc}")
        if not allow_missing:
            raise
        return False


# ==============================================================================
# LIFECYCLE MANAGEMENT
# ==============================================================================

@asynccontextmanager
async def lifespan(app: FastAPI):
    # 1. Khởi động nạp artifacts
    load_artifacts(allow_missing=True)

    # 2. Khởi tạo và nạp CF rating cache qua Interaction Service Internal API
    try:
        collaborative.load_data_from_db()
    except Exception as exc:
        print(f"[WARN] Khởi tạo CF cache thất bại: {exc}")

    # 3. Khởi động Background Scheduler làm mới CF cache định kỳ 5 phút
    collaborative.start_refresh_scheduler(interval_minutes=5)
    print("[INFO] Recommendation Service đã khởi động Background Task cập nhật cache.")

    yield

    # Shutdown
    collaborative.stop_refresh_scheduler()
    print("[INFO] Recommendation Service đã tắt Background Task và giải phóng tài nguyên.")


def is_swagger_enabled() -> bool:
    val = os.getenv("SWAGGER_ENABLED", "false").strip().lower()
    return val in ("true", "1", "yes")

SWAGGER_ENABLED = is_swagger_enabled()

app = FastAPI(
    title="MovieLoom Recommendation Service",
    description="Dịch vụ đề xuất phim",
    version="2.0",
    docs_url="/docs" if SWAGGER_ENABLED else None,
    redoc_url=None,
    openapi_url="/openapi.json" if SWAGGER_ENABLED else None,
    servers=[
        {"url": "/", "description": "API Gateway Origin (Default)"},
    ],
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ==============================================================================
# 1. HEALTH CHECKS
# ==============================================================================

@app.get("/api/v1/recommend/health", tags=["Health"], summary="Kiểm tra trạng thái Recommendation Service", description="Kiểm tra sức khỏe dịch vụ đề xuất phim và trạng thái nạp dữ liệu vector.")
@app.get("/health", tags=["Health"], summary="Kiểm tra trạng thái Recommendation Service (rút gọn)", description="Kiểm tra sức khỏe dịch vụ đề xuất phim.")
def recommend_health():
    ctx = content_based.get_context()
    return {
        "status": "ok",
        "service": "recommend-service",
        "version": "2.0",
        "algorithms": [
            "content-based-cosine",
            "item-based-cf-adjusted-cosine",
            "weighted-adaptive-hybrid",
        ],
        "artifacts_loaded": ctx is not None and ctx.total_movies > 0,
        "total_movies": ctx.total_movies if ctx else 0,
        "vector_dim": ctx.vector_dim if ctx else 0,
        "cf_cache_loaded": collaborative.is_cache_loaded(),
    }


@app.get("/api/v1/cf/health", tags=["Collaborative Filtering"], summary="Kiểm tra trạng thái Collaborative Filtering", description="Kiểm tra trạng thái hoạt động và bộ nhớ đệm ma trận tương đồng Item-Based CF.")
def cf_health():
    return {
        "status": "ok",
        "algorithm": "item-based-collaborative-filtering",
        "cache_loaded": collaborative.is_cache_loaded(),
    }


# ==============================================================================
# 2. CONTENT-BASED RECOMMENDATION
# ==============================================================================

@app.get("/api/v1/recommend/similar/{movie_id}", tags=["Content-Based"], summary="Gợi ý phim tương tự nội dung", description="Gợi ý các bộ phim có nội dung tương tự nhất dựa trên Exact Vector Cosine Similarity và điểm chất lượng tổng hợp.")
def get_similar_movies(movie_id: int, top_k: int = Query(default=10, ge=1, le=100)):
    """
    Gợi ý các bộ phim có nội dung tương tự nhất dựa trên Exact Vector Cosine Similarity
    và điểm chất lượng tổng hợp S_CB = 0.70 * sim + 0.20 * bayesian + 0.10 * pop_norm.
    """
    ctx = content_based.get_context()
    if ctx is None or ctx.total_movies == 0:
        raise HTTPException(status_code=503, detail="Dữ liệu phim và vector chưa sẵn sàng trên Recommendation Service")

    if movie_id not in ctx.id_to_idx:
        raise HTTPException(
            status_code=404,
            detail=f"Không tìm thấy phim với ID {movie_id} trong Vector Index",
        )

    try:
        cb_items = content_based.recommend_similar_movies(movie_id=movie_id, top_k=top_k)
    except content_based.MovieNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    target_idx = ctx.id_to_idx[movie_id]
    target_movie = ctx.movies_metadata[target_idx]

    similar_movies_list = [
        {
            "idx": int(item["idx"]),
            "id": int(item["id"]),
            "title": str(item["title"]),
            "genres": str(item.get("genres", item.get("genres_text", ""))),
            "genres_text": str(item.get("genres_text", item.get("genres", ""))),
            "director": str(item.get("director", "")),
            "top_cast": str(item.get("top_cast", "")),
            "overview": str(item.get("overview", "")),
            "vote_average": float(item.get("vote_average", 0.0)),
            "popularity": float(item.get("popularity", 0.0)),
            "release_date": normalize_release_date(item.get("release_date", "")),
            "status": str(item.get("status", "released")),
            "poster_path": str(item.get("poster_path", "") or ""),
            "trailer_youtube_key": str(item.get("trailer_youtube_key", "") or ""),
            "backdrop_path": str(item.get("backdrop_path", "") or ""),
            "runtime": int(item.get("runtime", 0) or 0),
            "similarity_score": float(item["similarity_score"]),
            "final_ranking_score": float(item["final_ranking_score"]),
        }
        for item in cb_items
    ]

    target_title_str = str(target_movie.get("title", ""))
    total_count = len(similar_movies_list)

    return {
        "status": "success",
        "target_movie_id": movie_id,
        "target_title": target_title_str,
        "target_movie_title": target_title_str,
        "total_candidates": total_count,
        "total_results": total_count,
        "similar_movies": similar_movies_list,
    }


# ==============================================================================
# 3. COLLABORATIVE FILTERING ENDPOINTS
# ==============================================================================

@app.post(
    "/api/v1/cf/recommend",
    response_model=collaborative.CollaborativeResponse,
    tags=["Collaborative Filtering"],
    summary="Gợi ý phim theo lọc cộng tác",
    description="Đề xuất danh sách phim dựa trên thuật toán Item-Based Collaborative Filtering từ lịch sử đánh giá của người dùng.",
)
def collaborative_recommend(request: collaborative.CollaborativeRequest):
    recommendations = collaborative.recommend_item_based(
        user_id=request.user_id,
        top_k=request.top_k,
    )
    return collaborative.CollaborativeResponse(
        algorithm="item-based-collaborative-filtering",
        user_id=request.user_id,
        recommendations=recommendations,
    )


@app.post("/api/v1/cf/refresh", tags=["Collaborative Filtering"], include_in_schema=False)
def refresh_cache(x_internal_secret: Optional[str] = Header(None)):
    """API làm mới cache đánh giá thủ công, bắt buộc Header bảo mật (fail-closed)."""
    configured_secret = collaborative.INTERNAL_SECRET
    if not configured_secret:
        raise HTTPException(
            status_code=403,
            detail="Forbidden: Hệ thống chưa cấu hình khóa bảo mật nội bộ (fail-closed)",
        )

    if not x_internal_secret or x_internal_secret != configured_secret:
        raise HTTPException(
            status_code=403,
            detail="Forbidden: Khóa bảo mật nội bộ không hợp lệ hoặc bị thiếu",
        )

    ok = collaborative.load_data_from_db()
    if not ok:
        raise HTTPException(status_code=500, detail="Không thể làm mới cache từ Interaction Service")
    return {
        "status": "success",
        "message": "Đã làm mới cache nguyên tử thành công",
    }


# ==============================================================================
# 4. HYBRID RECOMMENDATION ROUTER
# ==============================================================================

app.include_router(hybrid.router)


# ==============================================================================
# 5. ARTIFACTS SYNC & RELOAD ENDPOINT (INTERNAL)
# ==============================================================================

@app.post("/api/v1/recommend/sync/reload", tags=["Sync"], include_in_schema=False)
@app.post("/api/v1/recommend/reload", tags=["Sync"], include_in_schema=False)
def reload_artifacts_endpoint(x_internal_secret: Optional[str] = Header(None)):
    """
    Endpoint bảo vệ nội bộ nhận tín hiệu từ ai-service sau khi Movie Sync hoàn tất
    để nạp lại movie_vectors.npy và movies_metadata.pkl mà không cần restart container.
    """
    configured_secret = collaborative.INTERNAL_SECRET
    if not configured_secret:
        raise HTTPException(
            status_code=403,
            detail="Forbidden: Hệ thống chưa cấu hình khóa bảo mật nội bộ (fail-closed)",
        )

    if not x_internal_secret or x_internal_secret != configured_secret:
        raise HTTPException(
            status_code=403,
            detail="Forbidden: Khóa bảo mật nội bộ không hợp lệ hoặc bị thiếu",
        )

    ok = load_artifacts(allow_missing=False)
    if not ok:
        raise HTTPException(status_code=500, detail="Không thể nạp lại artifacts từ đĩa")

    ctx = content_based.get_context()
    return {
        "status": "success",
        "message": "Đã nạp lại ma trận vector và metadata thành công",
        "total_movies": ctx.total_movies if ctx else 0,
        "vector_dim": ctx.vector_dim if ctx else 0,
    }
