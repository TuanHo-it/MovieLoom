"""
ai-service/tests/test_ai_service.py
Bộ kiểm thử độc lập & hồi quy cho AI Service (Port 8000):
1. AI Core Health Check (/api/v1/health) & Route isolation
2. Gemini Chatbot exception/timeout fallback & natural fallback queries (/api/v1/recommend)
3. Movie Sync (/api/v1/movies/sync): X-Internal-Secret auth, release_year extraction, preserving backdrop_path/runtime, soup re-encoding
4. Structured Filter: release_year_min/max, genre synonyms ("Sci-Fi"), empty-pool relaxation, NaN release_date handling, direct title lookup
"""

import json
import os
import pickle
import sys
import tempfile
import unittest
from unittest.mock import MagicMock, patch

from fastapi import HTTPException
import numpy as np

AI_SERVICE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if AI_SERVICE_DIR not in sys.path:
    sys.path.insert(0, AI_SERVICE_DIR)


def _load_isolated_ai_main(tmpdir: str, raw_vectors: np.ndarray, raw_metadata: list, internal_secret: str = "test-secret"):
    dim = int(raw_vectors.shape[1])
    vectors_path = os.path.join(tmpdir, "movie_vectors.npy")
    meta_path = os.path.join(tmpdir, "movies_metadata.pkl")
    faiss_path = os.path.join(tmpdir, "faiss_index.bin")

    np.save(vectors_path, raw_vectors)
    with open(meta_path, "wb") as f:
        pickle.dump({"global_max_popularity": 100.0, "movies": raw_metadata}, f)

    import faiss as real_faiss
    real_index = real_faiss.IndexFlatIP(dim)
    real_index.add(np.ascontiguousarray(raw_vectors, dtype=np.float32))
    real_faiss.write_index(real_index, faiss_path)

    mock_st = MagicMock()

    def fake_encode(texts, **kwargs):
        n = len(texts)
        vecs = np.ones((n, dim), dtype=np.float32) / np.sqrt(dim)
        return vecs

    mock_st.encode.side_effect = fake_encode

    env_overrides = {
        "EMBEDDINGS_DIR": tmpdir,
        "FAISS_INDEX_PATH": faiss_path,
        "METADATA_PATH": meta_path,
        "VECTORS_PATH": vectors_path,
        "GEMINI_API_KEY": "",
        "CF_INTERNAL_SECRET": internal_secret,
        "RECOMMEND_SERVICE_URL": "http://127.0.0.1:8001",
    }

    env_patcher = patch.dict(os.environ, env_overrides, clear=False)
    st_patcher = patch("sentence_transformers.SentenceTransformer", return_value=mock_st)

    env_patcher.start()
    st_patcher.start()
    try:
        if "main" in sys.modules:
            del sys.modules["main"]
        import main as ai_main
    except Exception:
        st_patcher.stop()
        env_patcher.stop()
        raise

    return ai_main, mock_st, env_patcher, st_patcher


