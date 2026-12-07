"""Thuat toan goi y Content-Based Filtering dua tren vector noi dung phim."""

import os
import pickle
from dataclasses import dataclass
from types import MappingProxyType
from typing import Any, Dict, Iterable, List, Mapping, Optional, Sequence, Set, Tuple, Union
import numpy as np

try:
    import faiss
except ImportError:  # pragma: no cover
    faiss = None


class MovieNotFoundError(KeyError):
    """Ngoai le khi khong tim thay movie_id trong chi muc vector."""


class ReadOnlyDict(dict):
    """Dictionary chi doc tuong thich pickle de tranh sua doi ngoai y muon."""

    _frozen: bool = False

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self._frozen = True

    def __setitem__(self, key: Any, value: Any) -> None:
        if getattr(self, "_frozen", False):
            raise TypeError(f"'{self.__class__.__name__}' không cho phép gán hoặc sửa đổi phần tử")
        super().__setitem__(key, value)

    def __delitem__(self, key: Any) -> None:
        if getattr(self, "_frozen", False):
            raise TypeError(f"'{self.__class__.__name__}' không cho phép xóa phần tử")
        super().__delitem__(key)

    def pop(self, *args: Any, **kwargs: Any) -> Any:
        raise TypeError(f"'{self.__class__.__name__}' không cho phép pop phần tử")

    def popitem(self) -> Tuple[Any, Any]:
        raise TypeError(f"'{self.__class__.__name__}' không cho phép popitem")

    def clear(self) -> None:
        raise TypeError(f"'{self.__class__.__name__}' không cho phép clear dữ liệu")

    def update(self, *args: Any, **kwargs: Any) -> None:
        if getattr(self, "_frozen", False):
            raise TypeError(f"'{self.__class__.__name__}' không cho phép update dữ liệu")
        super().update(*args, **kwargs)

    def setdefault(self, key: Any, default: Any = None) -> Any:
        if getattr(self, "_frozen", False):
            raise TypeError(f"'{self.__class__.__name__}' không cho phép setdefault")
        return super().setdefault(key, default)

    def __reduce__(self) -> Tuple[Any, ...]:
        return (ReadOnlyDict, (dict(self),))

    def __setstate__(self, state: Any) -> None:
        self._frozen = True


class ContentBasedItem(dict):
    """Phan tu ket qua goi y Content-Based ke thua dict de ho tro JSON va thuoc tinh."""

    @property
    def id(self) -> int:
        return int(self["id"])

    @property
    def movie_id(self) -> int:
        return int(self.get("movie_id", self["id"]))

    @property
    def idx(self) -> int:
        return int(self.get("idx", 0))

    @property
    def similarity(self) -> Optional[float]:
        return self.get("similarity_score")

    @property
    def similarity_score(self) -> Optional[float]:
        return self.get("similarity_score")

    @property
    def cb_score(self) -> float:
        return float(self.get("cb_score", self.get("final_ranking_score", 0.0)))

    @property
    def score(self) -> float:
        return float(self.get("final_ranking_score", self.get("cb_score", 0.0)))

    @property
    def final_ranking_score(self) -> float:
        return float(self.get("final_ranking_score", self.get("cb_score", 0.0)))

    @property
    def rank(self) -> int:
        return int(self.get("rank", 0))


@dataclass
class ContentBasedScoreDetail:
    """Chi tiet thanh phan diem Content-Based cua mot phim ung vien."""
    movie_id: int
    content_similarity: Optional[float]
    bayesian_rating: float
    popularity_norm: float
    final_cb_score: float
    is_cold_start: bool


