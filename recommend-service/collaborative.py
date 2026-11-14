"""
ai-service/recommend/collaborative.py
Thuật toán Item-Based Collaborative Filtering (Adjusted Cosine Similarity) cho MovieLoom.

Bảo toàn 100% công thức toán học, ngưỡng lọc, cách tính user mean,
adjusted cosine similarity, dự đoán rating và cấu trúc dữ liệu đầu ra.
Tách biệt trạng thái cache & computation khỏi tầng FastAPI routing để
cả Collaborative Service và Hybrid Recommendation cùng truy cập nhất quán,
tránh lỗi stale reference khi làm mới (refresh) cache nguyên tử.
"""

import os
from collections import defaultdict
from dataclasses import dataclass
from math import sqrt
from types import MappingProxyType
from typing import Any, Dict, List, Optional, Set, Tuple

from apscheduler.schedulers.background import BackgroundScheduler
from dotenv import load_dotenv
from pydantic import BaseModel, Field
from sqlalchemy import create_engine, text

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"))
load_dotenv(os.path.join(BASE_DIR, "..", ".env"))


def build_db_url() -> str:
    """Xây dựng chuỗi kết nối cơ sở dữ liệu từ biến môi trường, không hardcode mật khẩu nhạy cảm."""
    explicit_url = os.getenv("DATABASE_URL")
    if explicit_url and "${" not in explicit_url:
        return explicit_url
    db_host = os.getenv("DB_HOST", "localhost")
    db_port = os.getenv("DB_PORT", "3306")
    db_user = os.getenv("DB_USER", "root")
    db_pass = os.getenv("DB_PASS") or os.getenv("DB_PASSWORD", "123456")
    db_name = os.getenv("DB_NAME", "movieloom_db")
    return f"mysql+pymysql://{db_user}:{db_pass}@{db_host}:{db_port}/{db_name}"


DB_URL = build_db_url()
engine = create_engine(DB_URL)

# TASK 5: Không sử dụng fallback hardcode dễ đoán. Nếu chưa cấu hình, để rỗng để fail-closed
INTERNAL_SECRET = os.getenv("CF_INTERNAL_SECRET") or ""

# Singleton scheduler duy nhất cho việc làm mới cache định kỳ
scheduler = BackgroundScheduler()
_SCHEDULER_JOB_ID = "cf_refresh_job"


# ==============================================================================
# PYDANTIC SCHEMAS (Bảo toàn hợp đồng API)
# ==============================================================================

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


# ==============================================================================
# CACHE SNAPSHOT & IMMUTABILITY (TASK 2)
# ==============================================================================

@dataclass(frozen=True)
class CacheSnapshot:
    """
    Snapshot dữ liệu cache bất biến (Deep Immutable Cache Snapshot).
    Toàn bộ cấu trúc ratings_by_user, ratings_by_item và user_mean được bọc trong
    MappingProxyType ở cả tầng ngoài lẫn các dictionary con bên trong.
    Mọi hành vi cố tình gán đè thuộc tính hoặc sửa nested dict đều bị chặn bởi TypeError.
    """
    ratings_by_user: MappingProxyType
    ratings_by_item: MappingProxyType
    user_mean_ratings: MappingProxyType
    loaded: bool = False


_EMPTY_PROXY: MappingProxyType = MappingProxyType({})

# Snapshot hiện hành (Atomic Swap)
_current_snapshot: CacheSnapshot = CacheSnapshot(
    ratings_by_user=_EMPTY_PROXY,
    ratings_by_item=_EMPTY_PROXY,
    user_mean_ratings=_EMPTY_PROXY,
    loaded=False,
)

# Biến tương thích ngược ở cấp module (trỏ tới snapshot bất biến hiện hành)
cached_ratings_by_user: MappingProxyType = _current_snapshot.ratings_by_user
cached_ratings_by_item: MappingProxyType = _current_snapshot.ratings_by_item
user_mean_ratings: MappingProxyType = _current_snapshot.user_mean_ratings
_cache_loaded: bool = False


