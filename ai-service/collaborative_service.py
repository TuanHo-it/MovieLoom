from collections import defaultdict
from math import sqrt
from typing import Dict, List

from fastapi import FastAPI
from pydantic import BaseModel, Field


app = FastAPI(
    title="MovieLoom Item-based Collaborative Filtering",
    version="1.0"
)


class RatingItem(BaseModel):
    user_id: int
    movie_id: int
    score: float = Field(ge=1, le=10)


class CollaborativeRequest(BaseModel):
    user_id: int
    top_k: int = Field(default=10, ge=1, le=50)
    ratings: List[RatingItem]


class RecommendationItem(BaseModel):
    movie_id: int
    predicted_score: float
    similarity_support: int


class CollaborativeResponse(BaseModel):
    algorithm: str
    user_id: int
    recommendations: List[RecommendationItem]


def build_rating_indexes(
    ratings: List[RatingItem],
):
    ratings_by_user: Dict[int, Dict[int, float]] = defaultdict(dict)
    ratings_by_item: Dict[int, Dict[int, float]] = defaultdict(dict)

    for rating in ratings:
        ratings_by_user[rating.user_id][rating.movie_id] = rating.score
        ratings_by_item[rating.movie_id][rating.user_id] = rating.score

    return ratings_by_user, ratings_by_item


def item_similarity(
    first_item_id: int,
    second_item_id: int,
    ratings_by_item: Dict[int, Dict[int, float]],
) -> tuple[float, int]:
    first_ratings = ratings_by_item.get(first_item_id, {})
    second_ratings = ratings_by_item.get(second_item_id, {})

    common_users = set(first_ratings).intersection(second_ratings)

    # Cần ít nhất 2 user cùng đánh giá hai phim
    if len(common_users) < 2:
        return 0.0, len(common_users)

    first_values = [
        first_ratings[user_id]
        for user_id in common_users
    ]
    second_values = [
        second_ratings[user_id]
        for user_id in common_users
    ]

    first_mean = sum(first_values) / len(first_values)
    second_mean = sum(second_values) / len(second_values)

    first_centered = [
        value - first_mean
        for value in first_values
    ]
    second_centered = [
        value - second_mean
        for value in second_values
    ]

    numerator = sum(
        left * right
        for left, right in zip(first_centered, second_centered)
    )

    first_norm = sqrt(
        sum(value * value for value in first_centered)
    )
    second_norm = sqrt(
        sum(value * value for value in second_centered)
    )

    denominator = first_norm * second_norm

    if denominator == 0:
        return 0.0, len(common_users)

    similarity = numerator / denominator

    return similarity, len(common_users)


def recommend_item_based(
    user_id: int,
    top_k: int,
    ratings: List[RatingItem],
) -> List[RecommendationItem]:
    ratings_by_user, ratings_by_item = build_rating_indexes(ratings)

    target_user_ratings = ratings_by_user.get(user_id, {})

    # Pure CF không có fallback cho user chưa có rating
    if not target_user_ratings:
        return []

    all_movie_ids = set(ratings_by_item)
    rated_movie_ids = set(target_user_ratings)
    candidate_movie_ids = all_movie_ids - rated_movie_ids

    recommendations = []

    for candidate_movie_id in candidate_movie_ids:
        weighted_score = 0.0
        similarity_total = 0.0
        positive_support = 0

        for rated_movie_id, user_score in target_user_ratings.items():
            similarity, support = item_similarity(
                candidate_movie_id,
                rated_movie_id,
                ratings_by_item,
            )

            # Chỉ dùng item tương đồng dương
            if similarity <= 0:
                continue

            weighted_score += similarity * user_score
            similarity_total += similarity
            positive_support += support

        if similarity_total == 0:
            continue

        predicted_score = weighted_score / similarity_total

        recommendations.append(
            RecommendationItem(
                movie_id=candidate_movie_id,
                predicted_score=round(predicted_score, 4),
                similarity_support=positive_support,
            )
        )

    recommendations.sort(
        key=lambda item: item.predicted_score,
        reverse=True,
    )

    return recommendations[:top_k]


@app.get("/api/v1/cf/health")
def health_check():
    return {
        "status": "ok",
        "algorithm": "item-based-collaborative-filtering",
    }


@app.post("/api/v1/cf/recommend",response_model=CollaborativeResponse,)
def collaborative_recommend(
    request: CollaborativeRequest,
):
    recommendations = recommend_item_based(
        user_id=request.user_id,
        top_k=request.top_k,
        ratings=request.ratings,
    )

    return CollaborativeResponse(
        algorithm="item-based-collaborative-filtering",
        user_id=request.user_id,
        recommendations=recommendations,
    )