class ContentBasedContext:
    """Ngu canh chua ma tran vector, metadata phim va bang anh xa ID bat bien."""

    def __init__(
        self,
        movie_vectors: np.ndarray,
        movies_metadata: Sequence[Dict[str, Any]],
        id_to_idx: Optional[Dict[int, int]] = None,
        global_max_pop: float = 100.0,
        global_max_popularity: Optional[float] = None,
        faiss_index: Optional[Any] = None,
    ) -> None:
        arr = np.asarray(movie_vectors, dtype=np.float32)
        if arr.ndim != 2:
            raise ValueError(
                f"movie_vectors phải là ma trận 2 chiều (N, D), nhận được shape={arr.shape}"
            )
        if not isinstance(movies_metadata, (list, tuple)):
            raise ValueError(
                f"movies_metadata phải là sequence (list/tuple), nhận được {type(movies_metadata)}"
            )
        if arr.shape[0] != len(movies_metadata):
            raise ValueError(
                f"Lệch kích thước giữa movie_vectors ({arr.shape[0]}) và movies_metadata ({len(movies_metadata)})"
            )

        resolved_id_to_idx: Dict[int, int] = {}
        for idx, m in enumerate(movies_metadata):
            if not isinstance(m, (dict, MappingProxyType)) or "id" not in m:
                raise ValueError(
                    f"Metadata tại vị trí {idx} thiếu trường bắt buộc 'id': {m}"
                )
            try:
                m_id = int(m["id"])
            except (ValueError, TypeError) as exc:
                raise ValueError(
                    f"Movie ID không hợp lệ tại vị trí {idx}: {m.get('id')}"
                ) from exc

            # Khong cho phep trung lap movie_id
            if m_id in resolved_id_to_idx:
                first_idx = resolved_id_to_idx[m_id]
                first_title = movies_metadata[first_idx].get("title", "")
                curr_title = m.get("title", "")
                raise ValueError(
                    f"Phát hiện movie_id={m_id} bị trùng lặp tại vị trí {idx} ('{curr_title}') "
                    f"và vị trí {first_idx} ('{first_title}'). Không chấp nhận dữ liệu trùng lặp."
                )
            resolved_id_to_idx[m_id] = idx

        if len(resolved_id_to_idx) != len(movies_metadata):
            raise ValueError(
                f"Số lượng ID duy nhất ({len(resolved_id_to_idx)}) không khớp với số metadata ({len(movies_metadata)})"
            )

        if id_to_idx is not None:
            # Kiem tra id_to_idx truyen vao co khop voi metadata khong
            for m_id, expected_idx in resolved_id_to_idx.items():
                if m_id not in id_to_idx:
                    raise ValueError(f"id_to_idx thiếu movie_id={m_id}")
                if id_to_idx[m_id] != expected_idx:
                    raise ValueError(
                        f"Lệch mapping cho movie_id={m_id}: id_to_idx chỉ định {id_to_idx[m_id]}, thực tế là {expected_idx}"
                    )
            final_id_to_idx = id_to_idx
        else:
            final_id_to_idx = resolved_id_to_idx

        # Kiem tra kich thuoc FAISS index neu co
        if faiss_index is not None and hasattr(faiss_index, "ntotal"):
            if int(faiss_index.ntotal) != arr.shape[0]:
                raise ValueError(
                    f"Lệch kích thước FAISS Index: faiss_index.ntotal ({faiss_index.ntotal}) != movie_vectors ({arr.shape[0]})"
                )

        # Dong bang du lieu de tranh bi thay doi tu ben ngoai
        arr_frozen = arr.copy()
        arr_frozen.flags.writeable = False

        frozen_metadata = tuple(
            ReadOnlyDict(dict(m)) if isinstance(m, (dict, MappingProxyType, ReadOnlyDict)) else m
            for m in movies_metadata
        )
        frozen_id_to_idx = ReadOnlyDict(dict(final_id_to_idx))

        self._movie_vectors: np.ndarray = arr_frozen
        self._movies_metadata: Tuple[Any, ...] = frozen_metadata
        self._id_to_idx: Mapping[int, int] = frozen_id_to_idx
        max_pop = global_max_popularity if global_max_popularity is not None else global_max_pop
        self._global_max_pop: float = float(max_pop) if max_pop and float(max_pop) > 0 else 100.0
        self.faiss_index: Optional[Any] = faiss_index

    @property
    def movie_vectors(self) -> np.ndarray:
        return self._movie_vectors

    @property
    def movies_metadata(self) -> Tuple[Any, ...]:
        return self._movies_metadata

    @property
    def id_to_idx(self) -> Mapping[int, int]:
        return self._id_to_idx

    @property
    def global_max_pop(self) -> float:
        return self._global_max_pop

    @property
    def embedding_dim(self) -> int:
        return int(self._movie_vectors.shape[1])

    @property
    def vector_dim(self) -> int:
        return self.embedding_dim

    @property
    def total_movies(self) -> int:
        return len(self._movies_metadata)

    @property
    def global_max_popularity(self) -> float:
        return self._global_max_pop

    @global_max_popularity.setter
    def global_max_popularity(self, value: float) -> None:
        self._global_max_pop = float(value) if value and float(value) > 0 else 100.0


