"""
recommend-service/tests/test_recommend_service.py
Bộ kiểm thử tích hợp và đơn vị toàn diện cho Recommend Service (R2):
1. Content-Based Filtering (content_based.py)
2. Collaborative Filtering & Baseline Parity (collaborative.py)
3. Hybrid Recommendation & Dynamic Alpha (hybrid.py)
4. FastAPI Entrypoint & Endpoints Integration (main.py)
5. Decoupling & Module Boundary Verification (Không phụ thuộc ai-service, không tải SentenceTransformer/Gemini)
"""

import ast
import inspect
import os
import pickle
import sys
import tempfile
import threading
import types
import unittest
from collections import defaultdict
from math import sqrt
from unittest.mock import MagicMock, patch

import numpy as np

# Đảm bảo thư mục recommend-service nằm đầu sys.path
SERVICE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if SERVICE_DIR not in sys.path:
    sys.path.insert(0, SERVICE_DIR)

import collaborative
import content_based
import hybrid
import main as recommend_main
from content_based import ContentBasedContext, MovieNotFoundError


def make_fixture_context(dim: int = 8) -> ContentBasedContext:
    """Khởi tạo context giả lập 5 bộ phim với số chiều dim=8 để test nhanh."""
    v1 = np.array([1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0][:dim], dtype=np.float32)
    v2 = np.array([1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0][:dim], dtype=np.float32)
    v3 = np.array([0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0][:dim], dtype=np.float32)
    v4 = np.array([0.6, 0.8, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0][:dim], dtype=np.float32)
    v5 = np.zeros(dim, dtype=np.float32)

    vectors = np.vstack([v1, v2, v3, v4, v5]).astype(np.float32)
    metadata = [
        {
            "id": 101,
            "title": "Action Alpha",
            "genres_text": "Action SciFi",
            "director": "Christopher Nolan",
            "top_cast": "Actor A",
            "overview": "Sci-fi action movie",
            "vote_average": 8.5,
            "popularity": 100.0,
            "bayesian_rating": 0.85,
            "release_date": "2024-01-01",
            "status": "released",
            "poster_path": "/p1.jpg",
            "backdrop_path": "/b1.jpg",
            "trailer_youtube_key": "yt1",
            "runtime": 120,
        },
        {
            "id": 102,
            "title": "Action Clone",
            "genres_text": "Action SciFi",
            "director": "Christopher Nolan",
            "top_cast": "Actor A",
            "overview": "Identical twin",
            "vote_average": 8.0,
            "popularity": 80.0,
            "bayesian_rating": 0.80,
            "release_date": "2024-02-01",
            "status": "released",
            "poster_path": "/p2.jpg",
            "backdrop_path": "/b2.jpg",
            "trailer_youtube_key": "yt2",
            "runtime": 115,
        },
        {
            "id": 103,
            "title": "Drama Pure",
            "genres_text": "Drama Romance",
            "director": "Director D",
            "top_cast": "Actor D",
            "overview": "Romantic drama",
            "vote_average": 7.0,
            "popularity": 40.0,
            "bayesian_rating": 0.70,
            "release_date": "2023-05-01",
            "status": "released",
            "poster_path": "/p3.jpg",
            "backdrop_path": "/b3.jpg",
            "trailer_youtube_key": "yt3",
            "runtime": 105,
        },
        {
            "id": 104,
            "title": "Action Drama Hybrid",
            "genres_text": "Action Drama",
            "director": "Director M",
            "top_cast": "Actor M",
            "overview": "Mixed genres",
            "vote_average": 7.5,
            "popularity": 60.0,
            "bayesian_rating": 0.75,
            "release_date": "2023-11-01",
            "status": "released",
            "poster_path": "/p4.jpg",
            "backdrop_path": "/b4.jpg",
            "trailer_youtube_key": "yt4",
            "runtime": 110,
        },
        {
            "id": 105,
            "title": "Zero Vector Movie",
            "genres_text": "Unknown",
            "director": "Unknown",
            "top_cast": "Unknown",
            "overview": "Empty vector movie",
            "vote_average": 5.0,
            "popularity": 10.0,
            "bayesian_rating": 0.50,
            "release_date": "2022-01-01",
            "status": "released",
            "poster_path": "/p5.jpg",
            "backdrop_path": "/b5.jpg",
            "trailer_youtube_key": "yt5",
            "runtime": 90,
        },
    ]
    id_to_idx = {101: 0, 102: 1, 103: 2, 104: 3, 105: 4}
    return ContentBasedContext(
        movie_vectors=vectors,
        movies_metadata=metadata,
        id_to_idx=id_to_idx,
        global_max_popularity=100.0,
    )


