"""Bo kiem thu cho AI Service."""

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
        """Kiem tra ai-service/main.py khong chua logic CB, CF hoac Hybrid."""
        with open(os.path.join(AI_SERVICE_DIR, "main.py"), "r", encoding="utf-8") as f:
            src = f.read()

        self.assertNotIn("from recommend import", src)
        self.assertNotIn("import recommend", src)
        self.assertNotIn("hybrid_service", src)
        self.assertNotIn("collaborative_service", src)
        self.assertNotIn("set_hybrid_context", src)
        self.assertNotIn("recommend_similar_movies", src)

    def test_ai_core_routes_and_sync(self):
        """Kiem tra dang ky route, an /movies/sync tren OpenAPI, bao mat secret va sync phim."""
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
                # Kiem tra route thuc te qua app.routes
                registered_routes = {getattr(r, "path", None) for r in ai_main.app.routes}
                self.assertIn("/api/v1/health", registered_routes)
                self.assertIn("/api/v1/recommend", registered_routes)
                self.assertIn("/api/v1/movies/sync", registered_routes)

                openapi_paths = set(ai_main.app.openapi()["paths"].keys())
                self.assertIn("/api/v1/health", openapi_paths)
                self.assertIn("/api/v1/recommend", openapi_paths)
                self.assertNotIn("/api/v1/movies/sync", openapi_paths)

                # Dam bao cac route CB/CF/Hybrid khong ton tai o ai-service
                self.assertNotIn("/api/v1/recommend/similar/{movie_id}", registered_routes)
                self.assertNotIn("/api/v1/recommend/hybrid", registered_routes)
                self.assertNotIn("/api/v1/cf/recommend", registered_routes)

                health = ai_main.health_check()
                self.assertEqual(health["status"], "ok")
                self.assertEqual(health["movies_loaded"], 5)

                # Chan truy cap /api/v1/movies/sync khi sai X-Internal-Secret
                with self.assertRaises(HTTPException) as ctx_unauth:
                    ai_main.sync_movies_batch(
                        [ai_main.MovieSyncItem(id=999, title="Blocked Movie")],
                        x_internal_secret="wrong-secret",
                    )
                self.assertEqual(ctx_unauth.exception.status_code, 403)

                # Kiem tra dong bo phim moi hop le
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

                    # A future film is embedded once, including on repeated import.
                    film = ai_main.MovieSyncItem(id=901, title="Coming soon", release_date="2099-01-10",
                                                  vote_average=0, vote_count=0)
                    batch = ai_main.sync_movies_batch([film, film], x_internal_secret="unit-test-secret")
                    self.assertEqual(batch["added_count"], 1)
                    position = ai_main.id_to_idx[901]
                    self.assertEqual(ai_main.movies_metadata[position]["status"], "upcoming")
                    self.assertEqual(ai_main.movie_vectors.shape[0], 7)
                    self.assertEqual(ai_main.faiss_index.ntotal, 7)
                    film.vote_average, film.vote_count = 8.4, 7889
                    repeated = ai_main.sync_movies_batch([film], x_internal_secret="unit-test-secret")
                    self.assertEqual(repeated["reencoded_count"], 0)
                    self.assertEqual(ai_main.faiss_index.ntotal, 7)
                    self.assertEqual(ai_main.movies_metadata[position]["vote_count"], 7889)
                    self.assertEqual(ai_main.movies_metadata[position]["vote_average"], 8.4)
            finally:
                st_patcher.stop()
                env_patcher.stop()

    def test_gemini_exception_and_natural_fallback_queries(self):
        """Kiem tra fallback khi Gemini loi hoac tra rong va xu ly cau chao hoi."""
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
                # Gia lap Gemini loi quota, van tra ket qua qua fallback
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

                # Gia lap Gemini tra text=None, van fallback an toan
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

                # Cau chao hoi ngan khong tra ve danh sach phim
                res_greet = ai_main.recommend_pipeline(
                    ai_main.RecommendRequest(user_query="Xin chào!", top_k=3)
                )
                self.assertEqual(res_greet["status"], "success")
                self.assertEqual(res_greet["recommended_movies"], [])
            finally:
                st_patcher.stop()
                env_patcher.stop()

    def test_sync_release_year_and_preserve_existing_backdrop_runtime(self):
        """Kiem tra tu dong lay release_year khi sync va giu nguyen backdrop/runtime san co."""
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
                    # Sync phim moi nam 2025 phai tu sinh release_year = 2025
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

                    # Cap nhat phim 301 voi gia tri rong khong ghi de backdrop/runtime va encode lai khi doi ten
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
        """Kiem tra xu ly release_date NaN, loc theo nam, tu dong nghia the loai va noi long bo loc."""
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
                # Phim co release_date NaN khong bi nham thanh upcoming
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

                # Phim 401 thuoc nhom released va release_date duoc chuan hoa thanh chuoi rong
                released_res = ai_main.recommend_pipeline(
                    ai_main.RecommendRequest(user_query="bí ẩn kịch tính", top_k=5)
                )
                movie_401 = next((m for m in released_res["recommended_movies"] if m["id"] == 401), None)
                self.assertIsNotNone(movie_401)
                self.assertEqual(movie_401["release_date"], "")

                # Loc theo release_year_max va tu dong nghia Sci-Fi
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

                # Noi long bo loc the loai khi khong co phim nao khop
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

    def test_multi_turn_context_exclusion_summary_and_score_clamping(self):
        """Kiem tra hoi thoai da luot: truyen ngu canh, loai phim da goi y, tom tat cuon chieu va gioi han diem <= 1.0."""
        with tempfile.TemporaryDirectory() as tmpdir:
            dim = 8
            raw_vectors = np.ones((5, dim), dtype=np.float32) / np.sqrt(dim)
            raw_metadata = [
                {
                    "id": 501,
                    "title": "Inception",
                    "genres_text": "Science Fiction Action",
                    "director": "Christopher Nolan",
                    "release_date": "2010-07-16",
                    "popularity": 95.0,
                    "vote_average": 8.8,
                    "bayesian_rating": 0.9,
                    "status": "released",
                },
                {
                    "id": 502,
                    "title": "Interstellar",
                    "genres_text": "Science Fiction Drama",
                    "director": "Christopher Nolan",
                    "release_date": "2014-11-07",
                    "popularity": 98.0,
                    "vote_average": 8.7,
                    "bayesian_rating": 0.9,
                    "status": "released",
                },
                {
                    "id": 503,
                    "title": "Tenet",
                    "genres_text": "Science Fiction Action",
                    "director": "Christopher Nolan",
                    "release_date": "2020-08-26",
                    "popularity": 85.0,
                    "vote_average": 7.5,
                    "bayesian_rating": 0.78,
                    "status": "released",
                },
                {
                    "id": 504,
                    "title": "Dune: Part Two",
                    "genres_text": "Science Fiction Adventure",
                    "director": "Denis Villeneuve",
                    "release_date": "2024-02-28",
                    "popularity": 99.0,
                    "vote_average": 8.6,
                    "bayesian_rating": 0.88,
                    "status": "released",
                },
                {
                    "id": 505,
                    "title": "Arrival",
                    "genres_text": "Science Fiction Drama",
                    "director": "Denis Villeneuve",
                    "release_date": "2016-11-11",
                    "popularity": 78.0,
                    "vote_average": 7.9,
                    "bayesian_rating": 0.82,
                    "status": "released",
                },
            ]

            ai_main, _, env_patcher, st_patcher = _load_isolated_ai_main(tmpdir, raw_vectors, raw_metadata)
            try:
                # 1. Fallback da luot: "con phim nao khac khong?" khong lap lai phim 501, 502
                res_more = ai_main.recommend_pipeline(
                    ai_main.RecommendRequest(
                        user_query="còn phim nào khác không?",
                        top_k=3,
                        chat_history=[
                            ai_main.ChatHistoryItem(role="user", text="phim khoa học viễn tưởng hay"),
                            ai_main.ChatHistoryItem(
                                role="assistant",
                                text="Gợi ý cho bạn:",
                                recommended_movie_ids=[501, 502],
                                recommended_movie_titles=["Inception", "Interstellar"],
                            ),
                        ],
                    )
                )
                more_ids = [m["id"] for m in res_more["recommended_movies"]]
                self.assertEqual(res_more["status"], "success")
                self.assertNotIn(501, more_ids)
                self.assertNotIn(502, more_ids)
                self.assertEqual(len(more_ids), 3)

                # 2. Fallback loc tiep theo nam: "loc sau nam 2020 thoi" chi tra ve phim >= 2020
                res_year = ai_main.recommend_pipeline(
                    ai_main.RecommendRequest(
                        user_query="lọc sau năm 2020 thôi",
                        top_k=5,
                        chat_history=[
                            ai_main.ChatHistoryItem(role="user", text="phim khoa học viễn tưởng"),
                        ],
                    )
                )
                year_ids = set(m["id"] for m in res_year["recommended_movies"])
                self.assertEqual(year_ids, {503, 504})

                # 3. Fallback tham chieu "giong phim thu 2" -> loai tru phim thu 2 (Interstellar - 502)
                res_ord = ai_main.recommend_pipeline(
                    ai_main.RecommendRequest(
                        user_query="phim giống phim thứ 2",
                        top_k=3,
                        chat_history=[
                            ai_main.ChatHistoryItem(
                                role="assistant",
                                text="Đây là gợi ý:",
                                recommended_movie_ids=[501, 502],
                                recommended_movie_titles=["Inception", "Interstellar"],
                            ),
                        ],
                    )
                )
                ord_ids = [m["id"] for m in res_ord["recommended_movies"]]
                self.assertNotIn(502, ord_ids)

                # 4. Gemini nhan <conversation_context>, <older_turns_to_summarize>, tra ve conversation_summary va diem <= 1.0
                mock_client = MagicMock()
                mock_resp = MagicMock()
                mock_resp.text = json.dumps({
                    "is_recommendation_needed": True,
                    "is_similarity_search": False,
                    "extracted_movie_title": None,
                    "search_keywords": "Christopher Nolan science fiction",
                    "chat_reply": "Đây là các phim mới hơn của Christopher Nolan dành cho bạn.",
                    "exclude_previously_recommended": True,
                    "updated_summary": "Người dùng thích phim sci-fi của Christopher Nolan, đã xem qua Inception và Interstellar.",
                    "filter": {"status": "released", "genres": ["Science Fiction"], "release_year_min": 2020, "release_year_max": None},
                })
                mock_client.models.generate_content.return_value = mock_resp

                long_history = [
                    ai_main.ChatHistoryItem(role="user", text="Tìm phim Christopher Nolan"),
                    ai_main.ChatHistoryItem(role="assistant", text="Gợi ý 1", recommended_movie_ids=[501], recommended_movie_titles=["Inception"]),
                    ai_main.ChatHistoryItem(role="user", text="Phim nào nữa?"),
                    ai_main.ChatHistoryItem(role="assistant", text="Gợi ý 2", recommended_movie_ids=[502], recommended_movie_titles=["Interstellar"]),
                    ai_main.ChatHistoryItem(role="user", text="Hay lắm"),
                    ai_main.ChatHistoryItem(role="assistant", text="Cảm ơn bạn"),
                    ai_main.ChatHistoryItem(role="user", text="Gợi ý thêm phim sci-fi"),
                    ai_main.ChatHistoryItem(role="assistant", text="Gợi ý 3", recommended_movie_ids=[505], recommended_movie_titles=["Arrival"]),
                ]

                with patch.object(ai_main, "ai_client", mock_client):
                    res_gemini = ai_main.recommend_pipeline(
                        ai_main.RecommendRequest(
                            user_query="còn phim nào khác sau 2020 của Christopher Nolan không?",
                            top_k=5,
                            chat_history=long_history,
                            conversation_summary="Đang tìm phim sci-fi.",
                        )
                    )
                    sent_prompt = mock_client.models.generate_content.call_args.kwargs["contents"]
                    self.assertIn("<conversation_context>", sent_prompt)
                    self.assertIn("<older_turns_to_summarize>", sent_prompt)
                    self.assertIn("MovieLoom", sent_prompt)

                    self.assertEqual(res_gemini["status"], "success")
                    self.assertIn("Christopher Nolan", res_gemini["conversation_summary"])
                    gem_ids = [m["id"] for m in res_gemini["recommended_movies"]]
                    self.assertIn(503, gem_ids)
                    self.assertNotIn(501, gem_ids)
                    self.assertNotIn(502, gem_ids)
                    for m in res_gemini["recommended_movies"]:
                        self.assertLessEqual(m["final_ranking_score"], 1.0)
            finally:
                st_patcher.stop()
                env_patcher.stop()

    def test_rocchio_personalization_weights_exclusion_and_flag(self):
        """Kiem tra Rocchio profile vector: uu tien cum phim da thich, day xa phim dislike, loai phim da xem va gan co personalized."""
        with tempfile.TemporaryDirectory() as tmpdir:
            # Cum A (axis 0): Sci-Fi (id 601 da like, id 602 chua xem)
            # Cum B (axis 1): Horror (id 603 da dislike, id 604 chua xem)
            raw_vectors = np.array([
                [1.0, 0.0, 0.0, 0.0],
                [0.98, 0.20, 0.0, 0.0],
                [0.0, 1.0, 0.0, 0.0],
                [0.20, 0.98, 0.0, 0.0],
            ], dtype=np.float32)
            # Chuan hoa L2
            raw_vectors = raw_vectors / np.linalg.norm(raw_vectors, axis=1, keepdims=True)

            raw_metadata = [
                {
                    "id": 601,
                    "title": "Liked Sci-Fi",
                    "genres_text": "Science Fiction",
                    "release_date": "2020-01-01",
                    "popularity": 80.0,
                    "vote_average": 8.0,
                    "bayesian_rating": 0.8,
                    "status": "released",
                },
                {
                    "id": 602,
                    "title": "Unseen Sci-Fi Match",
                    "genres_text": "Science Fiction",
                    "release_date": "2022-01-01",
                    "popularity": 80.0,
                    "vote_average": 8.0,
                    "bayesian_rating": 0.8,
                    "status": "released",
                },
                {
                    "id": 603,
                    "title": "Disliked Horror",
                    "genres_text": "Horror",
                    "release_date": "2019-01-01",
                    "popularity": 80.0,
                    "vote_average": 8.0,
                    "bayesian_rating": 0.8,
                    "status": "released",
                },
                {
                    "id": 604,
                    "title": "Unseen Horror Movie",
                    "genres_text": "Horror",
                    "release_date": "2022-01-01",
                    "popularity": 80.0,
                    "vote_average": 8.0,
                    "bayesian_rating": 0.8,
                    "status": "released",
                },
            ]

            ai_main, _, env_patcher, st_patcher = _load_isolated_ai_main(tmpdir, raw_vectors, raw_metadata)
            try:
                # Khach vang lai -> personalized = False
                guest_res = ai_main.recommend_pipeline(
                    ai_main.RecommendRequest(user_query="gợi ý phim hay", top_k=2)
                )
                self.assertEqual(guest_res["status"], "success")
                self.assertFalse(guest_res["personalized"])

                # User da like 601 (Sci-Fi) va dislike 603 (Horror) -> personalized = True,
                # loai 601 & 603, va xep 602 (Sci-Fi) dung dau tren 604 (Horror)
                pers_res = ai_main.recommend_pipeline(
                    ai_main.RecommendRequest(
                        user_query="gợi ý phim hay",
                        top_k=2,
                        user_favorite_genres=["Science Fiction"],
                        user_history=[
                            ai_main.UserHistoryItem(movie_id=601, action="like"),
                            ai_main.UserHistoryItem(movie_id=603, action="dislike"),
                        ],
                    )
                )
                self.assertEqual(pers_res["status"], "success")
                self.assertTrue(pers_res["personalized"])
                returned_ids = [m["id"] for m in pers_res["recommended_movies"]]
                self.assertNotIn(601, returned_ids)
                self.assertNotIn(603, returned_ids)
                self.assertEqual(returned_ids[0], 602)
            finally:
                st_patcher.stop()
                env_patcher.stop()

    def test_true_rag_movie_qa_compare_hybrid_rrf_and_language_filter(self):
        """Kiem tra True RAG end-to-end: movie_qa, compare, hybrid_rrf va dong bo/loc original_language."""
        with tempfile.TemporaryDirectory() as tmpdir:
            dim = 8
            raw_vectors = np.ones((3, dim), dtype=np.float32) / np.sqrt(dim)
            raw_metadata = [
                {
                    "id": 701,
                    "title": "Inception",
                    "original_title": "Inception",
                    "genres_text": "Action Science Fiction",
                    "director": "Christopher Nolan",
                    "top_cast": "Leonardo DiCaprio, Marion Cotillard",
                    "overview": "Dream heist sci-fi thriller.",
                    "release_date": "2010-07-16",
                    "runtime": 148,
                    "popularity": 90.0,
                    "vote_average": 8.8,
                    "bayesian_rating": 0.9,
                    "status": "released",
                    "original_language": "en",
                },
                {
                    "id": 702,
                    "title": "Parasite",
                    "original_title": "기생충",
                    "genres_text": "Thriller Drama",
                    "director": "Bong Joon-ho",
                    "top_cast": "Song Kang-ho, Cho Yeo-jeong",
                    "overview": "Class satire thriller in Seoul.",
                    "release_date": "2019-05-30",
                    "runtime": 132,
                    "popularity": 88.0,
                    "vote_average": 8.5,
                    "bayesian_rating": 0.87,
                    "status": "released",
                    "original_language": "ko",
                },
                {
                    "id": 703,
                    "title": "Spirited Away",
                    "original_title": "千と千尋の神隠し",
                    "genres_text": "Animation Fantasy",
                    "director": "Hayao Miyazaki",
                    "top_cast": "Rumi Hiiragi",
                    "overview": "Magical spirit world adventure.",
                    "release_date": "2001-07-20",
                    "runtime": 125,
                    "popularity": 85.0,
                    "vote_average": 8.6,
                    "bayesian_rating": 0.88,
                    "status": "released",
                    "original_language": "ja",
                },
            ]

            ai_main, _, env_patcher, st_patcher = _load_isolated_ai_main(
                tmpdir, raw_vectors, raw_metadata, internal_secret="rag-secret"
            )
            try:
                # 1. Che do MOVIE_QA (truy xuat exact metadata tu lich su)
                qa_res = ai_main.recommend_pipeline(
                    ai_main.RecommendRequest(
                        user_query="Phim thứ 2 ai đóng chính?",
                        top_k=3,
                        chat_history=[
                            ai_main.ChatHistoryItem(
                                role="assistant",
                                text="Gợi ý cho bạn:",
                                recommended_movie_ids=[701, 702],
                                recommended_movie_titles=["Inception", "Parasite"],
                            )
                        ],
                    )
                )
                self.assertEqual(qa_res["status"], "success")
                self.assertEqual(qa_res["rag_mode"], "movie_qa")
                self.assertEqual(qa_res["retrieval_method"], "exact_metadata")
                self.assertTrue(qa_res["grounded"])
                self.assertEqual([m["id"] for m in qa_res["recommended_movies"]], [702])
                self.assertIn("Song Kang-ho", qa_res["ai_explanation"])

                # 2. Che do COMPARE (so sanh 2 phim trong lich su)
                cmp_res = ai_main.recommend_pipeline(
                    ai_main.RecommendRequest(
                        user_query="So sánh phim 1 & 2",
                        top_k=3,
                        chat_history=[
                            ai_main.ChatHistoryItem(
                                role="assistant",
                                text="Gợi ý cho bạn:",
                                recommended_movie_ids=[701, 702],
                                recommended_movie_titles=["Inception", "Parasite"],
                            )
                        ],
                    )
                )
                self.assertEqual(cmp_res["rag_mode"], "compare")
                self.assertEqual(cmp_res["retrieval_method"], "exact_metadata")
                self.assertTrue(cmp_res["grounded"])
                self.assertEqual([m["id"] for m in cmp_res["recommended_movies"]], [701, 702])
                self.assertIn("148 phút", cmp_res["ai_explanation"])
                self.assertIn("132 phút", cmp_res["ai_explanation"])

                # 3. Loc theo ngon ngu tu dong (phim Han Quoc -> original_language='ko') + Hybrid RRF
                ko_res = ai_main.recommend_pipeline(
                    ai_main.RecommendRequest(user_query="phim kinh dị Hàn Quốc Bong Joon-ho", top_k=3)
                )
                self.assertEqual(ko_res["retrieval_method"], "hybrid_rrf")
                self.assertTrue(ko_res["grounded"])
                self.assertEqual([m["id"] for m in ko_res["recommended_movies"]], [702])

                # 4. Sync phim moi co original_language va original_title -> tu cap nhat lexical_index
                with patch.object(ai_main, "notify_recommend_service_reload"):
                    ai_main.sync_movies_batch(
                        [
                            ai_main.MovieSyncItem(
                                id=704,
                                title="Mai",
                                original_title="Mai",
                                genres_text="Romance Drama",
                                director="Tran Thanh",
                                overview="Vietnamese romantic drama in Saigon.",
                                release_date="2024-02-10",
                                status="released",
                                original_language="vi",
                            )
                        ],
                        x_internal_secret="rag-secret",
                    )
                vi_res = ai_main.recommend_pipeline(
                    ai_main.RecommendRequest(user_query="phim Việt Nam Tran Thanh", top_k=3)
                )
                self.assertEqual([m["id"] for m in vi_res["recommended_movies"]], [704])
            finally:
                st_patcher.stop()
                env_patcher.stop()

    def test_internal_review_moderation_endpoint(self):
        """Kiem tra /internal/reviews/moderate: an khoi OpenAPI, bao ve secret, APPROVED/REJECTED va fallback PENDING."""
        with tempfile.TemporaryDirectory() as tmpdir:
            dim = 8
            raw_vectors = np.ones((2, dim), dtype=np.float32) / np.sqrt(dim)
            raw_metadata = [
                {
                    "id": 550,
                    "title": "Casino Royale",
                    "popularity": 80.0,
                    "vote_average": 8.0,
                    "genres_text": "Action Thriller",
                    "release_date": "2006-11-14",
                },
                {
                    "id": 551,
                    "title": "Inception",
                    "popularity": 90.0,
                    "vote_average": 8.8,
                    "genres_text": "Action Science Fiction",
                    "release_date": "2010-07-16",
                },
            ]

            ai_main, _, env_patcher, st_patcher = _load_isolated_ai_main(
                tmpdir, raw_vectors, raw_metadata, internal_secret="mod-secret"
            )
            try:
                registered_routes = {getattr(r, "path", None) for r in ai_main.app.routes}
                self.assertIn("/internal/reviews/moderate", registered_routes)
                openapi_paths = set(ai_main.app.openapi()["paths"].keys())
                self.assertNotIn("/internal/reviews/moderate", openapi_paths)

                # 1. Chan 403 neu sai hoac thieu X-Internal-Secret
                with self.assertRaises(HTTPException) as ctx:
                    ai_main.moderate_movie_review(
                        ai_main.ReviewModerationRequest(movie_id=550, comment="Phim rất hay"),
                        x_internal_secret="wrong-secret",
                    )
                self.assertEqual(ctx.exception.status_code, 403)

                # 2. Khi ai_client = None (khong co GEMINI_API_KEY) -> fallback PENDING an toan
                no_key_res = ai_main.moderate_movie_review(
                    ai_main.ReviewModerationRequest(movie_id=550, comment="Phim hay quá"),
                    x_internal_secret="mod-secret",
                )
                self.assertEqual(no_key_res.status, "PENDING")
                self.assertIsNone(no_key_res.reason)
                self.assertEqual(no_key_res.source, "fallback")

                # 3. Mock Gemini tra APPROVED (co kem ngu canh ten phim Casino Royale)
                fake_client = MagicMock()
                captured_prompts = []

                def fake_generate(model, contents, config):
                    captured_prompts.append(contents)
                    resp = MagicMock()
                    if "cố tình xúc phạm nặng nề" in contents:
                        resp.text = json.dumps({
                            "status": "REJECTED",
                            "reason": "Nhận xét chứa ngôn từ công kích cá nhân không phù hợp.",
                        })
                    else:
                        resp.text = json.dumps({"status": "APPROVED", "reason": None})
                    return resp

                fake_client.models.generate_content.side_effect = fake_generate
                ai_main.ai_client = fake_client

                ok_res = ai_main.moderate_movie_review(
                    ai_main.ReviewModerationRequest(
                        movie_id=550,
                        comment="Cảnh đấu trí trong sòng bạc casino rất kịch tính!",
                    ),
                    x_internal_secret="mod-secret",
                )
                self.assertEqual(ok_res.status, "APPROVED")
                self.assertIsNone(ok_res.reason)
                self.assertEqual(ok_res.source, "gemini")
                self.assertIn("Casino Royale", captured_prompts[-1])

                # 4. Mock Gemini tra REJECTED kem ly do
                rej_res = ai_main.moderate_movie_review(
                    ai_main.ReviewModerationRequest(
                        movie_id=551,
                        comment="Bình luận cố tình xúc phạm nặng nề người xem khác",
                    ),
                    x_internal_secret="mod-secret",
                )
                self.assertEqual(rej_res.status, "REJECTED")
                self.assertEqual(rej_res.reason, "Nhận xét chứa ngôn từ công kích cá nhân không phù hợp.")
                self.assertEqual(rej_res.source, "gemini")

                # 5. Mock Gemini nem loi quota 429 -> fallback PENDING
                fake_client.models.generate_content.side_effect = RuntimeError("429 Resource Exhausted")
                err_res = ai_main.moderate_movie_review(
                    ai_main.ReviewModerationRequest(movie_id=551, comment="Một bộ phim ấn tượng"),
                    x_internal_secret="mod-secret",
                )
                self.assertEqual(err_res.status, "PENDING")
                self.assertIsNone(err_res.reason)
                self.assertEqual(err_res.source, "fallback")
            finally:
                st_patcher.stop()
                env_patcher.stop()


if __name__ == "__main__":
    unittest.main(verbosity=2)