ContentContext = ContentBasedContext

# Ngu canh mac dinh dung chung trong tien trinh
_default_context: Optional[ContentBasedContext] = None


def set_context(ctx: ContentBasedContext) -> ContentBasedContext:
    """Thiet lap truc tiep ContentBasedContext mac dinh."""
    global _default_context
    _default_context = ctx
    return _default_context


def set_content_based_context(
    faiss_index: Optional[Any],
    movie_vectors: np.ndarray,
    movies_metadata: List[Dict[str, Any]],
    id_to_idx: Optional[Dict[int, int]] = None,
    global_max_pop: float = 100.0,
    global_max_popularity: Optional[float] = None,
) -> ContentBasedContext:
    """Xac thuc du lieu va cap nhat nguyen tu ContentBasedContext mac dinh."""
    global _default_context

    max_pop = global_max_popularity if global_max_popularity is not None else global_max_pop
    new_ctx = ContentBasedContext(
        movie_vectors=movie_vectors,
        movies_metadata=movies_metadata,
        id_to_idx=id_to_idx,
        global_max_pop=max_pop,
        faiss_index=faiss_index,
    )

    _default_context = new_ctx
    return _default_context


def get_context() -> Optional[ContentBasedContext]:
    return _default_context


def clear_context() -> None:
    """Xoa ngu canh hien tai."""
    global _default_context
    _default_context = None


def ensure_context_loaded(
    context: Optional[ContentBasedContext] = None,
    ctx: Optional[ContentBasedContext] = None,
) -> ContentBasedContext:
    """Dam bao ngu canh embeddings da san sang, tu dong nap tu dia neu chua co."""
    global _default_context
    explicit_ctx = context if context is not None else ctx
    if explicit_ctx is not None:
        return explicit_ctx

    if _default_context is not None:
        return _default_context

    recommend_dir = os.path.dirname(os.path.abspath(__file__))
    ai_service_dir = os.path.dirname(recommend_dir)
    emb_dir = os.getenv("EMBEDDINGS_DIR")
    if not emb_dir or not os.path.exists(emb_dir):
        local_emb = os.path.join(ai_service_dir, "embeddings")
        if os.path.exists(local_emb):
            emb_dir = local_emb
        else:
            emb_dir = os.path.abspath(
                os.path.join(ai_service_dir, "..", "movie-data-prep", "embeddings")
            )

    faiss_path = (
        os.getenv("FAISS_INDEX_PATH")
        or os.getenv("FAISS_PATH")
        or os.path.join(emb_dir, "faiss_index.bin")
    )
    metadata_path = os.getenv("METADATA_PATH") or os.path.join(emb_dir, "movies_metadata.pkl")
    vectors_path = os.getenv("VECTORS_PATH") or os.path.join(emb_dir, "movie_vectors.npy")

    if not os.path.exists(metadata_path) or not os.path.exists(vectors_path):
        raise RuntimeError(
            "Không tìm thấy các file embeddings (faiss_index.bin, movies_metadata.pkl, movie_vectors.npy)"
        )

    loaded_index = None
    if faiss is not None and os.path.exists(faiss_path):
        loaded_index = faiss.read_index(faiss_path)

    loaded_vectors = np.load(vectors_path).astype(np.float32)
    with open(metadata_path, "rb") as f:
        payload = pickle.load(f)
        loaded_metadata = payload["movies"]
        loaded_max_pop = float(payload.get("global_max_popularity", 100.0))

    loaded_id_to_idx = {int(m["id"]): idx for idx, m in enumerate(loaded_metadata)}
    _default_context = ContentBasedContext(
        movie_vectors=loaded_vectors,
        movies_metadata=loaded_metadata,
        id_to_idx=loaded_id_to_idx,
        global_max_pop=loaded_max_pop,
        faiss_index=loaded_index,
    )
    return _default_context