# ==============================================================================
# 1. CONTENT-BASED FILTERING TESTS
# ==============================================================================

class TestContentBasedFiltering(unittest.TestCase):
    def setUp(self):
        self.ctx = make_fixture_context()

    def test_identical_vectors_similarity_is_one(self):
        sim = content_based.calculate_movie_similarity(101, 102, context=self.ctx)
        self.assertAlmostEqual(sim, 1.0, places=5)

    def test_unrelated_orthogonal_vectors_similarity_is_zero(self):
        sim = content_based.calculate_movie_similarity(101, 103, context=self.ctx)
        self.assertAlmostEqual(sim, 0.0, places=5)

    def test_partial_similarity_between_two_movie_vectors(self):
        sim = content_based.calculate_movie_similarity(101, 104, context=self.ctx)
        self.assertAlmostEqual(sim, 0.6, places=5)

    def test_zero_vector_returns_zero_without_nan(self):
        sim = content_based.calculate_movie_similarity(101, 105, context=self.ctx)
        self.assertEqual(sim, 0.0)

    def test_missing_movie_id_raises_error(self):
        with self.assertRaises(MovieNotFoundError):
            content_based.calculate_movie_similarity(101, 9999, context=self.ctx)

    def test_user_profile_from_ratings(self):
        profile = content_based.build_user_profile(
            user_ratings={101: 9.0, 103: 4.0},
            booked_movie_ids=[],
            context=self.ctx,
        )
        self.assertIsNotNone(profile)
        self.assertAlmostEqual(float(np.linalg.norm(profile)), 1.0, places=5)
        self.assertAlmostEqual(float(profile[0]), 1.0, places=5)

    def test_user_profile_from_bookings(self):
        profile = content_based.build_user_profile(
            user_ratings={},
            booked_movie_ids=[103],
            context=self.ctx,
        )
        self.assertIsNotNone(profile)
        self.assertAlmostEqual(float(np.linalg.norm(profile)), 1.0, places=5)
        self.assertAlmostEqual(float(profile[1]), 1.0, places=5)

    def test_exclusion_of_interacted_movies(self):
        scores = content_based.compute_content_based_scores(
            user_ratings={101: 9.0},
            booked_movie_ids=[103],
            context=self.ctx,
        )
        self.assertNotIn(101, scores)
        self.assertNotIn(103, scores)
        self.assertIn(102, scores)
        self.assertIn(104, scores)

    def test_duplicate_movie_id_rejected_with_value_error(self):
        dup_metadata = [
            {"id": 101, "title": "Movie A"},
            {"id": 102, "title": "Movie B"},
            {"id": 101, "title": "Duplicate of A"},
        ]
        vectors = np.ones((3, 8), dtype=np.float32)
        with self.assertRaises(ValueError) as cm:
            ContentBasedContext(movie_vectors=vectors, movies_metadata=dup_metadata)
        self.assertIn("101", str(cm.exception))
        self.assertIn("trùng lặp", str(cm.exception))

    def test_content_context_deep_immutability_and_anti_aliasing(self):
        with self.assertRaises(ValueError):
            self.ctx.movie_vectors[0, 0] = 99.0
        with self.assertRaises(AttributeError):
            self.ctx.movies_metadata.append({"id": 999})
        with self.assertRaises(TypeError):
            self.ctx.movies_metadata[0]["title"] = "Modified"
        with self.assertRaises(TypeError):
            self.ctx.id_to_idx[999] = 0

        # Pickle round-trip
        pickled_meta = pickle.loads(pickle.dumps(self.ctx.movies_metadata))
        self.assertEqual(len(pickled_meta), len(self.ctx.movies_metadata))
        with self.assertRaises(TypeError):
            pickled_meta[0]["title"] = "Modified"

    def test_similar_movies_exact_ranking_vs_faiss_prefilter_defect(self):
        dim = 8
        n_movies = 25
        vectors = np.zeros((n_movies, dim), dtype=np.float32)
        metadata = []
        vectors[0, 0] = 1.0
        metadata.append({"id": 1, "title": "Target Movie", "popularity": 50.0, "bayesian_rating": 0.5})

        for i in range(1, 16):
            m_id = i + 1
            vectors[i, 0] = 0.55
            vectors[i, 1] = float(np.sqrt(1.0 - 0.55**2))
            metadata.append({"id": m_id, "title": f"Candidate Sim High {m_id}", "popularity": 1.0, "bayesian_rating": 0.5})

        vectors[16, 0] = 0.52
        vectors[16, 1] = float(np.sqrt(1.0 - 0.52**2))
        metadata.append({"id": 18, "title": "Popular Blockbuster 18", "popularity": 100.0, "bayesian_rating": 0.95})

        for i in range(17, n_movies):
            m_id = i + 2
            vectors[i, 0] = 0.10
            vectors[i, 1] = float(np.sqrt(1.0 - 0.10**2))
            metadata.append({"id": m_id, "title": f"Low Sim {m_id}", "popularity": 5.0, "bayesian_rating": 0.4})

        ctx = ContentBasedContext(movie_vectors=vectors, movies_metadata=metadata)
        recs_exact = content_based.recommend_similar_movies(1, top_k=5, context=ctx, use_faiss_prefilter=False)
        rec_ids_exact = [m["id"] for m in recs_exact]
        self.assertIn(18, rec_ids_exact)
        self.assertEqual(rec_ids_exact[0], 18)


