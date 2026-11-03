import os
import sys
import io
import pickle
import faiss
import json
import warnings
from datetime import datetime
from enum import Enum
from typing import List, Optional
import numpy as np
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field, ConfigDict
from pydantic.alias_generators import to_camel
from sentence_transformers import SentenceTransformer
from rapidfuzz import fuzz, process
from google import genai
from google.genai import types

os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"
warnings.filterwarnings("ignore", category=UserWarning, module="huggingface_hub")

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
load_dotenv()

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DEFAULT_EMB_DIR = os.getenv("EMBEDDINGS_DIR")
if not DEFAULT_EMB_DIR or not os.path.exists(DEFAULT_EMB_DIR):
    local_emb = os.path.join(BASE_DIR, "embeddings")
    if os.path.exists(local_emb):
        DEFAULT_EMB_DIR = local_emb
    else:
        DEFAULT_EMB_DIR = os.path.abspath(os.path.join(BASE_DIR, "..", "movie-data-prep", "embeddings"))

FAISS_PATH = os.getenv("FAISS_INDEX_PATH") or os.getenv("FAISS_PATH") or os.path.join(DEFAULT_EMB_DIR, "faiss_index.bin")
METADATA_PATH = os.getenv("METADATA_PATH") or os.path.join(DEFAULT_EMB_DIR, "movies_metadata.pkl")
VECTORS_PATH = os.getenv("VECTORS_PATH") or os.path.join(DEFAULT_EMB_DIR, "movie_vectors.npy")

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")

app = FastAPI(title="MovieStream Core RecSys Engine", version="8.0")

#  NẠP DỮ LIỆU & KIỂM TRA BẢO TOÀN INDEX

print("Đang nạp Model, FAISS Index, Metadata và Vector Matrix...")
embed_model = SentenceTransformer('paraphrase-multilingual-MiniLM-L12-v2')
faiss_index = faiss.read_index(FAISS_PATH)
movie_vectors = np.load(VECTORS_PATH).astype(np.float32)

with open(METADATA_PATH, "rb") as f:
    payload = pickle.load(f)
    movies_metadata = payload["movies"]
    GLOBAL_MAX_POP = payload.get("global_max_popularity", 100.0)

# Khẳng định tính toàn vẹn ban đầu
assert faiss_index.ntotal == movie_vectors.shape[0] == len(movies_metadata), \
    "LỖI NGHIÊM TRỌNG: Lệch Index giữa FAISS, movie_vectors.npy và movies_metadata.pkl!"

ai_client = genai.Client(api_key=GEMINI_API_KEY) if GEMINI_API_KEY else None
print(f"Hệ thống đã sẵn sàng với {len(movies_metadata)} phim!")


# XÂY DỰNG CÁC BẢNG TRA CỨU INDEX NHANH (O(1))

id_to_idx = {m['id']: idx for idx, m in enumerate(movies_metadata)}
title_to_idx = {m['title'].lower(): idx for idx, m in enumerate(movies_metadata)}
movie_title_list = [m['title'] for m in movies_metadata]

# Tích hợp Hybrid Recommendation Engine
from hybrid_service import router as hybrid_router, set_hybrid_context
set_hybrid_context(
    faiss_index=faiss_index,
    movie_vectors=movie_vectors,
    movies_metadata=movies_metadata,
    id_to_idx=id_to_idx,
    global_max_pop=GLOBAL_MAX_POP
)
app.include_router(hybrid_router)


def infer_release_status(release_date: str) -> str:
    if not release_date:
        return "released"
    try:
        return "upcoming" if release_date > datetime.now().strftime("%Y-%m-%d") else "released"
    except Exception:
        return "released"


def persist_artifacts() -> None:
    global GLOBAL_MAX_POP
    GLOBAL_MAX_POP = max(
        [float(m.get("popularity", 0.0) or 0.0) for m in movies_metadata] or [100.0]
    )
    faiss.write_index(faiss_index, FAISS_PATH)
    np.save(VECTORS_PATH, movie_vectors)
    payload = {
        "global_max_popularity": float(GLOBAL_MAX_POP),
        "movies": movies_metadata,
    }
    with open(METADATA_PATH, "wb") as f:
        pickle.dump(payload, f)