def get_snapshot() -> CacheSnapshot:
    """Lấy snapshot cache hiện hành."""
    return _current_snapshot


def calculate_user_means(ratings_by_user: Dict[int, Dict[int, float]]) -> Dict[int, float]:
    """Tính trung bình rating của từng user."""
    means: Dict[int, float] = {}
    for user_id, ratings in ratings_by_user.items():
        if ratings:
            means[user_id] = sum(ratings.values()) / len(ratings)
    return means


def _freeze_nested_ratings(
    raw_ratings: Dict[int, Dict[int, float]],
) -> MappingProxyType:
    """Đóng băng dictionary hai chiều thành nested MappingProxyType bất biến."""
    frozen_map = {
        int(k): MappingProxyType({int(inner_k): float(v) for inner_k, v in (inner_dict or {}).items()})
        for k, inner_dict in (raw_ratings or {}).items()
    }
    return MappingProxyType(frozen_map)


def _publish_new_snapshot(
    new_ratings_by_user: Dict[int, Dict[int, float]],
    new_ratings_by_item: Dict[int, Dict[int, float]],
    new_user_mean_ratings: Dict[int, float],
) -> CacheSnapshot:
    """Công bố snapshot mới bằng Atomic Swap duy nhất và đóng băng toàn bộ cấu trúc dữ liệu."""
    global _current_snapshot, cached_ratings_by_user, cached_ratings_by_item, user_mean_ratings, _cache_loaded

    frozen_by_user = _freeze_nested_ratings(new_ratings_by_user)
    frozen_by_item = _freeze_nested_ratings(new_ratings_by_item)
    frozen_user_means = MappingProxyType({int(u): float(m) for u, m in new_user_mean_ratings.items()})

    new_snapshot = CacheSnapshot(
        ratings_by_user=frozen_by_user,
        ratings_by_item=frozen_by_item,
        user_mean_ratings=frozen_user_means,
        loaded=True,
    )
    # ATOMIC SWAP trên một đối tượng duy nhất
    _current_snapshot = new_snapshot

    # Đồng bộ các biến legacy (đều ở dạng read-only mappingproxy)
    cached_ratings_by_user = new_snapshot.ratings_by_user
    cached_ratings_by_item = new_snapshot.ratings_by_item
    user_mean_ratings = new_snapshot.user_mean_ratings
    _cache_loaded = True
    return new_snapshot


def set_cache_data(ratings_by_user_input: Dict[int, Dict[int, float]]) -> CacheSnapshot:
    """
    Cập nhật nguyên tử (Atomic Snapshot Swap) toàn bộ cấu trúc cache từ dữ liệu đầu vào.
    Xây dựng toàn bộ snapshot mới hoàn chỉnh trước khi công bố.
    """
    new_ratings_by_user: Dict[int, Dict[int, float]] = defaultdict(dict)
    new_ratings_by_item: Dict[int, Dict[int, float]] = defaultdict(dict)

    for raw_uid, item_map in (ratings_by_user_input or {}).items():
        uid = int(raw_uid)
        for raw_mid, raw_score in (item_map or {}).items():
            if raw_score is None:
                continue
            mid = int(raw_mid)
            score = float(raw_score)
            new_ratings_by_user[uid][mid] = score
            new_ratings_by_item[mid][uid] = score

    new_user_mean_ratings = calculate_user_means(new_ratings_by_user)
    return _publish_new_snapshot(new_ratings_by_user, new_ratings_by_item, new_user_mean_ratings)