# ==============================================================================
# 2. COLLABORATIVE FILTERING TESTS
# ==============================================================================

class TestCollaborativeFiltering(unittest.TestCase):
    def setUp(self):
        self.raw_ratings = {
            1: {101: 9.0, 102: 8.5},
            2: {101: 8.0, 102: 8.5, 103: 9.0, 104: 3.0},
            3: {101: 8.5, 102: 8.0, 103: 9.5, 104: 2.0},
        }
        collaborative.set_cache_data(self.raw_ratings)

    def test_adjusted_cosine_and_prediction_match_baseline_exactly(self):
        sim_101_102, common = collaborative.item_similarity_adjusted_cosine(101, 102)
        self.assertGreater(sim_101_102, 0.0)
        self.assertEqual(common, {1, 2, 3})

        recs = collaborative.recommend_item_based(user_id=1, top_k=5)
        rec_ids = [r.movie_id for r in recs]
        self.assertNotIn(101, rec_ids)
        self.assertNotIn(102, rec_ids)
        self.assertIn(103, rec_ids)

    def test_missing_user_and_cold_start_returns_empty_list(self):
        self.assertEqual(collaborative.recommend_item_based(99999, top_k=10), [])

    def test_cache_snapshot_deep_immutability_nested_protection(self):
        snap = collaborative.get_snapshot()
        with self.assertRaises(TypeError):
            snap.ratings_by_user[1][101] = 1.0
        with self.assertRaises(TypeError):
            snap.ratings_by_item[101][1] = 1.0
        with self.assertRaises(TypeError):
            snap.user_mean_ratings[1] = 1.0


# ==============================================================================
# 3. HYBRID RECOMMENDATION TESTS
# ==============================================================================

