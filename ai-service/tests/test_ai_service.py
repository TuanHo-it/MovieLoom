"""
ai-service/tests/test_ai_service.py
Bộ kiểm thử độc lập cho AI Service (Port 8000) sau khi tách R2:
1. AI Core Health Check (/api/v1/health)
2. Gemini Chatbot & Natural Language Movie Search (/api/v1/recommend)
3. Semantic Search bằng SentenceTransformer & FAISS
4. Movie Sync (/api/v1/movies/sync) ghi nguyên tử và thông báo reload cho recommend-service
5. Cô lập kiến trúc: Không import recommend-service, không chứa logic CB/CF/Hybrid trùng lặp
"""

import inspect
import os
import pickle
import sys
import tempfile
import unittest
from unittest.mock import MagicMock, patch

import numpy as np

AI_SERVICE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if AI_SERVICE_DIR not in sys.path:
    sys.path.insert(0, AI_SERVICE_DIR)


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
        """Khởi tạo AI Core với mock artifacts và kiểm tra các routes độc lập."""
        with tempfile.TemporaryDirectory() as tmpdir:
            dim = 8
            vectors_path = os.path.join(tmpdir, "movie_vectors.npy")
            meta_path = os.path.join(tmpdir, "movies_metadata.pkl")
            faiss_path = os.path.join(tmpdir, "faiss_index.bin")

            raw_vectors = np.ones((5, dim), dtype=np.float32) / np.sqrt(dim)
            raw_metadata = [
                {"id": 101 + i, "title": f"Movie {i}", "popularity": 50.0, "vote_average": 8.0, "genres_text": "Action"}
                for i in range(5)
            ]

            np.save(vectors_path, raw_vectors)
            with open(meta_path, "wb") as f:
                pickle.dump({"global_max_popularity": 100.0, "movies": raw_metadata}, f)

            mock_index = MagicMock()
            mock_index.ntotal = 5

            def fake_add(new_vecs):
                mock_index.ntotal += len(new_vecs)

            mock_index.add.side_effect = fake_add

            def fake_search(q_vec, k):
                scores = np.dot(raw_vectors, q_vec.reshape(-1))
                order = np.argsort(-scores)[:k]
                dists = np.array([[float(scores[i]) for i in order]], dtype=np.float32)
                idxs = np.array([[int(i) for i in order]], dtype=np.int64)
                return dists, idxs

            mock_index.search.side_effect = fake_search

            mock_st = MagicMock()
            mock_st.encode.return_value = np.ones((1, dim), dtype=np.float32) / np.sqrt(dim)

            with patch.dict(
                os.environ,
                {
                    "EMBEDDINGS_DIR": tmpdir,
                    "FAISS_INDEX_PATH": faiss_path,
                    "METADATA_PATH": meta_path,
                    "VECTORS_PATH": vectors_path,
                    "GEMINI_API_KEY": "",
                    "RECOMMEND_SERVICE_URL": "http://127.0.0.1:8001",
                },
            ), patch("sentence_transformers.SentenceTransformer", return_value=mock_st), patch(
                "faiss.read_index", return_value=mock_index
            ), patch("faiss.write_index"):
                if "main" in sys.modules:
                    del sys.modules["main"]
                import main as ai_main

                route_paths = set(ai_main.app.openapi()["paths"].keys())
                self.assertIn("/api/v1/health", route_paths)
                self.assertIn("/api/v1/recommend", route_paths)
                self.assertIn("/api/v1/movies/sync", route_paths)

                # Xác nhận các route gợi ý CB/CF/Hybrid đã được gỡ bỏ khỏi ai-service
                self.assertNotIn("/api/v1/recommend/similar/{movie_id}", route_paths)
                self.assertNotIn("/api/v1/recommend/hybrid", route_paths)
                self.assertNotIn("/api/v1/cf/recommend", route_paths)

                # Health check
                health = ai_main.health_check()
                self.assertEqual(health["status"], "ok")
                self.assertEqual(health["movies_loaded"], 5)

                # Kiểm tra Movie Sync và ghi nguyên tử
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
                            )
                        ]
                    )
                    self.assertEqual(sync_res["status"], "success")
                    self.assertEqual(sync_res["added_count"], 1)
                    self.assertEqual(ai_main.movie_vectors.shape[0], 6)
                    self.assertIn(106, ai_main.id_to_idx)
                    mock_notify.assert_called_once()

                # Kiểm tra fallback NLP search khi không có Gemini API key
                rec_req = ai_main.RecommendRequest(
                    user_query="phim hành động kịch tính",
                    user_mood="vui vẻ",
                    top_k=2,
                )
                rec_res = ai_main.recommend_pipeline(rec_req)
                self.assertIn("recommended_movies", rec_res)
                self.assertLessEqual(len(rec_res["recommended_movies"]), 2)


if __name__ == "__main__":
    unittest.main(verbosity=2)