def build_fallback_intent(req: "RecommendRequest") -> dict:
    query = (req.user_query or "").lower()
    is_recommend = any(k in query for k in ["phim", "movie", "xem", "gợi ý", "recommend", "đề xuất"])
    if not is_recommend:
        return {
            "is_recommendation_needed": False,
            "is_similarity_search": False,
            "extracted_movie_title": None,
            "search_keywords": req.user_query,
            "chat_reply": "Mình luôn sẵn sàng. Bạn có thể mô tả thể loại hoặc tâm trạng để mình gợi ý phim phù hợp.",
            "filter": {"status": "released", "genres": [], "release_year_min": None, "release_year_max": None},
        }
    return {
        "is_recommendation_needed": True,
        "is_similarity_search": any(k in query for k in ["giống", "similar", "like"]),
        "extracted_movie_title": None,
        "search_keywords": req.user_query,
        "chat_reply": "Mình đã phân tích yêu cầu của bạn và chọn các phim phù hợp nhất.",
        "filter": {"status": "released", "genres": [], "release_year_min": None, "release_year_max": None},
    }


# SCHEMA REQUEST / RESPONSE VỚI STRUCTURED FILTER

class MovieReleaseStatus(str, Enum):
    ALL = "all"
    RELEASED = "released"      # Đã chiếu
    UPCOMING = "upcoming"      # Sắp chiếu rạp

class StructuredFilter(BaseModel):
    status: MovieReleaseStatus = Field(
        default=MovieReleaseStatus.RELEASED, 
        description="'upcoming' nếu hỏi phim sắp chiếu/chưa ra mắt, 'released' nếu tìm phim đã có để xem, 'all' nếu không phân biệt."
    )
    genres: Optional[List[str]] = Field(default_factory=list, description="Danh sách thể loại tiếng Anh (e.g. ['Animation', 'Action'])")
    release_year_min: Optional[int] = None
    release_year_max: Optional[int] = None

class IntentDecomposition(BaseModel):
    is_recommendation_needed: bool
    is_similarity_search: bool
    extracted_movie_title: Optional[str] = None
    search_keywords: str
    chat_reply: str
    filter: StructuredFilter