# Tinh do tuong dong noi dung giua hai phim

def compute_cosine_similarity(vec_a: np.ndarray, vec_b: np.ndarray) -> float:
    """Tinh do tuong dong Cosine giua hai vector va xu ly vector khong."""
    a = np.asarray(vec_a, dtype=np.float32).reshape(-1)
    b = np.asarray(vec_b, dtype=np.float32).reshape(-1)

    if a.shape[0] != b.shape[0]:
        raise ValueError(
            f"Lệch số chiều vector khi tính Cosine Similarity: {a.shape[0]} != {b.shape[0]}"
        )
    if a.shape[0] == 0:
        return 0.0

    norm_a = float(np.linalg.norm(a))
    norm_b = float(np.linalg.norm(b))
    if norm_a <= 0.0 or norm_b <= 0.0:
        return 0.0

    cos_sim = float(np.dot(a, b) / (norm_a * norm_b))
    # Gioi han sai so dau phay dong trong [-1.0, 1.0]
    return max(-1.0, min(1.0, cos_sim))


def calculate_movie_similarity(
    first_movie_id: int,
    second_movie_id: int,
    context: Optional[ContentBasedContext] = None,
    ctx: Optional[ContentBasedContext] = None,
) -> float:
    """Tinh do tuong dong Cosine trong [0.0, 1.0] giua hai phim theo ID."""
    active_ctx = ensure_context_loaded(context=context, ctx=ctx)

    first_id = int(first_movie_id)
    second_id = int(second_movie_id)

    if first_id not in active_ctx.id_to_idx:
        raise MovieNotFoundError(f"Không tìm thấy phim với ID {first_id} trong Vector Index")
    if second_id not in active_ctx.id_to_idx:
        raise MovieNotFoundError(f"Không tìm thấy phim với ID {second_id} trong Vector Index")

    vec_a = active_ctx.movie_vectors[active_ctx.id_to_idx[first_id]]
    vec_b = active_ctx.movie_vectors[active_ctx.id_to_idx[second_id]]

    raw_sim = compute_cosine_similarity(vec_a, vec_b)
    return max(0.0, min(1.0, raw_sim))


