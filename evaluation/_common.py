"""Dữ liệu dùng chung cho các phép đo ngoại tuyến của MovieLoom."""

import os
from pathlib import Path
import sys

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "recommend-service"))
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

# Không để một đường dẫn gõ sai khiến dịch vụ tự chuyển sang bộ dữ liệu khác.
EMBEDDINGS = Path(os.getenv("EMBEDDINGS_DIR") or ROOT / "movie-data-prep/embeddings").resolve()
if not EMBEDDINGS.is_dir():
    raise FileNotFoundError(EMBEDDINGS)
os.environ["EMBEDDINGS_DIR"] = str(EMBEDDINGS)

import content_based as cb

K = 12
# Mã phim tại 32 vị trí linspace(0, 4849, 32, dtype=int) của Phụ lục C.
# Cố định phim nguồn để so sánh cùng mẫu ngay cả khi danh mục được sắp xếp lại.
REPORT_IDS = (
    19995, 616, 22972, 1656, 1844, 8285, 2251, 12412,
    10802, 10066, 4476, 23483, 11165, 11453, 9582, 11904,
    185567, 264999, 3049, 14877, 283671, 153397, 10925, 14745,
    13408, 29463, 69640, 13820, 123678, 45649, 21334, 1370191,
)


def load_context():
    ctx = cb.ensure_context_loaded()
    print(f"Chỉ mục: {EMBEDDINGS} | {ctx.total_movies} phim")
    return ctx


def title(ctx, movie_id):
    return ctx.movies_metadata[ctx.id_to_idx[movie_id]]["title"]


def sample_ids(ctx, evenly_spaced=False):
    if evenly_spaced:
        if ctx.total_movies < len(REPORT_IDS):
            raise ValueError("Cần ít nhất 32 phim để chọn mẫu.")
        rows = np.linspace(0, ctx.total_movies - 1, len(REPORT_IDS), dtype=int)
        return [int(ctx.movies_metadata[i]["id"]) for i in rows]
    missing = set(REPORT_IDS).difference(ctx.id_to_idx)
    if missing:
        raise ValueError(f"Thiếu mã phim mẫu {sorted(missing)}. Có thể dùng --evenly-spaced.")
    return REPORT_IDS


def unit_vectors(ctx):
    vectors = ctx.movie_vectors
    norms = np.linalg.norm(vectors, axis=1, keepdims=True)
    if not np.isfinite(norms).all() or (norms == 0).any():
        raise ValueError("Có véc-tơ không hữu hạn hoặc có độ dài bằng 0.")
    return vectors / norms


def cosine_top(vectors, row, k):
    if not 0 < k < len(vectors):
        raise ValueError("K phải dương và nhỏ hơn số phim.")
    scores = vectors @ vectors[row]
    scores[row] = -np.inf
    indices = np.argsort(-scores, kind="stable")[:k]
    return [(int(i), float(scores[i])) for i in indices]


def check_list(source_id, ids):
    if len(ids) != K or len(set(ids)) != K or source_id in ids:
        raise ValueError(f"Danh sách của phim {source_id} không hợp lệ: {ids}")
