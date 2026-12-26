"""Phụ lục C.2 và C.4 – phân bố cosin và đối chiếu hai cách xếp hạng."""

import argparse

import numpy as np

from _common import K, cb, check_list, cosine_top, load_context, sample_ids, title, unit_vectors


def nearest_neighbors(vectors):
    # Chỉ giữ tối đa 256 hàng của ma trận tương đồng trong mỗi lượt.
    n = len(vectors)
    if n < 2:
        raise ValueError("Cần ít nhất hai phim.")
    best = np.empty(n, dtype=np.intp)
    values = np.empty(n, dtype=vectors.dtype)
    for start in range(0, n, 256):
        block = vectors[start:start + 256] @ vectors.T
        rows = np.arange(len(block))
        block[rows, start + rows] = -np.inf
        nearest = block.argmax(axis=1)
        best[start:start + len(block)] = nearest
        values[start:start + len(block)] = block[rows, nearest]
    return best, values


def distribution(vectors):
    best, values = nearest_neighbors(vectors)
    counts = np.bincount(best, minlength=len(best))
    mutual = np.count_nonzero(best[best] == np.arange(len(best))) // 2
    unique = np.count_nonzero(counts)
    print("C.2 | Min | Q1 | Trung vị | Q3 | Max")
    print(" | ".join(f"{x:.4f}" for x in np.quantile(values, [0, .25, .5, .75, 1])))
    print(f"Đứng đầu ít nhất một lần: {unique} ({unique / len(best):.2%})")
    print(f"Đúng một lần: {np.sum(counts == 1)} | Từ 10 lần: {np.sum(counts >= 10)}")
    print(f"Cặp gần nhất hai chiều: {mutual}")


def compare(ctx, vectors, sources):
    print("C.4 | Vị trí | Phim nguồn | Phim chung | Cùng hạng 1 | Hạng 1 khi kết hợp điểm")
    shared = []
    same_top = 0
    for movie_id in sources:
        row = ctx.id_to_idx[movie_id]
        cosine = [int(ctx.movies_metadata[i]["id"]) for i, _ in cosine_top(vectors, row, K)]
        ranked = cb.recommend_similar_movies(
            movie_id, top_k=K, context=ctx, use_faiss_prefilter=False
        )
        combined = [item["id"] for item in ranked]
        check_list(movie_id, combined)
        check_list(movie_id, cosine)
        shared.append(len(set(combined).intersection(cosine)))
        same = combined[0] == cosine[0]
        same_top += int(same)
        print(row, title(ctx, movie_id), shared[-1], "Có" if same else "Không",
              title(ctx, combined[0]), sep=" | ")
    total = K * len(sources)
    print(f"Phim chung: {sum(shared)}/{total} ({sum(shared) / total:.2%}), "
          f"từ {min(shared)} đến {max(shared)} phim mỗi cặp.")
    print(f"Cùng hạng 1: {same_top}/{len(sources)}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--evenly-spaced", action="store_true", help="Chọn 32 hàng cách đều trong chỉ mục hiện tại.")
    args = parser.parse_args()
    ctx = load_context()
    vectors = unit_vectors(ctx)
    distribution(vectors)
    compare(ctx, vectors, sample_ids(ctx, args.evenly_spaced))