def compute_auxiliary_scores(
    movie_meta: Dict[str, Any],
    global_max_pop: float = 100.0,
) -> Tuple[float, float]:
    """Tinh diem phu tro Bayesian Rating va do pho bien chuan hoa trong [0.0, 1.0]."""
    try:
        raw_bayesian = float(movie_meta.get("bayesian_rating", 0.5) if movie_meta else 0.5)
        if np.isnan(raw_bayesian) or np.isinf(raw_bayesian):
            bayesian_rate = 0.5
        else:
            bayesian_rate = max(0.0, min(1.0, raw_bayesian))
    except (TypeError, ValueError):
        bayesian_rate = 0.5

    try:
        raw_pop_val = float(movie_meta.get("popularity", 0.0) if movie_meta else 0.0)
        if np.isnan(raw_pop_val) or np.isinf(raw_pop_val) or raw_pop_val < 0.0:
            raw_pop = 0.0
        else:
            raw_pop = raw_pop_val
    except (TypeError, ValueError):
        raw_pop = 0.0

    try:
        max_pop_val = float(global_max_pop if global_max_pop is not None else 100.0)
        if np.isnan(max_pop_val) or np.isinf(max_pop_val) or max_pop_val <= 0.0:
            safe_max_pop = 100.0
        else:
            safe_max_pop = max_pop_val
    except (TypeError, ValueError):
        safe_max_pop = 100.0

    denom = float(np.log1p(safe_max_pop))
    if denom > 0.0:
        pop_score = float(np.log1p(raw_pop) / denom)
    else:
        pop_score = 0.0

    pop_score = max(0.0, min(1.0, pop_score))

    return bayesian_rate, pop_score


def recommend_similar_movies(
    movie_id: int,
    top_k: int = 10,
    excluded_movie_ids: Optional[Iterable[int]] = None,
    context: Optional[ContentBasedContext] = None,
    ctx: Optional[ContentBasedContext] = None,
    use_faiss_prefilter: bool = False,
) -> List[ContentBasedItem]:
    """Goi y top_k phim tuong tu noi dung voi movie_id, ket hop diem danh gia va do pho bien."""
    active_ctx = ensure_context_loaded(context=context, ctx=ctx)
    target_id = int(movie_id)

    if target_id not in active_ctx.id_to_idx:
        raise MovieNotFoundError(f"Không tìm thấy phim với ID {target_id} trong Vector Index")

    if top_k <= 0 or len(active_ctx.movies_metadata) <= 1:
        return []

    excluded_set: Set[int] = {target_id}
    if excluded_movie_ids is not None:
        excluded_set.update({int(x) for x in excluded_movie_ids if x is not None})

    target_idx = active_ctx.id_to_idx[target_id]
    target_vec = active_ctx.movie_vectors[target_idx]
    target_norm = float(np.linalg.norm(target_vec))

    # Tinh do tuong dong Cosine tren toan bo ma tran vector
    if target_norm <= 0.0:
        sim_scores = np.zeros(len(active_ctx.movies_metadata), dtype=np.float32)
    else:
        dots = np.dot(active_ctx.movie_vectors, target_vec)
        norms = np.linalg.norm(active_ctx.movie_vectors, axis=1)
        denom = norms * target_norm
        zero_mask = (denom <= 0.0) | (norms <= 0.0)
        denom = np.where(zero_mask, 1.0, denom)
        sim_scores = np.where(zero_mask, 0.0, dots / denom)
        sim_scores = np.clip(sim_scores, 0.0, 1.0)

    # Lay danh sach chi so phim ung vien
    candidate_indices: List[int] = []
    if (
        use_faiss_prefilter
        and active_ctx.faiss_index is not None
        and int(getattr(active_ctx.faiss_index, "ntotal", 0)) == len(active_ctx.movies_metadata)
        and target_norm > 0.0
    ):
        search_k = min(int(top_k) + 10 + len(excluded_set), int(active_ctx.faiss_index.ntotal))
        target_vec_2d = np.ascontiguousarray(target_vec.reshape(1, -1), dtype=np.float32)
        _, indices = active_ctx.faiss_index.search(target_vec_2d, search_k)
        for cand_idx in indices[0]:
            if cand_idx == -1 or cand_idx >= len(active_ctx.movies_metadata):
                continue
            cand_m = active_ctx.movies_metadata[cand_idx]
            cand_id = int(cand_m.get("id"))
            if cand_id in excluded_set:
                continue
            candidate_indices.append(int(cand_idx))
    else:
        for cand_idx, cand_m in enumerate(active_ctx.movies_metadata):
            cand_id = int(cand_m.get("id"))
            if cand_id in excluded_set:
                continue
            candidate_indices.append(int(cand_idx))

    similar_candidates: List[ContentBasedItem] = []
    for cand_idx in candidate_indices:
        cand_m = active_ctx.movies_metadata[cand_idx]
        cand_id = int(cand_m.get("id"))
        sim_score = float(sim_scores[cand_idx])

        bayesian_rate, pop_score = compute_auxiliary_scores(
            cand_m, active_ctx.global_max_pop
        )
        final_score = 0.70 * sim_score + 0.20 * bayesian_rate + 0.10 * pop_score
        final_score = max(0.0, min(1.0, final_score))
        rounded_sim = round(float(sim_score), 4)
        rounded_final = round(float(final_score), 4)
        final_score = max(0.0, min(1.0, final_score))
        rounded_sim = round(float(sim_score), 4)
        rounded_final = round(float(final_score), 4)

        m_release_date = str(cand_m.get("release_date", ""))
        item = ContentBasedItem(
            {
                "idx": int(cand_idx),
                "id": int(cand_id),
                "movie_id": int(cand_id),
                "title": str(cand_m.get("title", "")),
                "genres": str(cand_m.get("genres_text", "")),
                "genres_text": str(cand_m.get("genres_text", "")),
                "director": str(cand_m.get("director", "")),
                "top_cast": str(cand_m.get("top_cast", "")),
                "overview": str(cand_m.get("overview", "")),
                "vote_average": float(cand_m.get("vote_average", 0.0) or 0.0),
                "popularity": float(cand_m.get("popularity", 0.0) or 0.0),
                "release_date": m_release_date,
                "status": str(cand_m.get("status", "released")),
                "poster_path": str(cand_m.get("poster_path", "") or ""),
                "trailer_youtube_key": str(cand_m.get("trailer_youtube_key", "") or ""),
                "backdrop_path": str(cand_m.get("backdrop_path", "") or ""),
                "runtime": int(cand_m.get("runtime", 0) or 0),
                "similarity_score": rounded_sim,
                "cb_score": rounded_final,
                "final_ranking_score": rounded_final,
            }
        )
        similar_candidates.append(item)

    similar_candidates.sort(key=lambda x: x["final_ranking_score"], reverse=True)
    final_list = similar_candidates[: int(top_k)]
    for rank_idx, item in enumerate(final_list, start=1):
        item["rank"] = rank_idx

    return final_list