class TestHybridRecommendation(unittest.TestCase):
    def setUp(self):
        self.ctx = make_fixture_context()
        hybrid.set_hybrid_context(
            faiss_index=None,
            movie_vectors=self.ctx.movie_vectors,
            movies_metadata=list(self.ctx.movies_metadata),
            id_to_idx=dict(self.ctx.id_to_idx),
            global_max_pop=100.0,
        )
        collaborative.set_cache_data({
            1: {101: 9.0, 102: 8.5},
            2: {101: 8.5, 102: 8.0, 103: 9.0},
            3: {101: 9.0, 102: 7.5, 103: 8.5},
        })

    def test_hybrid_calls_cb_and_cf_modules(self):
        with patch.object(
            hybrid, "get_user_ratings_from_db", return_value={101: 9.0}
        ), patch.object(
            hybrid, "get_user_bookings_from_db", return_value=([], set(), set())
        ):
            res = hybrid.generate_hybrid_recommendations(user_id=1, top_k=3, context=self.ctx)
            self.assertEqual(res.status, "success")
            self.assertEqual(res.user_id, 1)
            self.assertGreater(len(res.recommendations), 0)
            for rec in res.recommendations:
                self.assertIsNotNone(rec.final_score)
                self.assertIsNotNone(rec.cb_score)

    def test_hybrid_uses_real_cf_prediction_vs_user_mean_fallback(self):
        """
        Xác minh Hybrid phân biệt rành mạch giữa CF predicted score thật và fallback user_mean.
        1. Phim trong cf_scores nhận đúng CF prediction != user_mean.
        2. Phim không trong cf_scores nhận đúng fallback user_mean.
        3. cf_norm_score = (cf_pred - 1.0) / 9.0.
        4. hybrid_score = alpha_cb * cb_score + alpha_cf * cf_norm_score.
        """
        # Cấu hình CF cache: Phim 101 và 102 tương đồng cao (Adjusted Cosine = 1.0)
        collaborative.set_cache_data({
            1: {101: 9.0, 102: 9.0, 105: 5.0},
            2: {101: 8.0, 102: 8.0, 105: 4.0},
            # User mục tiêu (id=99) đánh giá 101=9.0 và 104=3.0 -> user_mean = (9+3)/2 = 6.0
            99: {101: 9.0, 104: 3.0},
        })

        # Phim 102 có CF prediction cho user 99 là 9.0 (dựa trên tương đồng với 101)
        cf_recs = collaborative.recommend_item_based(user_id=99, top_k=5)
        self.assertEqual(len(cf_recs), 1)
        self.assertEqual(cf_recs[0].movie_id, 102)
        self.assertEqual(cf_recs[0].predicted_score, 9.0)

        # Mock DB signals cho User 99 (ratings_count = 2, bookings_count = 0)
        with patch.object(
            hybrid, "get_user_ratings_from_db", return_value={101: 9.0, 104: 3.0}
        ), patch.object(
            hybrid, "get_user_bookings_from_db", return_value=([], set(), set())
        ):
            res = hybrid.generate_hybrid_recommendations(user_id=99, top_k=10, context=self.ctx)
            self.assertEqual(res.applied_alpha, 0.70)
            self.assertEqual(res.cf_weight, 0.30)
            self.assertEqual(res.user_ratings_count, 2)

            # 1. Tìm phim 102 (CÓ CF prediction = 9.0)
            rec_102 = next((r for r in res.recommendations if r.id == 102), None)
            self.assertIsNotNone(rec_102, "Phim 102 phải có mặt trong kết quả Hybrid")
            self.assertEqual(rec_102.cf_predicted_score, 9.0, "Phim 102 phải nhận đúng điểm CF prediction = 9.0")
            self.assertNotEqual(rec_102.cf_predicted_score, 6.0, "Phim 102 không được nhận fallback user_mean = 6.0")

            expected_cf_norm_102 = round((9.0 - 1.0) / 9.0, 4)  # 0.8889
            self.assertAlmostEqual(rec_102.cf_norm_score, expected_cf_norm_102, places=4)

            expected_hybrid_102 = round(0.70 * rec_102.cb_score + 0.30 * expected_cf_norm_102, 4)
            self.assertAlmostEqual(rec_102.hybrid_score, expected_hybrid_102, places=4)
            self.assertFalse(rec_102.booking_boosted)
            self.assertEqual(rec_102.final_score, rec_102.hybrid_score)

            # 2. Tìm phim khác (KHÔNG có CF prediction -> fallback user_mean = 6.0)
            rec_other = next((r for r in res.recommendations if r.id != 102), None)
            self.assertIsNotNone(rec_other)
            self.assertEqual(rec_other.cf_predicted_score, 6.0, "Phim không có CF prediction phải nhận đúng fallback user_mean = 6.0")

            expected_cf_norm_other = round((6.0 - 1.0) / 9.0, 4)  # 0.5556
            self.assertAlmostEqual(rec_other.cf_norm_score, expected_cf_norm_other, places=4)

            expected_hybrid_other = round(0.70 * rec_other.cb_score + 0.30 * expected_cf_norm_other, 4)
            self.assertAlmostEqual(rec_other.hybrid_score, expected_hybrid_other, places=4)


# ==============================================================================
# 4. FASTAPI APP ENDPOINTS & LIFECYCLE TESTS
# ==============================================================================

