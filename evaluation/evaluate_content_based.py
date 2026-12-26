"""Bảng 6.4 và 6.5 – phim tương tự và ảnh hưởng của lịch sử cá nhân."""

from _common import K, cb, check_list, cosine_top, load_context, title, unit_vectors


def evaluate(ctx):
    vectors = unit_vectors(ctx)
    print("Bảng 6.4 | Phim nguồn | Ba phim gần nhất theo cosin")
    for movie_id in (19995, 862, 129, 27205, 155):
        nearest = cosine_top(vectors, ctx.id_to_idx[movie_id], 3)
        print(title(ctx, movie_id), *(f"{ctx.movies_metadata[i]['title']} ({s:.4f})"
                                     for i, s in nearest), sep=" | ")

    print("Bảng 6.5 | Lịch sử | Số phim còn lại | Hạng 1 | Hạng 2")
    for label, ratings, booked in [
        ("Chưa có tương tác", {}, []),
        ("Toy Story 5 điểm", {862: 5}, []),
        ("Toy Story 9 điểm", {862: 9}, []),
        ("Vé Toy Story", {}, [862]),
        ("Toy Story 9 điểm và vé The Dark Knight", {862: 9}, [155]),
    ]:
        excluded = set(ratings).union(booked)
        scores = cb.compute_content_based_scores(
            user_ratings=ratings, booked_movie_ids=booked, excluded_movie_ids=excluded, context=ctx
        )
        if scores.keys() != ctx.id_to_idx.keys() - excluded:
            raise ValueError(f"Tập phim ứng viên sai ở trường hợp {label}")
        top = sorted(scores, key=scores.get, reverse=True)[:2]
        print(label, len(scores), *(f"{title(ctx, mid)} ({scores[mid]:.4f})" for mid in top), sep=" | ")

    similar = cb.recommend_similar_movies(157336, top_k=K, context=ctx)
    check_list(157336, [item["id"] for item in similar])
    print(f"Interstellar: {K} phim khác nhau, đã loại phim nguồn.")


if __name__ == "__main__":
    evaluate(load_context())