# Ho so nguoi dung va cham diem Content-Based

def build_user_profile(
    user_ratings: Optional[Dict[int, float]] = None,
    booked_movie_ids: Optional[Iterable[int]] = None,
    context: Optional[ContentBasedContext] = None,
    ctx: Optional[ContentBasedContext] = None,
    rating_threshold: float = 6.0,
    positive_rating_threshold: Optional[float] = None,
    booking_weight: float = 1.25,
) -> Optional[np.ndarray]:
    """Xay dung vector so thich nguoi dung tu lich su danh gia va dat ve, chuan hoa L2."""
    active_ctx = ensure_context_loaded(context=context, ctx=ctx)
    embedding_dim = active_ctx.embedding_dim
    if embedding_dim <= 0:
        return None

    effective_threshold = (
        positive_rating_threshold
        if positive_rating_threshold is not None
        else rating_threshold
    )

    profile_vector = np.zeros(embedding_dim, dtype=np.float32)
    has_profile = False

    if user_ratings:
        for raw_m_id, raw_score in user_ratings.items():
            if raw_score is None:
                continue
            score = float(raw_score)
            m_id = int(raw_m_id)
            if score >= effective_threshold and m_id in active_ctx.id_to_idx:
                idx = active_ctx.id_to_idx[m_id]
                vec = active_ctx.movie_vectors[idx]
                if float(np.linalg.norm(vec)) > 0.0:
                    weight = (score - 5.0) / 5.0
                    profile_vector += float(weight) * vec
                    has_profile = True

    if booked_movie_ids:
        for raw_b_id in booked_movie_ids:
            if raw_b_id is None:
                continue
            b_id = int(raw_b_id)
            if b_id in active_ctx.id_to_idx:
                idx = active_ctx.id_to_idx[b_id]
                vec = active_ctx.movie_vectors[idx]
                if float(np.linalg.norm(vec)) > 0.0:
                    profile_vector += float(booking_weight) * vec
                    has_profile = True

    if not has_profile:
        return None

    norm = float(np.linalg.norm(profile_vector))
    if norm <= 0.0:
        return None

    return (profile_vector / norm).astype(np.float32)