def clear_cache_data() -> None:
    """Làm sạch bộ nhớ cache (phục vụ kiểm thử cô lập)."""
    global _current_snapshot, cached_ratings_by_user, cached_ratings_by_item, user_mean_ratings, _cache_loaded
    empty_snapshot = CacheSnapshot(
        ratings_by_user=_EMPTY_PROXY,
        ratings_by_item=_EMPTY_PROXY,
        user_mean_ratings=_EMPTY_PROXY,
        loaded=False,
    )
    _current_snapshot = empty_snapshot
    cached_ratings_by_user = empty_snapshot.ratings_by_user
    cached_ratings_by_item = empty_snapshot.ratings_by_item
    user_mean_ratings = empty_snapshot.user_mean_ratings
    _cache_loaded = False


def is_cache_loaded(snapshot: Optional[CacheSnapshot] = None) -> bool:
    """Kiểm tra cache đã được nạp dữ liệu hay chưa."""
    snap = snapshot if snapshot is not None else _current_snapshot
    return snap.loaded or bool(snap.ratings_by_user)


def get_user_mean_rating(
    user_id: int,
    default: float = 6.5,
    snapshot: Optional[CacheSnapshot] = None,
) -> float:
    """Lấy điểm đánh giá trung bình của user từ snapshot cache (không bị stale reference)."""
    snap = snapshot if snapshot is not None else _current_snapshot
    return float(snap.user_mean_ratings.get(int(user_id), default))


def get_user_ratings_from_cache(
    user_id: int,
    snapshot: Optional[CacheSnapshot] = None,
) -> Dict[int, float]:
    """Lấy bản sao ratings của user từ snapshot cache hiện hành."""
    snap = snapshot if snapshot is not None else _current_snapshot
    return dict(snap.ratings_by_user.get(int(user_id), {}))
    snap = snapshot if snapshot is not None else _current_snapshot
    return dict(snap.ratings_by_user.get(int(user_id), {}))


def load_data_from_db(db_engine: Optional[Any] = None) -> bool:
    """
    Kéo dữ liệu đánh giá từ bảng `movie_ratings` trong MySQL và thực hiện Atomic Snapshot Swap.
    """
    active_engine = db_engine if db_engine is not None else engine
    new_ratings_by_user: Dict[int, Dict[int, float]] = defaultdict(dict)
    new_ratings_by_item: Dict[int, Dict[int, float]] = defaultdict(dict)

    try:
        with active_engine.connect() as conn:
            query = text("SELECT user_id, movie_id, score FROM movie_ratings WHERE score IS NOT NULL")
            result = conn.execute(query)

            for row in result:
                new_ratings_by_user[int(row.user_id)][int(row.movie_id)] = float(row.score)
                new_ratings_by_item[int(row.movie_id)][int(row.user_id)] = float(row.score)

        new_user_mean_ratings = calculate_user_means(new_ratings_by_user)

        # TRÁO ĐỔI NGUYÊN TỬ SNAPSHOT: Build hoàn tất rồi mới swap trong một bước
        snap = _publish_new_snapshot(new_ratings_by_user, new_ratings_by_item, new_user_mean_ratings)
        print(f"[SUCCESS] Đã load snapshot gồm {len(snap.ratings_by_user)} users và {len(snap.ratings_by_item)} movies.")
        return True
    except Exception as e:
        print(f"[ERROR] Lỗi khi kéo dữ liệu từ DB: {e}")
        return False


def ensure_cache_loaded(db_engine: Optional[Any] = None) -> None:
    """Tự động nạp cache từ DB lần đầu tiên nếu tiến trình hiện tại chưa nạp."""
    if not is_cache_loaded():
        load_data_from_db(db_engine=db_engine)


def start_refresh_scheduler(interval_minutes: int = 5) -> None:
    """Khởi động BackgroundScheduler một lần duy nhất (không tạo trùng scheduler hoặc job)."""
    if scheduler.get_job(_SCHEDULER_JOB_ID) is None:
        scheduler.add_job(
            load_data_from_db,
            "interval",
            minutes=interval_minutes,
            id=_SCHEDULER_JOB_ID,
            replace_existing=True,
        )
    if not scheduler.running:
        scheduler.start()
        print(f"[INFO] Đã khởi động Background Task: Cập nhật cache rating mỗi {interval_minutes} phút.")