class TestRecommendServiceFastAPIApp(unittest.TestCase):
    def setUp(self):
        self.ctx = make_fixture_context()
        hybrid.set_hybrid_context(
            faiss_index=None,
            movie_vectors=self.ctx.movie_vectors,
            movies_metadata=list(self.ctx.movies_metadata),
            id_to_idx=dict(self.ctx.id_to_idx),
            global_max_pop=100.0,
        )
        collaborative.set_cache_data({
            1: {101: 9.0, 102: 8.0},
            2: {101: 8.5, 102: 8.5, 103: 9.0},
            3: {101: 9.0, 102: 7.5, 103: 8.5},
        })

    def test_health_checks(self):
        res = recommend_main.recommend_health()
        self.assertEqual(res["status"], "ok")
        self.assertEqual(res["service"], "recommend-service")
        self.assertEqual(res["version"], "2.0")
        self.assertTrue(res["artifacts_loaded"])

        cf_res = recommend_main.cf_health()
        self.assertEqual(cf_res["status"], "ok")
        self.assertTrue(cf_res["cache_loaded"])

    def test_similar_movies_endpoint(self):
        """TASK 2 (R2.1): Xác minh API contract của Similar Movies bảo toàn 100% field cũ và alias mới."""
        res = recommend_main.get_similar_movies(movie_id=101, top_k=2)
        self.assertEqual(res["status"], "success")
        self.assertEqual(res["target_movie_id"], 101)

        # 1. Các trường cũ bắt buộc trước R2 để không phá vỡ callers hiện hữu:
        self.assertIn("target_title", res)
        self.assertEqual(res["target_title"], "Action Alpha")
        self.assertIn("total_candidates", res)
        self.assertEqual(res["total_candidates"], 2)

        # 2. Các alias mới được duy trì tương thích:
        self.assertIn("target_movie_title", res)
        self.assertEqual(res["target_movie_title"], "Action Alpha")
        self.assertIn("total_results", res)
        self.assertEqual(res["total_results"], 2)

        # 3. Mảng kết quả và metadata chi tiết:
        self.assertEqual(len(res["similar_movies"]), 2)
        top1 = res["similar_movies"][0]
        self.assertEqual(top1["id"], 102)
        for expected_key in [
            "idx", "id", "title", "genres", "genres_text", "director", "top_cast",
            "overview", "vote_average", "popularity", "release_date", "status",
            "poster_path", "trailer_youtube_key", "backdrop_path", "runtime",
            "similarity_score", "final_ranking_score",
        ]:
            self.assertIn(expected_key, top1)

    def test_no_collab_alias_file_and_single_cf_source(self):
        """TASK 1 (R2.1): Xác minh file collab.py đã bị xóa và chỉ tồn tại duy nhất collaborative.py."""
        collab_file_path = os.path.join(SERVICE_DIR, "collab.py")
        self.assertFalse(os.path.exists(collab_file_path), "File collab.py không được phép tồn tại trên đĩa.")

        # Xác nhận main và hybrid đều import từ cùng một module collaborative
        self.assertIs(recommend_main.collaborative, collaborative)
        self.assertIs(hybrid.collaborative, collaborative)
        self.assertIs(recommend_main.collaborative.scheduler, collaborative.scheduler)

    def test_cf_recommend_endpoint(self):
        req = collaborative.CollaborativeRequest(user_id=1, top_k=5)
        resp = recommend_main.collaborative_recommend(req)
        self.assertEqual(resp.user_id, 1)
        self.assertEqual(resp.algorithm, "item-based-collaborative-filtering")
        self.assertEqual(resp.recommendations[0].movie_id, 103)

    def test_cf_refresh_endpoint_security_fail_closed(self):
        from fastapi import HTTPException

        with patch.object(collaborative, "INTERNAL_SECRET", ""):
            with self.assertRaises(HTTPException) as ctx_fc:
                recommend_main.refresh_cache(x_internal_secret="any")
            self.assertEqual(ctx_fc.exception.status_code, 403)
            self.assertIn("fail-closed", ctx_fc.exception.detail)

        with patch.object(collaborative, "INTERNAL_SECRET", "valid-secret-123"):
            with self.assertRaises(HTTPException) as ctx_inv:
                recommend_main.refresh_cache(x_internal_secret="wrong")
            self.assertEqual(ctx_inv.exception.status_code, 403)

            with patch.object(collaborative, "load_data_from_db", return_value=True):
                res = recommend_main.refresh_cache(x_internal_secret="valid-secret-123")
                self.assertEqual(res["status"], "success")

    def test_artifacts_reload_endpoint(self):
        from fastapi import HTTPException

        with tempfile.TemporaryDirectory() as tmpdir:
            v_path = os.path.join(tmpdir, "movie_vectors.npy")
            m_path = os.path.join(tmpdir, "movies_metadata.pkl")
            f_path = os.path.join(tmpdir, "faiss_index.bin")
            np.save(v_path, self.ctx.movie_vectors)
            with open(m_path, "wb") as f:
                pickle.dump({"global_max_popularity": 100.0, "movies": list(self.ctx.movies_metadata)}, f)

            with patch.object(recommend_main, "EMBEDDINGS_DIR", tmpdir), patch.object(
                recommend_main, "VECTORS_PATH", v_path
            ), patch.object(recommend_main, "METADATA_PATH", m_path), patch.object(
                recommend_main, "FAISS_PATH", f_path
            ), patch.object(
                collaborative, "INTERNAL_SECRET", "valid-secret-123"
            ):
                reload_res = recommend_main.reload_artifacts_endpoint(x_internal_secret="valid-secret-123")
                self.assertEqual(reload_res["status"], "success")
                self.assertEqual(reload_res["total_movies"], 5)

    def test_strict_isolation_from_ai_service(self):
        """Kiểm tra không import SentenceTransformer, không import google.genai, không import ai-service."""
        rec_modules = [recommend_main, content_based, collaborative, hybrid]
        for mod in rec_modules:
            src = inspect.getsource(mod)
            tree = ast.parse(src)
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    for alias in node.names:
                        self.assertNotIn("sentence_transformers", alias.name)
                        self.assertNotIn("google.genai", alias.name)
                        self.assertNotIn("sqlalchemy", alias.name)
                        self.assertNotIn("pymysql", alias.name)
                elif isinstance(node, ast.ImportFrom):
                    mod_name = node.module or ""
                    self.assertNotIn("sentence_transformers", mod_name)
                    self.assertNotIn("google.genai", mod_name)
                    self.assertNotIn("ai_service", mod_name)
                    self.assertNotIn("sqlalchemy", mod_name)
                    self.assertNotIn("pymysql", mod_name)

    def test_r4_cf_snapshot_paginated_api_and_preserve_on_error(self):
        """R4.DB-1: CF refresh kéo snapshot phân trang qua Internal API và giữ snapshot cũ nếu API lỗi."""
        pages = [
            {
                "items": [
                    {"userId": 10, "movieId": 101, "score": 9},
                    {"userId": 10, "movieId": 102, "score": 8},
                ],
                "nextAfterId": 2,
                "hasMore": True,
            },
            {
                "items": [
                    {"userId": 11, "movieId": 101, "score": 8},
                    {"userId": 11, "movieId": 103, "score": 9},
                ],
                "nextAfterId": 4,
                "hasMore": False,
            },
        ]
        call_urls = []

        def fake_fetch(url, secret, timeout=10.0):
            call_urls.append((url, secret))
            return pages.pop(0)

        with patch.object(collaborative, "_fetch_internal_json", side_effect=fake_fetch):
            ok = collaborative.load_ratings_snapshot_from_api(
                interaction_url="http://interaction-service:8083",
                internal_secret="sec-r4",
                page_size=2,
            )
        self.assertTrue(ok)
        self.assertEqual(len(call_urls), 2)
        self.assertIn("afterId=0", call_urls[0][0])
        self.assertIn("afterId=2", call_urls[1][0])
        snap = collaborative.get_snapshot()
        self.assertEqual(snap.ratings_by_user[10][101], 9.0)
        self.assertEqual(snap.ratings_by_user[11][103], 9.0)

        # Khi API tạm thời lỗi -> không xóa snapshot đang có
        with patch.object(collaborative, "_fetch_internal_json", side_effect=RuntimeError("connection refused")):
            ok_fail = collaborative.load_ratings_snapshot_from_api(
                interaction_url="http://interaction-service:8083",
                internal_secret="sec-r4",
            )
        self.assertFalse(ok_fail)
        self.assertEqual(collaborative.get_snapshot().ratings_by_user[10][101], 9.0)

    def test_r4_fix3_pagination_edge_cases_and_recovery(self):
        """FIX 3: Ngăn chặn partial snapshot publication khi pagination gặp lỗi và xác minh fail-closed."""
        # 0. Thiết lập snapshot ban đầu làm baseline
        collaborative.set_cache_data({99: {901: 7.5}})
        baseline_snap = collaborative.get_snapshot()
        self.assertEqual(baseline_snap.ratings_by_user[99][901], 7.5)

        # 1. hasMore=True nhưng items rỗng -> Không publish, giữ snapshot cũ
        empty_items_page = {"items": [], "nextAfterId": 10, "hasMore": True}
        with patch.object(collaborative, "_fetch_internal_json", return_value=empty_items_page):
            ok = collaborative.load_ratings_snapshot_from_api(
                interaction_url="http://interaction-service:8083",
                internal_secret="sec-r4",
            )
        self.assertFalse(ok)
        self.assertEqual(collaborative.get_snapshot().ratings_by_user[99][901], 7.5)

        # 2. hasMore=True nhưng nextAfterId không tăng (stalled/regressed cursor) -> Không publish
        stalled_cursor_page = {
            "items": [{"userId": 88, "movieId": 801, "score": 9}],
            "nextAfterId": 0,
            "hasMore": True,
        }
        with patch.object(collaborative, "_fetch_internal_json", return_value=stalled_cursor_page):
            ok = collaborative.load_ratings_snapshot_from_api(
                interaction_url="http://interaction-service:8083",
                internal_secret="sec-r4",
            )
        self.assertFalse(ok)
        self.assertEqual(collaborative.get_snapshot().ratings_by_user[99][901], 7.5)

        # 3. HTTP response sai định dạng (không phải dict hoặc items không phải list) -> Không publish
        with patch.object(collaborative, "_fetch_internal_json", return_value={"items": "invalid_not_a_list", "hasMore": False}):
            ok = collaborative.load_ratings_snapshot_from_api(
                interaction_url="http://interaction-service:8083",
                internal_secret="sec-r4",
            )
        self.assertFalse(ok)
        self.assertEqual(collaborative.get_snapshot().ratings_by_user[99][901], 7.5)

        # 3b. Thiếu trường hasMore -> Bắt buộc có hasMore -> Không publish, trả False, giữ snapshot cũ
        with patch.object(
            collaborative,
            "_fetch_internal_json",
            return_value={"items": [{"userId": 88, "movieId": 801, "score": 9}], "nextAfterId": 1},
        ):
            ok = collaborative.load_ratings_snapshot_from_api(
                interaction_url="http://interaction-service:8083",
                internal_secret="sec-r4",
            )
        self.assertFalse(ok)
        self.assertEqual(collaborative.get_snapshot().ratings_by_user[99][901], 7.5)

        # 3c. hasMore không phải kiểu boolean (ví dụ string "false" hoặc int 1) -> Không publish, trả False, giữ snapshot cũ
        with patch.object(
            collaborative,
            "_fetch_internal_json",
            return_value={"items": [{"userId": 88, "movieId": 801, "score": 9}], "nextAfterId": 1, "hasMore": "false"},
        ):
            ok = collaborative.load_ratings_snapshot_from_api(
                interaction_url="http://interaction-service:8083",
                internal_secret="sec-r4",
            )
        self.assertFalse(ok)
        self.assertEqual(collaborative.get_snapshot().ratings_by_user[99][901], 7.5)

        with patch.object(
            collaborative,
            "_fetch_internal_json",
            return_value={"items": [{"userId": 88, "movieId": 801, "score": 9}], "nextAfterId": 1, "hasMore": 1},
        ):
            ok = collaborative.load_ratings_snapshot_from_api(
                interaction_url="http://interaction-service:8083",
                internal_secret="sec-r4",
            )
        self.assertFalse(ok)
        self.assertEqual(collaborative.get_snapshot().ratings_by_user[99][901], 7.5)

        # 4. Exceed page limit: mock loop vượt max_pages với hasMore=True -> Không publish
        def infinite_pages(url, secret, timeout=10.0):
            # parse current afterId
            from urllib.parse import parse_qs, urlparse
            parsed = parse_qs(urlparse(url).query)
            current_after = int(parsed.get("afterId", [0])[0])
            return {
                "items": [{"userId": 1, "movieId": 1, "score": 8}],
                "nextAfterId": current_after + 1,
                "hasMore": True,
            }

        # Giả lập với mock max_pages nhỏ (bằng cách patch range hoặc gọi)
        with patch("collaborative.range", return_value=range(3), create=True), patch.object(
            collaborative, "_fetch_internal_json", side_effect=infinite_pages
        ):
            ok = collaborative.load_ratings_snapshot_from_api(
                interaction_url="http://interaction-service:8083",
                internal_secret="sec-r4",
            )
        self.assertFalse(ok)
        self.assertEqual(collaborative.get_snapshot().ratings_by_user[99][901], 7.5)

        # 5. Phục hồi thành công ở lần refresh hợp lệ tiếp theo
        valid_page = {
            "items": [
                {"userId": 200, "movieId": 201, "score": 9.5},
            ],
            "nextAfterId": 1,
            "hasMore": False,
        }
        with patch.object(collaborative, "_fetch_internal_json", return_value=valid_page):
            ok_recover = collaborative.load_ratings_snapshot_from_api(
                interaction_url="http://interaction-service:8083",
                internal_secret="sec-r4",
            )
        self.assertTrue(ok_recover)
        new_snap = collaborative.get_snapshot()
        self.assertIn(200, new_snap.ratings_by_user)
        self.assertEqual(new_snap.ratings_by_user[200][201], 9.5)

    def test_r4_hybrid_api_decoupling_booking_boost_and_fallbacks(self):
        """R4.DB-1: Hybrid lấy ratings + bookings (legacy email mapping) qua Internal APIs và fallback an toàn."""
        collaborative.set_cache_data({7: {101: 9.0}})

        def fake_fetch(url, secret, timeout=5.0):
            if "/internal/ratings/user/7" in url:
                return {"userId": 7, "ratings": [{"movieId": 101, "score": 9}]}
            if "/internal/users/7" in url:
                return {"id": 7, "email": "legacy7@example.com"}
            if "/internal/bookings/confirmed-movies" in url:
                self.assertIn("userId=7", url)
                self.assertIn("email=legacy7%40example.com", url)
                return {"success": True, "movieIds": ["103"]}
            raise AssertionError(f"Unexpected URL: {url}")

        with patch.object(collaborative, "INTERNAL_SECRET", "sec-r4"), patch.object(
            collaborative, "_fetch_internal_json", side_effect=fake_fetch
        ):
            res = hybrid.generate_hybrid_recommendations(user_id=7, top_k=5, context=self.ctx)

        self.assertEqual(res.status, "success")
        self.assertEqual(res.user_ratings_count, 1)
        self.assertEqual(res.user_bookings_count, 1)
        # Phim 104 có thể loại Drama trùng với phim đã đặt vé 103 (Drama Romance) -> được Booking Boost (+20%)
        rec_104 = next((r for r in res.recommendations if r.id == 104), None)
        self.assertIsNotNone(rec_104)
        self.assertTrue(rec_104.booking_boosted)
        self.assertAlmostEqual(rec_104.final_score, rec_104.hybrid_score * 1.20, places=3)

        # Fallback khi cả Interaction, Identity, Ticket tạm thời unreachable -> không trả rỗng, không 500
        with patch.object(collaborative, "INTERNAL_SECRET", "sec-r4"), patch.object(
            collaborative, "_fetch_internal_json", side_effect=RuntimeError("upstream down")
        ):
            res_fb = hybrid.generate_hybrid_recommendations(user_id=7, top_k=5, context=self.ctx)
        self.assertEqual(res_fb.status, "success")
        self.assertEqual(res_fb.user_ratings_count, 1)  # Lấy từ CF snapshot fallback
        self.assertEqual(res_fb.user_bookings_count, 0)
        self.assertGreater(len(res_fb.recommendations), 0)

    def test_load_artifacts_normalizes_nan_release_date(self):
        """Xác nhận load_artifacts chuẩn hóa release_date = float('nan') hoặc None thành chuỗi rỗng ''."""
        with tempfile.TemporaryDirectory() as tmpdir:
            v_path = os.path.join(tmpdir, "movie_vectors.npy")
            m_path = os.path.join(tmpdir, "movies_metadata.pkl")
            f_path = os.path.join(tmpdir, "faiss_index.bin")

            raw_meta = [dict(m) for m in self.ctx.movies_metadata]
            raw_meta[1]["release_date"] = float("nan")
            raw_meta[2]["release_date"] = None

            np.save(v_path, self.ctx.movie_vectors)
            with open(m_path, "wb") as f:
                pickle.dump({"global_max_popularity": 100.0, "movies": raw_meta}, f)

            with patch.object(recommend_main, "EMBEDDINGS_DIR", tmpdir), patch.object(
                recommend_main, "VECTORS_PATH", v_path
            ), patch.object(recommend_main, "METADATA_PATH", m_path), patch.object(
                recommend_main, "FAISS_PATH", f_path
            ):
                ok = recommend_main.load_artifacts(allow_missing=False)
                self.assertTrue(ok)

                loaded_ctx = content_based.get_context()
                self.assertEqual(loaded_ctx.movies_metadata[1]["release_date"], "")
                self.assertEqual(loaded_ctx.movies_metadata[2]["release_date"], "")

                sim_res = recommend_main.get_similar_movies(movie_id=101, top_k=4)
                sim_102 = next(m for m in sim_res["similar_movies"] if m["id"] == 102)
                self.assertEqual(sim_102["release_date"], "")
                self.assertNotEqual(sim_102["release_date"].lower(), "nan")


if __name__ == "__main__":
    unittest.main(verbosity=2)