def compute_content_based_scores(
    user_ratings: Optional[Dict[int, float]] = None,
    booked_movie_ids: Optional[Iterable[int]] = None,
    candidate_movie_ids: Optional[Iterable[int]] = None,
    excluded_movie_ids: Optional[Set[int]] = None,
    context: Optional[ContentBasedContext] = None,
    ctx: Optional[ContentBasedContext] = None,
    user_profile: Optional[np.ndarray] = None,
    return_details: bool = False,
) -> Union[Dict[int, float], Dict[int, ContentBasedScoreDetail]]:
    """Tinh diem Content-Based cho cac phim ung vien, co fallback cho nguoi dung moi."""
    active_ctx = ensure_context_loaded(context=context, ctx=ctx)

    ratings_map = {int(k): float(v) for k, v in (user_ratings or {}).items() if v is not None}
    bookings_list = [int(b) for b in (booked_movie_ids or []) if b is not None]

    if excluded_movie_ids is not None:
        interacted_ids = {int(x) for x in excluded_movie_ids}
    else:
        interacted_ids = set(ratings_map.keys()).union(set(bookings_list))

    allowed_candidates: Optional[Set[int]] = (
        {int(c) for c in candidate_movie_ids if c is not None}
        if candidate_movie_ids is not None
        else None
    )

    if user_profile is not None:
        prof = np.asarray(user_profile, dtype=np.float32).reshape(-1)
        if prof.shape[0] != active_ctx.embedding_dim:
            raise ValueError(
                f"Số chiều user_profile ({prof.shape[0]}) không khớp với movie_vectors ({active_ctx.embedding_dim})"
            )
        prof_norm = float(np.linalg.norm(prof))
        profile_vector = (prof / prof_norm).astype(np.float32) if prof_norm > 0.0 else None
    else:
        profile_vector = build_user_profile(
            user_ratings=ratings_map,
            booked_movie_ids=bookings_list,
            context=active_ctx,
        )

    cb_scores: Dict[int, float] = {}
    cb_details: Dict[int, ContentBasedScoreDetail] = {}

    if profile_vector is not None:
        raw_dots = np.dot(active_ctx.movie_vectors, profile_vector)
        vec_norms = np.linalg.norm(active_ctx.movie_vectors, axis=1)

        for idx, cand_m in enumerate(active_ctx.movies_metadata):
            cand_id = int(cand_m.get("id"))
            if cand_id in interacted_ids:
                continue
            if allowed_candidates is not None and cand_id not in allowed_candidates:
                continue

            v_norm = float(vec_norms[idx])
            if v_norm <= 0.0:
                sim = 0.0
            elif abs(v_norm - 1.0) <= 1e-4:
                sim = max(0.0, min(1.0, float(raw_dots[idx])))
            else:
                sim = max(0.0, min(1.0, float(raw_dots[idx]) / v_norm))

            bayesian, pop = compute_auxiliary_scores(cand_m, active_ctx.global_max_pop)
            s_cb = max(0.0, min(1.0, 0.70 * sim + 0.20 * bayesian + 0.10 * pop))
            rounded_cb = round(float(s_cb), 4)
            cb_scores[cand_id] = rounded_cb

            if return_details:
                cb_details[cand_id] = ContentBasedScoreDetail(
                    movie_id=cand_id,
                    content_similarity=round(float(sim), 4),
                    bayesian_rating=round(float(bayesian), 4),
                    popularity_norm=round(float(pop), 4),
                    final_cb_score=rounded_cb,
                    is_cold_start=False,
                )
    else:
        for cand_m in active_ctx.movies_metadata:
            cand_id = int(cand_m.get("id"))
            if cand_id in interacted_ids:
                continue
            if allowed_candidates is not None and cand_id not in allowed_candidates:
                continue

            bayesian, pop = compute_auxiliary_scores(cand_m, active_ctx.global_max_pop)
            s_cb = max(0.0, min(1.0, 0.70 * bayesian + 0.30 * pop))
            rounded_cb = round(float(s_cb), 4)
            cb_scores[cand_id] = rounded_cb

            if return_details:
                cb_details[cand_id] = ContentBasedScoreDetail(
                    movie_id=cand_id,
                    content_similarity=None,
                    bayesian_rating=round(float(bayesian), 4),
                    popularity_norm=round(float(pop), 4),
                    final_cb_score=rounded_cb,
                    is_cold_start=True,
                )

    return cb_details if return_details else cb_scores