class TestAiServiceCore(unittest.TestCase):
    def test_ai_service_has_no_recommend_logic_duplicates(self):
        """Xác nhận ai-service/main.py không chứa các import hoặc logic CB/CF/Hybrid cũ."""
        with open(os.path.join(AI_SERVICE_DIR, "main.py"), "r", encoding="utf-8") as f:
            src = f.read()

        self.assertNotIn("from recommend import", src)
        self.assertNotIn("import recommend", src)
        self.assertNotIn("hybrid_service", src)
        self.assertNotIn("collaborative_service", src)
        self.assertNotIn("set_hybrid_context", src)
        self.assertNotIn("recommend_similar_movies", src)

    def test_ai_core_routes_and_sync(self):
        """[BUG-07 & BUG-03] Kiểm tra routes qua app.routes, ẩn /movies/sync trên OpenAPI, bảo vệ secret và sync cơ bản."""
        with tempfile.TemporaryDirectory() as tmpdir:
            dim = 8
            raw_vectors = np.ones((5, dim), dtype=np.float32) / np.sqrt(dim)
            raw_metadata = [
                {
                    "id": 101 + i,
                    "title": f"Movie {i}",
                    "popularity": 50.0,
                    "vote_average": 8.0,
                    "genres_text": "Action",
                    "release_date": "2022-05-10",
                }
                for i in range(5)
            ]

            ai_main, _, env_patcher, st_patcher = _load_isolated_ai_main(
                tmpdir, raw_vectors, raw_metadata, internal_secret="unit-test-secret"
            )
            try:
                # Kiểm tra đăng ký route thực tế qua app.routes (do /api/v1/movies/sync đặt include_in_schema=False)
                registered_routes = {getattr(r, "path", None) for r in ai_main.app.routes}
                self.assertIn("/api/v1/health", registered_routes)
                self.assertIn("/api/v1/recommend", registered_routes)
                self.assertIn("/api/v1/movies/sync", registered_routes)

                openapi_paths = set(ai_main.app.openapi()["paths"].keys())
                self.assertIn("/api/v1/health", openapi_paths)
                self.assertIn("/api/v1/recommend", openapi_paths)
                self.assertNotIn("/api/v1/movies/sync", openapi_paths)

                # Xác nhận các route gợi ý CB/CF/Hybrid đã được gỡ bỏ khỏi ai-service
                self.assertNotIn("/api/v1/recommend/similar/{movie_id}", registered_routes)
                self.assertNotIn("/api/v1/recommend/hybrid", registered_routes)
                self.assertNotIn("/api/v1/cf/recommend", registered_routes)

                # Health check
                health = ai_main.health_check()
                self.assertEqual(health["status"], "ok")
                self.assertEqual(health["movies_loaded"], 5)

                # Xác nhận chặn truy cập /api/v1/movies/sync khi thiếu hoặc sai X-Internal-Secret
                with self.assertRaises(HTTPException) as ctx_unauth:
                    ai_main.sync_movies_batch(
                        [ai_main.MovieSyncItem(id=999, title="Blocked Movie")],
                        x_internal_secret="wrong-secret",
                    )
                self.assertEqual(ctx_unauth.exception.status_code, 403)

                # Kiểm tra Movie Sync hợp lệ và ghi nguyên tử
                with patch.object(ai_main, "notify_recommend_service_reload") as mock_notify:
                    sync_res = ai_main.sync_movies_batch(
                        [
                            ai_main.MovieSyncItem(
                                id=106,
                                title="Newly Synced Film",
                                genres_text="Action Adventure",
                                director="Nolan",
                                popularity=90.0,
                                vote_average=8.5,
                                release_date="2025-07-15",
                            )
                        ],
                        x_internal_secret="unit-test-secret",
                    )
                    self.assertEqual(sync_res["status"], "success")
                    self.assertEqual(sync_res["added_count"], 1)
                    self.assertEqual(ai_main.movie_vectors.shape[0], 6)
                    self.assertIn(106, ai_main.id_to_idx)
                    mock_notify.assert_called_once()
            finally:
                st_patcher.stop()
                env_patcher.stop()

    def test_gemini_exception_and_natural_fallback_queries(self):
        """[BUG-01] Gemini ném lỗi/timeout hoặc text=None phải fallback về 200 OK; câu hỏi không có chữ 'phim' vẫn gợi ý."""
        with tempfile.TemporaryDirectory() as tmpdir:
            dim = 8
            raw_vectors = np.ones((4, dim), dtype=np.float32) / np.sqrt(dim)
            raw_metadata = [
                {
                    "id": 201 + i,
                    "title": f"Action Thriller {i}",
                    "popularity": 60.0,
                    "vote_average": 7.8,
                    "genres_text": "Action Thriller",
                    "release_date": "2023-03-01",
                    "status": "released",
                }
                for i in range(4)
            ]

            ai_main, _, env_patcher, st_patcher = _load_isolated_ai_main(tmpdir, raw_vectors, raw_metadata)
            try:
                # (a) Giả lập Gemini ném lỗi 429 Quota / Timeout -> vẫn trả về 200 OK qua fallback
                mock_client = MagicMock()
                mock_client.models.generate_content.side_effect = RuntimeError("429 RESOURCE_EXHAUSTED")
                with patch.object(ai_main, "ai_client", mock_client):
                    res_err = ai_main.recommend_pipeline(
                        ai_main.RecommendRequest(user_query="hành động kịch tính gay cấn", top_k=3)
                    )
                    self.assertEqual(res_err["status"], "success")
                    self.assertTrue(len(res_err["recommended_movies"]) > 0)
                    called_cfg = mock_client.models.generate_content.call_args.kwargs["config"]
                    self.assertEqual(called_cfg.http_options.api_version, "v1beta")

                # Giả lập Gemini bị safety block trả text=None -> vẫn fallback an toàn
                empty_res = MagicMock()
                empty_res.text = None
                mock_client.models.generate_content.side_effect = None
                mock_client.models.generate_content.return_value = empty_res
                with patch.object(ai_main, "ai_client", mock_client):
                    res_none = ai_main.recommend_pipeline(
                        ai_main.RecommendRequest(user_query="kinh dị Hàn Quốc", top_k=2)
                    )
                    self.assertEqual(res_none["status"], "success")
                    self.assertEqual(len(res_none["recommended_movies"]), 2)

                # (b) Câu chào hỏi ngắn thuần túy ở chế độ fallback không cần trả danh sách phim
                res_greet = ai_main.recommend_pipeline(
                    ai_main.RecommendRequest(user_query="Xin chào!", top_k=3)
                )
                self.assertEqual(res_greet["status"], "success")
                self.assertEqual(res_greet["recommended_movies"], [])
            finally:
                st_patcher.stop()
                env_patcher.stop()

    def test_sync_release_year_and_preserve_existing_backdrop_runtime(self):
        """[BUG-03] Sync phim mới tự sinh release_year vượt qua release_year_min; cập nhật phim giữ nguyên backdrop_path/runtime sẵn có."""
        with tempfile.TemporaryDirectory() as tmpdir:
            dim = 8
            raw_vectors = np.ones((2, dim), dtype=np.float32) / np.sqrt(dim)
            raw_metadata = [
                {
                    "id": 301,
                    "title": "Original Sci-Fi",
                    "overview": "Space adventure",
                    "genres_text": "Science Fiction",
                    "release_date": "2020-06-01",
                    "popularity": 80.0,
                    "vote_average": 8.2,
                    "backdrop_path": "/keep_backdrop.jpg",
                    "runtime": 148,
                    "status": "released",
                },
                {
                    "id": 302,
                    "title": "Classic Drama",
                    "overview": "Family story",
                    "genres_text": "Drama",
                    "release_date": "1998-11-20",
                    "popularity": 40.0,
                    "vote_average": 7.5,
                    "backdrop_path": "/drama_bg.jpg",
                    "runtime": 120,
                    "status": "released",
                },
            ]

            ai_main, _, env_patcher, st_patcher = _load_isolated_ai_main(
                tmpdir, raw_vectors, raw_metadata, internal_secret="sync-secret"
            )
            try:
                with patch.object(ai_main, "notify_recommend_service_reload"):
                    # (c) Sync phim mới phát hành năm 2025 -> phải có release_year = 2025
                    ai_main.sync_movies_batch(
                        [
                            ai_main.MovieSyncItem(
                                id=303,
                                title="Modern Blockbuster 2025",
                                overview="High tech mission",
                                genres_text="Action",
                                release_date="2025-05-01",
                                status="released",
                                popularity=95.0,
                                vote_average=8.7,
                                backdrop_path="/new_2025_bg.jpg",
                                runtime=135,
                            )
                        ],
                        x_internal_secret="sync-secret",
                    )

                    idx_303 = ai_main.id_to_idx[303]
                    self.assertEqual(ai_main.movies_metadata[idx_303]["release_year"], 2025)

                    res_min_year = ai_main.recommend_pipeline(
                        ai_main.RecommendRequest(
                            user_query="Modern Blockbuster",
                            release_year_min=2024,
                            top_k=5,
                        )
                    )
                    returned_ids = [m["id"] for m in res_min_year["recommended_movies"]]
                    self.assertIn(303, returned_ids)
                    self.assertNotIn(301, returned_ids)

                    # (d) Sync cập nhật phim 301 với backdrop_path="" / runtime=0 & đổi tên -> giữ nguyên backdrop/runtime và cập nhật title_to_idx + re-encode
                    upd_res = ai_main.sync_movies_batch(
                        [
                            ai_main.MovieSyncItem(
                                id=301,
                                title="Renamed Sci-Fi Odyssey",
                                overview="Updated space adventure",
                                genres_text="Science Fiction",
                                release_date="2020-06-01",
                                status="released",
                                backdrop_path="",
                                runtime=0,
                            )
                        ],
                        x_internal_secret="sync-secret",
                    )
                    self.assertEqual(upd_res["updated_count"], 1)
                    self.assertEqual(upd_res["reencoded_count"], 1)

                    meta_301 = ai_main.movies_metadata[ai_main.id_to_idx[301]]
                    self.assertEqual(meta_301["backdrop_path"], "/keep_backdrop.jpg")
                    self.assertEqual(meta_301["runtime"], 148)
                    self.assertIn("renamed sci-fi odyssey", ai_main.title_to_idx)
                    self.assertNotIn("original sci-fi", ai_main.title_to_idx)
            finally:
                st_patcher.stop()
                env_patcher.stop()

    def test_nan_release_date_and_structured_filters(self):
        """[BUG-05 & BUG-08] Xử lý release_date=NaN, lọc release_year_max, từ đồng nghĩa 'Sci-Fi' và nới lỏng thể loại khi rỗng."""
        with tempfile.TemporaryDirectory() as tmpdir:
            dim = 8
            raw_vectors = np.ones((3, dim), dtype=np.float32) / np.sqrt(dim)
            raw_metadata = [
                {
                    "id": 401,
                    "title": "Mystery Without Date",
                    "genres_text": "Mystery Thriller",
                    "release_date": float("nan"),
                    "popularity": 55.0,
                    "vote_average": 7.6,
                    "status": "released",
                },
                {
                    "id": 402,
                    "title": "Retro SciFi 1999",
                    "genres_text": "Action Science Fiction",
                    "release_date": "1999-03-31",
                    "popularity": 88.0,
                    "vote_average": 8.7,
                    "status": "released",
                },
                {
                    "id": 403,
                    "title": "Future SciFi 2023",
                    "genres_text": "Adventure Science Fiction",
                    "release_date": "2023-11-10",
                    "popularity": 82.0,
                    "vote_average": 8.1,
                    "status": "released",
                },
            ]

            ai_main, _, env_patcher, st_patcher = _load_isolated_ai_main(tmpdir, raw_vectors, raw_metadata)
            try:
                # (e) Phim có release_date = float('nan') không bị phân loại nhầm sang upcoming và không hiển thị chuỗi 'nan'
                mock_client = MagicMock()

                def mock_intent_response(payload: dict):
                    resp = MagicMock()
                    resp.text = json.dumps(payload)
                    return resp

                mock_client.models.generate_content.return_value = mock_intent_response(
                    {
                        "is_recommendation_needed": True,
                        "is_similarity_search": False,
                        "extracted_movie_title": None,
                        "search_keywords": "upcoming movies",
                        "chat_reply": "Phim sắp chiếu:",
                        "filter": {"status": "upcoming", "genres": [], "release_year_min": None, "release_year_max": None},
                    }
                )
                with patch.object(ai_main, "ai_client", mock_client):
                    upcoming_res = ai_main.recommend_pipeline(
                        ai_main.RecommendRequest(user_query="phim sắp chiếu", top_k=5)
                    )
                    upcoming_ids = [m["id"] for m in upcoming_res["recommended_movies"]]
                    self.assertNotIn(401, upcoming_ids)

                # Kiểm tra phim 401 nằm đúng trong nhóm released và release_date là chuỗi rỗng ""
                released_res = ai_main.recommend_pipeline(
                    ai_main.RecommendRequest(user_query="bí ẩn kịch tính", top_k=5)
                )
                movie_401 = next((m for m in released_res["recommended_movies"] if m["id"] == 401), None)
                self.assertIsNotNone(movie_401)
                self.assertEqual(movie_401["release_date"], "")

                # (f) Lọc release_year_max=2005 kết hợp từ đồng nghĩa thể loại "Sci-Fi" -> khớp "Science Fiction" năm 1999
                mock_client.models.generate_content.return_value = mock_intent_response(
                    {
                        "is_recommendation_needed": True,
                        "is_similarity_search": False,
                        "extracted_movie_title": None,
                        "search_keywords": "cyberpunk matrix",
                        "chat_reply": "Phim khoa học viễn tưởng trước 2005:",
                        "filter": {
                            "status": "released",
                            "genres": ["Sci-Fi"],
                            "release_year_min": 1990,
                            "release_year_max": 2005,
                        },
                    }
                )
                with patch.object(ai_main, "ai_client", mock_client):
                    scifi_res = ai_main.recommend_pipeline(
                        ai_main.RecommendRequest(user_query="phim sci-fi thập niên 90", top_k=5)
                    )
                    scifi_ids = [m["id"] for m in scifi_res["recommended_movies"]]
                    self.assertEqual(scifi_ids, [402])

                # Nới lỏng filter thể loại khi thể loại yêu cầu không có phim nào khớp trong pool
                mock_client.models.generate_content.return_value = mock_intent_response(
                    {
                        "is_recommendation_needed": True,
                        "is_similarity_search": False,
                        "extracted_movie_title": None,
                        "search_keywords": "cowboy desert",
                        "chat_reply": "Gợi ý phim gần nhất:",
                        "filter": {
                            "status": "released",
                            "genres": ["Western"],
                            "release_year_min": None,
                            "release_year_max": None,
                        },
                    }
                )
                with patch.object(ai_main, "ai_client", mock_client):
                    relaxed_res = ai_main.recommend_pipeline(
                        ai_main.RecommendRequest(user_query="phim viễn tây", top_k=3)
                    )
                    self.assertTrue(len(relaxed_res["recommended_movies"]) > 0)
            finally:
                st_patcher.stop()
                env_patcher.stop()


if __name__ == "__main__":
    unittest.main(verbosity=2)