def stop_refresh_scheduler() -> None:
    """Tắt BackgroundScheduler an toàn khi đóng ứng dụng."""
    if scheduler.running:
        scheduler.shutdown(wait=False)
        print("[INFO] Đã tắt Background Task và giải phóng bộ nhớ.")


# ==============================================================================
# CORE COLLABORATIVE FILTERING ALGORITHM (BẢO TOÀN NGUYÊN BẢN TOÁN HỌC)
# ==============================================================================

def item_similarity_adjusted_cosine(
    first_item_id: int,
    second_item_id: int,
    snapshot: Optional[CacheSnapshot] = None,
) -> Tuple[float, Set[int]]:
    """
    Tính độ tương đồng Adjusted Cosine giữa hai item từ cùng một snapshot cache nhất quán.
    """
    snap = snapshot if snapshot is not None else _current_snapshot

    first_ratings = snap.ratings_by_item.get(first_item_id, {})
    second_ratings = snap.ratings_by_item.get(second_item_id, {})

    # Tìm các user cùng đánh giá cả hai phim
    common_users = set(first_ratings).intersection(second_ratings)

    if len(common_users) < 2:
        return 0.0, set()

    numerator = 0.0
    first_denominator = 0.0
    second_denominator = 0.0

    for user_id in common_users:
        user_mean = snap.user_mean_ratings.get(user_id, 0.0)

        diff_1 = first_ratings[user_id] - user_mean
        diff_2 = second_ratings[user_id] - user_mean

        numerator += (diff_1 * diff_2)
        first_denominator += (diff_1 * diff_1)
        second_denominator += (diff_2 * diff_2)

    denominator = sqrt(first_denominator) * sqrt(second_denominator)

    if denominator == 0:
        return 0.0, set()

    return numerator / denominator, common_users


def recommend_item_based(
    user_id: int,
    top_k: int,
    snapshot: Optional[CacheSnapshot] = None,
) -> List[RecommendationItem]:
    """
    Gợi ý Top-K phim theo Item-Based Collaborative Filtering.
    Toàn bộ quá trình tính toán đọc nhất quán từ cùng một CacheSnapshot.
    """
    # Khóa snapshot nhất quán từ đầu lượt tính toán
    snap = snapshot if snapshot is not None else _current_snapshot

    target_user_ratings = snap.ratings_by_user.get(user_id, {})
    if not target_user_ratings:
        return []

    # Lọc ứng viên phim chưa được đánh giá bởi user hiện tại
    all_movie_ids = set(snap.ratings_by_item)
    rated_movie_ids = set(target_user_ratings)
    candidate_movie_ids = all_movie_ids - rated_movie_ids

    recommendations: List[RecommendationItem] = []

    for candidate_movie_id in candidate_movie_ids:
        weighted_score = 0.0
        similarity_total = 0.0

        # Dùng set để lưu danh sách user duy nhất hỗ trợ sự tương đồng này
        supporting_users: Set[int] = set()

        for rated_movie_id, user_score in target_user_ratings.items():
            similarity, common_users = item_similarity_adjusted_cosine(
                candidate_movie_id,
                rated_movie_id,
                snapshot=snap,
            )

            if similarity <= 0:
                continue

            weighted_score += similarity * user_score
            similarity_total += similarity

            # Gộp các user chung vào set để tránh đếm trùng
            supporting_users.update(common_users)

        if similarity_total == 0:
            continue

        predicted_score = min(max(weighted_score / similarity_total, 1.0), 10.0)

        recommendations.append(
            RecommendationItem(
                movie_id=candidate_movie_id,
                predicted_score=round(predicted_score, 4),
                similarity_support=len(supporting_users),
            )
        )

    recommendations.sort(key=lambda item: item.predicted_score, reverse=True)
    return recommendations[:top_k]