def recommend_for_user(
    user_ratings: Optional[Dict[int, float]] = None,
    booked_movie_ids: Optional[Iterable[int]] = None,
    top_k: int = 10,
    excluded_movie_ids: Optional[Set[int]] = None,
    context: Optional[ContentBasedContext] = None,
    ctx: Optional[ContentBasedContext] = None,
) -> List[ContentBasedItem]:
    """Goi y top_k phim cho nguoi dung theo Content-Based Filtering."""
    if top_k <= 0:
        return []

    active_ctx = ensure_context_loaded(context=context, ctx=ctx)
    details_map = compute_content_based_scores(
        user_ratings=user_ratings,
        booked_movie_ids=booked_movie_ids,
        excluded_movie_ids=excluded_movie_ids,
        context=active_ctx,
        return_details=True,
    )
    assert isinstance(details_map, dict)

    ranked_items: List[ContentBasedItem] = []
    for cand_id, detail in details_map.items():
        idx = active_ctx.id_to_idx[cand_id]
        cand_m = active_ctx.movies_metadata[idx]
        item = ContentBasedItem(
            {
                "idx": int(idx),
                "id": int(cand_id),
                "movie_id": int(cand_id),
                "title": str(cand_m.get("title", "")),
                "genres": str(cand_m.get("genres_text", "") or ""),
                "genres_text": str(cand_m.get("genres_text", "") or ""),
                "director": str(cand_m.get("director", "") or ""),
                "top_cast": str(cand_m.get("top_cast", "") or ""),
                "overview": str(cand_m.get("overview", "") or ""),
                "vote_average": float(cand_m.get("vote_average", 0.0) or 0.0),
                "popularity": float(cand_m.get("popularity", 0.0) or 0.0),
                "release_date": str(cand_m.get("release_date", "") or ""),
                "status": str(cand_m.get("status", "released")),
                "poster_path": str(cand_m.get("poster_path", "") or ""),
                "trailer_youtube_key": str(cand_m.get("trailer_youtube_key", "") or ""),
                "backdrop_path": str(cand_m.get("backdrop_path", "") or ""),
                "runtime": int(cand_m.get("runtime", 0) or 0),
                "similarity_score": detail.content_similarity,
                "bayesian_rating": detail.bayesian_rating,
                "popularity_norm": detail.popularity_norm,
                "cb_score": detail.final_cb_score,
                "final_ranking_score": detail.final_cb_score,
                "is_cold_start": detail.is_cold_start,
            }
        )
        ranked_items.append(item)

    ranked_items.sort(key=lambda x: x["final_ranking_score"], reverse=True)
    top_items = ranked_items[: int(top_k)]
    for rank_idx, item in enumerate(top_items, start=1):
        item["rank"] = rank_idx

    return top_items
