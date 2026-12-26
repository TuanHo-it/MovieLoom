"""Phụ lục C.3 – thời gian tìm 12 phim tương tự sau khi nạp dữ liệu."""

import argparse
import platform
from time import perf_counter_ns

import numpy as np

from _common import K, cb, check_list, load_context, sample_ids


def measure(ctx, sources):
    def recommend(mid):
        return cb.recommend_similar_movies(mid, top_k=K, context=ctx, use_faiss_prefilter=False)

    recommend(sources[0])  # Khởi động một lần, không tính vào thống kê.
    times = []
    for mid in sources:
        start = perf_counter_ns()
        result = recommend(mid)
        times.append((perf_counter_ns() - start) / 1_000_000)
        check_list(mid, [item["id"] for item in result])
    median, p95 = np.percentile(times, [50, 95])
    print(f"C.3 | Python {platform.python_version()} | {platform.system()} | NumPy {np.__version__}")
    print(f"{len(times)} phim nguồn | K={K} | Trung vị: {median:.2f} ms | P95: {p95:.2f} ms")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--evenly-spaced", action="store_true", help="Chọn lại mẫu theo số phim hiện tại.")
    args = parser.parse_args()
    ctx = load_context()
    measure(ctx, sample_ids(ctx, args.evenly_spaced))