class UserHistoryItem(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    movie_id: Optional[int] = None
    title: Optional[str] = None
    action: str = Field(description="'like', 'watch', hoặc 'dislike'")

class RecommendRequest(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    user_query: str
    user_mood: str = "Bình thường"
    top_k: int = Field(default=5, ge=1, le=10)
    user_favorite_genres: Optional[List[str]] = Field(default_factory=list)
    user_history: Optional[List[UserHistoryItem]] = Field(default_factory=list)
    release_year_min: Optional[int] = None
    original_language: Optional[str] = None

class MovieSyncItem(BaseModel):
    id: int
    title: str
    overview: str = ""
    genres_text: str = ""
    release_date: str = ""
    popularity: float = 0.0
    vote_average: float = 0.0
    director: str = ""
    top_cast: str = ""
    poster_path: str = ""
    trailer_youtube_key: str = ""
    status: str = "upcoming"
    backdrop_path: Optional[str] = ""
    runtime: Optional[int] = 0

@app.get("/api/v1/health")
def health_check():
    return {
        "status": "ok",
        "movies_loaded": len(movies_metadata),
        "index_total": int(faiss_index.ntotal),
        "gemini_enabled": bool(GEMINI_API_KEY),
    }


#  ENDPOINT GỢI Ý PHIM TƯƠNG TỰ DỰA TRÊN VECTOR EMBEDDINGS (ITEM-TO-ITEM RETRIEVAL)

@app.get("/api/v1/recommend/similar/{movie_id}")
def get_similar_movies(movie_id: int, top_k: int = 10):
    try:
        if movie_id not in id_to_idx:
            raise HTTPException(status_code=404, detail=f"Không tìm thấy phim với ID {movie_id} trong Vector Index")

        target_idx = id_to_idx[movie_id]
        target_movie = movies_metadata[target_idx]
        target_vec = movie_vectors[target_idx:target_idx + 1]  # shape (1, 384)

        # Lấy top_k + 10 ứng viên để lọc bỏ chính nó và dự phòng
        search_k = min(top_k + 10, faiss_index.ntotal)
        distances, indices = faiss_index.search(target_vec, search_k)

        similar_candidates = []
        for rank, cand_idx in enumerate(indices[0]):
            if cand_idx == -1 or cand_idx >= len(movies_metadata):
                continue
            cand_m = movies_metadata[cand_idx]
            cand_id = cand_m.get("id")
            if cand_id == movie_id:
                continue

            # Cosine similarity (do vector đã L2-normalized)
            sim_score = max(0.0, min(float(distances[0][rank]), 1.0))

            # Kết hợp thêm bayesian rating và độ phổ biến nhẹ để tránh phim quá kém chất lượng
            bayesian_rate = float(cand_m.get('bayesian_rating', 0.5))
            pop_score = np.log1p(float(cand_m.get('popularity', 1.0))) / np.log1p(GLOBAL_MAX_POP)
            final_score = 0.70 * sim_score + 0.20 * bayesian_rate + 0.10 * pop_score

            m_release_date = str(cand_m.get("release_date", ""))
            movie_item = {
                "idx": int(cand_idx),
                "id": int(cand_id),
                "title": str(cand_m.get("title", "")),
                "genres": str(cand_m.get("genres_text", "")),
                "genres_text": str(cand_m.get("genres_text", "")),
                "director": str(cand_m.get("director", "")),
                "top_cast": str(cand_m.get("top_cast", "")),
                "overview": str(cand_m.get("overview", "")),
                "vote_average": float(cand_m.get("vote_average", 0.0)),
                "popularity": float(cand_m.get("popularity", 0.0)),
                "release_date": m_release_date,
                "status": str(cand_m.get("status", "released")),
                "poster_path": str(cand_m.get("poster_path", "") or ""),
                "trailer_youtube_key": str(cand_m.get("trailer_youtube_key", "") or ""),
                "backdrop_path": str(cand_m.get("backdrop_path", "") or ""),
                "runtime": int(cand_m.get("runtime", 0) or 0),
                "similarity_score": round(sim_score, 4),
                "final_ranking_score": round(float(final_score), 4)
            }
            similar_candidates.append(movie_item)

        similar_candidates.sort(key=lambda x: x["final_ranking_score"], reverse=True)
        final_list = similar_candidates[:top_k]

        return {
            "status": "success",
            "target_movie_id": movie_id,
            "target_title": str(target_movie.get("title", "")),
            "total_candidates": len(final_list),
            "similar_movies": final_list
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))



#  ROCCHIO USER PROFILE VECTO

def build_rocchio_profile_vector(history: List[UserHistoryItem]):
    pos_indices = []
    neg_indices = []

    for item in history:
        idx = None
        if item.movie_id and item.movie_id in id_to_idx:
            idx = id_to_idx[item.movie_id]
        elif item.title:
            t_clean = item.title.lower().strip()
            if t_clean in title_to_idx:
                idx = title_to_idx[t_clean]
            else:
                fuzzy = process.extractOne(item.title, movie_title_list, scorer=fuzz.token_sort_ratio)
                if fuzzy and fuzzy[1] >= 85:
                    idx = title_to_idx[fuzzy[0].lower()]

        if idx is not None:
            if item.action in ['like', 'watch']:
                pos_indices.append(idx)
            elif item.action == 'dislike':
                neg_indices.append(idx)

    if not pos_indices and not neg_indices:
        return None

    pos_vecs = movie_vectors[pos_indices] if pos_indices else np.empty((0, 384), dtype=np.float32)
    neg_vecs = movie_vectors[neg_indices] if neg_indices else np.empty((0, 384), dtype=np.float32)

    pos_mean = np.mean(pos_vecs, axis=0) if len(pos_vecs) > 0 else np.zeros(384, dtype=np.float32)
    neg_mean = np.mean(neg_vecs, axis=0) if len(neg_vecs) > 0 else np.zeros(384, dtype=np.float32)

    profile = pos_mean - 0.30 * neg_mean
    profile = np.ascontiguousarray(np.expand_dims(profile, axis=0), dtype=np.float32)
    faiss.normalize_L2(profile)
    return profile


# DIVERSITY RERANKER (MMR)

def apply_mmr_diversification(candidates: list, top_k: int, lambda_param: float = 0.70) -> list:
    if len(candidates) <= top_k:
        return candidates

    selected = [candidates[0]]
    remaining = candidates[1:]

    while len(selected) < top_k and remaining:
        best_score = -float('inf')
        best_item = None

        for cand in remaining:
            rel = cand['final_ranking_score']
            c_vec = movie_vectors[cand['idx']]
            max_sim = max([float(np.dot(c_vec, movie_vectors[s['idx']])) for s in selected])

            mmr_score = lambda_param * rel - (1.0 - lambda_param) * max_sim
            if mmr_score > best_score:
                best_score = mmr_score
                best_item = cand

        if best_item:
            selected.append(best_item)
            remaining.remove(best_item)

    return selected


#  ENDPOINT SYNC DỮ LIỆU ĐỊNH KỲ TỪ SPRING BOOT

@app.post("/api/v1/movies/sync")
def sync_movies_batch(movies: List[MovieSyncItem]):
    global movie_vectors, movies_metadata, id_to_idx, title_to_idx, movie_title_list
    
    new_movies_to_add = []
    new_soups = []
    updated_count = 0

    for m in movies:
        # Xử lý Duplicate Idempotent: Nếu movie_id đã tồn tại -> chỉ update metadata
        if m.id in id_to_idx:
            idx = id_to_idx[m.id]
            incoming = m.model_dump()
            if not incoming.get("status"):
                incoming["status"] = infer_release_status(incoming.get("release_date", ""))
            movies_metadata[idx].update(incoming)
            updated_count += 1
            continue

        # Nếu là phim mới -> chuẩn bị chuỗi soup để encode
        soup = f"{m.title} Genres: {m.genres_text} Director: {m.director} Cast: {m.top_cast} Overview: {m.overview}"
        new_soups.append(soup)
        
        m_dict = m.model_dump()
        if not m_dict.get("status"):
            m_dict["status"] = infer_release_status(m_dict.get("release_date", ""))
        m_dict["bayesian_rating"] = 0.5  # Phim sắp chiếu gán rating trung tính mặc định
        new_movies_to_add.append(m_dict)

    if not new_movies_to_add:
        if updated_count > 0:
            persist_artifacts()
        return {
            "status": "success",
            "message": "Không có phim mới cần nhúng vector.",
            "updated_count": updated_count,
            "total_movies": len(movies_metadata),
        }

    #  Encode vector mới
    new_embeddings = embed_model.encode(new_soups, convert_to_numpy=True)
    new_embeddings = np.ascontiguousarray(new_embeddings, dtype=np.float32)
    faiss.normalize_L2(new_embeddings)

    #  Append vào FAISS Index & Movie Vectors Matrix
    start_idx = len(movies_metadata)
    faiss_index.add(new_embeddings)
    movie_vectors = np.vstack([movie_vectors, new_embeddings])

    #  Cập nhật Metadata và O(1) Lookup
    for i, m_dict in enumerate(new_movies_to_add):
        curr_idx = start_idx + i
        m_dict["matrix_idx"] = curr_idx
        movies_metadata.append(m_dict)
        id_to_idx[m_dict["id"]] = curr_idx
        title_to_idx[m_dict["title"].lower()] = curr_idx
        movie_title_list.append(m_dict["title"])

    persist_artifacts()

    return {
        "status": "success",
        "added_count": len(new_movies_to_add),
        "updated_count": updated_count,
        "total_movies": len(movies_metadata)
    }


#  PIPELINE ĐỀ XUẤT CHÍNH (HYBRID RETRIEVAL)

@app.post("/api/v1/recommend")
def recommend_pipeline(req: RecommendRequest):
    try:
        # Bước 1: Phân tích Ý định & Dịch tên phim qua Gemini
        prompt = f"""
Bạn là Trợ lý AI của MovieStream.
User Query: "{req.user_query}"
Mood: "{req.user_mood}"

Nhiệm vụ:
1. is_recommendation_needed: True nếu user muốn tìm phim/gợi ý phim; False nếu chỉ chào hỏi hoặc hỏi đáp thông thường.
2. is_similarity_search: True nếu user hỏi "phim giống như...", False nếu họ hỏi đích danh để xem phim đó.
3. extracted_movie_title: Nếu câu hỏi có nhắc đến một bộ phim cụ thể (bằng tiếng Việt hoặc tiếng Anh, ví dụ: "Ký sinh trùng", "Kẻ cắp giấc mơ", "Vua sư tử", "Vùng đất linh hồn"), hãy dịch và chuyển thành TÊN TIẾNG ANH CHÍNH THỨC của bộ phim đó (vd: "Parasite", "Inception", "The Lion King", "Spirited Away"). Nếu không nhắc đến phim cụ thể, trả về null.
4. search_keywords: 3-5 từ khóa tiếng Anh quan trọng nhất về thể loại/nội dung để tìm kiếm vector.
5. chat_reply: Phản hồi tự nhiên bằng tiếng Việt (2-3 câu).
"""
        if ai_client is not None:
            gemini_res = ai_client.models.generate_content(
                model='gemini-2.5-flash',
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=IntentDecomposition,
                    temperature=0.1
                )
            )
            intent = json.loads(gemini_res.text)
        else:
            intent = build_fallback_intent(req)

        if not intent.get("is_recommendation_needed", False):
            return {
                "status": "success",
                "ai_explanation": intent.get("chat_reply", "Tôi có thể giúp gì cho bạn?"),
                "recommended_movies": []
            }

        # Bước 2: Khớp tên tiếng Anh đã được Gemini chuẩn hóa với Dataset
        extracted_en = intent.get("extracted_movie_title")
        matched_title = None

        if extracted_en:
            en_clean = extracted_en.lower().strip()
            # Tra cứu nhanh O(1)
            if en_clean in title_to_idx:
                matched_title = movies_metadata[title_to_idx[en_clean]]['title']
            else:
                # Fuzzy Match chuẩn xác vì cả 2 đều là tiếng Anh
                fuzzy = process.extractOne(extracted_en, movie_title_list, scorer=fuzz.token_sort_ratio)
                if fuzzy and fuzzy[1] >= 80:
                    matched_title = fuzzy[0]

        target_title = matched_title or extracted_en
        is_sim = intent.get("is_similarity_search", False)

        # Bước 3: Vector Fusion (70% Query + 30% Rocchio Profile)
        search_kw = intent.get("search_keywords") or req.user_query
        query_vec = embed_model.encode([search_kw], convert_to_numpy=True)
        query_vec = np.ascontiguousarray(query_vec, dtype=np.float32)
        faiss.normalize_L2(query_vec)

        profile_vec = build_rocchio_profile_vector(req.user_history)
        if profile_vec is not None:
            fused_vec = 0.70 * query_vec + 0.30 * profile_vec
            fused_vec = np.ascontiguousarray(fused_vec, dtype=np.float32)
            faiss.normalize_L2(fused_vec)
        else:
            fused_vec = query_vec

        # Bước 4: FAISS Candidate Retrieval (Pool rộng k=100)
        search_k = min(100, faiss_index.ntotal)
        distances, indices = faiss_index.search(fused_vec, search_k)

        # Danh sách loại trừ
        excluded_ids = set()
        user_hist = req.user_history or []
        for h in req.user_history:
            if h.movie_id:
                excluded_ids.add(h.movie_id)
            elif h.title and h.title.lower() in title_to_idx:
                excluded_ids.add(movies_metadata[title_to_idx[h.title.lower()]]['id'])

        if is_sim and target_title and target_title.lower() in title_to_idx:
            excluded_ids.add(movies_metadata[title_to_idx[target_title.lower()]]['id'])

        # Bước 5: Structured Filter & Adaptive Reranking
        filter_spec = intent.get("filter", {})
        target_status = filter_spec.get("status", "released")
        raw_genres = filter_spec.get("genres") if filter_spec else []
        target_genres = [g.lower() for g in raw_genres] if raw_genres else []
        today_str = datetime.now().strftime("%Y-%m-%d")

        candidate_pool = []
        direct_match_item = None

        for rank, idx in enumerate(indices[0]):
            if idx == -1 or idx >= len(movies_metadata):
                continue

            m = movies_metadata[idx]
            m_id = m['id']
            m_status = m.get('status', 'released')
            m_release_date = str(m.get('release_date', ''))

            # Bỏ qua phim đã xem / dislike (trừ khi user tìm đích danh)
            is_direct_target = (target_title and m['title'].lower() == target_title.lower() and not is_sim)
            if m_id in excluded_ids and not is_direct_target:
                continue

            # --- STRUCTURED FILTERING ---
            if target_status == "upcoming":
                if m_status != "upcoming" and (not m_release_date or m_release_date <= today_str):
                    continue
            elif target_status == "released":
                if m_status == "upcoming" or (m_release_date and m_release_date > today_str):
                    continue

            # Lọc theo năm và ngôn ngữ (nếu có từ request hoặc Gemini filter)
            min_year = req.release_year_min or filter_spec.get("release_year_min")
            if min_year and m.get('release_year', 0) < min_year:
                continue
            if req.original_language and m.get('original_language') != req.original_language:
                continue

            # Lọc theo thể loại nếu Gemini chỉ định
            if target_genres:
                m_genres_str = m.get('genres_text', '').lower()
                if not any(g in m_genres_str for g in target_genres):
                    continue

            # --- ADAPTIVE RERANKING FORMULA ---
            sim_score = max(0.0, min(float(distances[0][rank]), 1.0))
            bayesian_rate = float(m.get('bayesian_rating', 0.5))
            pop_score = np.log1p(float(m.get('popularity', 1.0))) / np.log1p(GLOBAL_MAX_POP)

            if target_status == "upcoming":
                # Phim sắp chiếu: Trọng số ưu tiên độ tương đồng (0.70) + Độ hot dự kiến (0.30)
                final_score = 0.70 * sim_score + 0.30 * pop_score
            else:
                # Phim đã chiếu: Đầy đủ Semantic + Bayesian Rating + Popularity + Sở thích (Xử lý an toàn tránh NoneType)
                fav_genres = req.user_favorite_genres or []
                m_genres_str = str(m.get('genres_text', '') or '').lower()
                has_fav_genre = any(g.lower() in m_genres_str for g in fav_genres if g)

                final_score = (
                    0.50 * sim_score +
                    0.25 * bayesian_rate +
                    0.15 * pop_score +
                    0.10 * (1.0 if has_fav_genre else 0.0)
                )

            movie_item = {
                "idx": int(idx),
                "id": int(m_id),
                "title": str(m.get("title", "")),
                "genres": str(m.get("genres_text", "")),
                "director": str(m.get("director", "")),
                "top_cast": str(m.get("top_cast", "")),
                "overview": str(m.get("overview", "")),
                "vote_average": float(m.get("vote_average", 0.0)),
                "popularity": float(m.get("popularity", 0.0)),
                "release_date": str(m_release_date),
                "status": str(m_status),
                "poster_path": str(m.get("poster_path", "") or ""),
                "trailer_youtube_key": str(m.get("trailer_youtube_key", "") or ""),
                "backdrop_path": str(m.get("backdrop_path", "") or ""),
                "runtime": int(m.get("runtime", 0) or 0),
                "final_ranking_score": round(float(final_score), 4)
            }

            if is_direct_target:
                movie_item["final_ranking_score"] = 1.0
                direct_match_item = movie_item
            else:
                candidate_pool.append(movie_item)

        candidate_pool.sort(key=lambda x: x["final_ranking_score"], reverse=True)

        # Bước 6: MMR Diversity & Top-K Slicing
        diverse_list = apply_mmr_diversification(candidate_pool, req.top_k)

        if direct_match_item:
            final_movies = [direct_match_item] + [m for m in diverse_list if m['id'] != direct_match_item['id']][:req.top_k - 1]
        else:
            final_movies = diverse_list[:req.top_k]

        return {
            "status": "success",
            "ai_explanation": intent.get("chat_reply", "Dưới đây là các tác phẩm phù hợp nhất:"),
            "recommended_movies": final_movies
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))