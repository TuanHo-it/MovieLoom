"""
recommend-service/tests/test_integration_r2_2.py
Bộ kiểm thử tích hợp Microservices (R2.2 Integration Verification):
- Task 1: Xác minh Docker Compose cấu hình và volumes.
- Task 3: Xác minh Gateway Routing Matrix và predicates.
- Task 4 & 5: Kiểm tra toàn diện 5 luồng End-to-End A-E và tính tương thích API.
"""

import ast
import os
import pickle
import sys
import tempfile
import unittest
from unittest.mock import MagicMock, patch

import numpy as np
import yaml
from fastapi.testclient import TestClient

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
REC_DIR = os.path.join(ROOT_DIR, "recommend-service")
AI_DIR = os.path.join(ROOT_DIR, "ai-service")

if REC_DIR not in sys.path:
    sys.path.insert(0, REC_DIR)

import collaborative
import content_based
import hybrid
import main as rec_main


def create_fixture_metadata_and_vectors(dim: int = 8):
    vectors = np.array(
        [
            [1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0][:dim],
            [1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0][:dim],
            [0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0][:dim],
            [0.6, 0.8, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0][:dim],
            [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0][:dim],
        ],
        dtype=np.float32,
    )
    metadata = [
        {
            "id": 101,
            "title": "Action Alpha",
            "genres_text": "Action SciFi",
            "director": "Christopher Nolan",
            "top_cast": "Actor A",
            "overview": "Sci-fi action",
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
            "overview": "Empty vector",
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
    return vectors, metadata


class TestDockerComposeAndGatewayConfiguration(unittest.TestCase):
    def test_docker_compose_services_ports_and_volumes(self):
        """TASK 1: Kiểm tra docker-compose.yml xác nhận port, volume (:ro) và không còn ai-cf-service."""
        compose_path = os.path.join(ROOT_DIR, "docker-compose.yml")
        self.assertTrue(os.path.exists(compose_path))

        with open(compose_path, "r", encoding="utf-8") as f:
            cfg = yaml.safe_load(f)

        services = cfg.get("services", {})
        self.assertIn("ai-core-service", services)
        self.assertIn("recommend-service", services)
        self.assertNotIn("ai-cf-service", services, "Không được giữ container ai-cf-service cũ")

        # 1. Ports
        ai_ports = services["ai-core-service"].get("ports", [])
        self.assertTrue(any("8000:8000" in p or p == 8000 for p in ai_ports))

        rec_ports = services["recommend-service"].get("ports", [])
        self.assertTrue(any("8001:8001" in p or p == 8001 for p in rec_ports))

        # 2. Volumes
        rec_vols = services["recommend-service"].get("volumes", [])
        has_ro_vol = any(":ro" in v for v in rec_vols)
        self.assertTrue(has_ro_vol, "recommend-service bắt buộc mount volume embeddings dạng read-only (:ro)")

        # 3. Downstream Service URLs
        movie_env = services["movie-service"].get("environment", [])
        movie_env_str = str(movie_env)
        self.assertIn("AI_SIMILAR_URL=http://recommend-service:8001/api/v1/recommend/similar", movie_env_str)
        self.assertIn("AI_HYBRID_URL=http://recommend-service:8001/api/v1/recommend/hybrid", movie_env_str)
        self.assertIn("AI_CF_URL=http://recommend-service:8001/api/v1/cf/recommend", movie_env_str)
        self.assertIn("AI_CF_REFRESH_URL=http://recommend-service:8001/api/v1/cf/refresh", movie_env_str)
        self.assertIn("AI_RECOMMEND_URL=http://ai-core-service:8000/api/v1/recommend", movie_env_str)
        self.assertIn("AI_SYNC_URL=http://ai-core-service:8000/api/v1/movies/sync", movie_env_str)

    def test_gateway_routing_matrix_and_predicates(self):
        """TASK 3: Kiểm tra Spring Cloud Gateway routes, phân định rõ ràng giữa AI Core và Recommend."""
        gateway_yml = os.path.join(ROOT_DIR, "gateway-service", "src", "main", "resources", "application.yml")
        self.assertTrue(os.path.exists(gateway_yml))

        with open(gateway_yml, "r", encoding="utf-8") as f:
            gcfg = yaml.safe_load(f)

        routes = gcfg.get("spring", {}).get("cloud", {}).get("gateway", {}).get("routes", [])
        route_map = {r["id"]: r for r in routes}

        # 1. Chatbot NLP route -> ai-core-service (Method=POST, Path=/api/v1/recommend)
        self.assertIn("ai-service-recommend-chat", route_map)
        chat_route = route_map["ai-service-recommend-chat"]
        self.assertIn("${services.ai-core.url:http://localhost:8000}", chat_route["uri"])
        self.assertIn("Method=POST", chat_route["predicates"])
        self.assertIn("Path=/api/v1/recommend", chat_route["predicates"])

        # 2. Movie Sync route -> ai-core-service (Method=POST)
        self.assertIn("ai-service-movies-sync", route_map)
        sync_route = route_map["ai-service-movies-sync"]
        self.assertIn("${services.ai-core.url:http://localhost:8000}", sync_route["uri"])
        self.assertIn("Method=POST", sync_route["predicates"])

        # 3. Recommend Service direct routes (Similar, Hybrid, CF) -> recommend-service
        self.assertIn("recommend-service-direct", route_map)
        rec_route = route_map["recommend-service-direct"]
        self.assertIn("recommend.url", rec_route["uri"])
        rec_preds = " ".join(rec_route["predicates"])
        self.assertIn("/api/v1/recommend/similar/**", rec_preds)
        self.assertIn("/api/v1/recommend/hybrid", rec_preds)
        self.assertIn("/api/v1/cf", rec_preds)

        # 4. Service Downstream URL mapping
        services_map = gcfg.get("services", {})
        self.assertIn("ai-core", services_map)
        self.assertIn("recommend", services_map)
        self.assertEqual(services_map["ai-core"]["url"], "${AI_CORE_URL:http://localhost:8000}")
        self.assertEqual(services_map["recommend"]["url"], "${RECOMMEND_SERVICE_URL:http://localhost:8001}")


class TestEndToEndMicroservicesFlows(unittest.TestCase):
    def setUp(self):
        self.vectors, self.metadata = create_fixture_metadata_and_vectors()
        hybrid.set_hybrid_context(
            faiss_index=None,
            movie_vectors=self.vectors,
            movies_metadata=self.metadata,
            id_to_idx={int(m["id"]): i for i, m in enumerate(self.metadata)},
            global_max_pop=100.0,
        )
        collaborative.set_cache_data(
            {
                1: {101: 9.0, 102: 8.5},
                2: {101: 8.0, 102: 8.5, 103: 9.0, 104: 3.0},
                3: {101: 8.5, 102: 8.0, 103: 9.5, 104: 2.0},
            }
        )
        self.client = TestClient(rec_main.app)

    def test_flow_b_content_based_similar_movies_and_contract(self):
        """Luồng B & Task 5: Content-Based Similar Movies bảo toàn 100% JSON fields."""
        resp = self.client.get("/api/v1/recommend/similar/101?top_k=2")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["status"], "success")
        self.assertEqual(data["target_movie_id"], 101)

        # Xác nhận các trường cũ (target_title, total_candidates) và alias mới
        self.assertEqual(data["target_title"], "Action Alpha")
        self.assertEqual(data["target_movie_title"], "Action Alpha")
        self.assertEqual(data["total_candidates"], 2)
        self.assertEqual(data["total_results"], 2)

        # Metadata trong similar_movies
        self.assertEqual(len(data["similar_movies"]), 2)
        top1 = data["similar_movies"][0]
        self.assertEqual(top1["id"], 102)
        self.assertAlmostEqual(top1["similarity_score"], 1.0, places=4)
        for key in ["director", "top_cast", "overview", "vote_average", "popularity", "final_ranking_score"]:
            self.assertIn(key, top1)

        # Edge cases: Movie không tồn tại -> 404
        resp_404 = self.client.get("/api/v1/recommend/similar/99999?top_k=2")
        self.assertEqual(resp_404.status_code, 404)
        self.assertIn("Không tìm thấy", resp_404.json()["detail"])

    def test_flow_c_collaborative_filtering(self):
        """Luồng C & Task 5: Item-Based Collaborative Filtering và bảo mật làm mới cache."""
        # 1. CF Recommendation
        resp = self.client.post("/api/v1/cf/recommend", json={"user_id": 1, "top_k": 5})
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["algorithm"], "item-based-collaborative-filtering")
        self.assertEqual(data["user_id"], 1)
        self.assertEqual(len(data["recommendations"]), 1)
        rec = data["recommendations"][0]
        self.assertEqual(rec["movie_id"], 103)
        self.assertGreater(rec["predicted_score"], 8.0)
        self.assertEqual(rec["similarity_support"], 2)

        # 2. CF Cold-Start (user chưa đánh giá) -> trả về mảng rỗng, không ném 500
        resp_cold = self.client.post("/api/v1/cf/recommend", json={"user_id": 99999, "top_k": 5})
        self.assertEqual(resp_cold.status_code, 200)
        self.assertEqual(resp_cold.json()["recommendations"], [])

        # 3. CF Refresh bảo mật Fail-Closed
        with patch.object(collaborative, "INTERNAL_SECRET", "super-secret-key"):
            # Không header -> 403
            self.assertEqual(self.client.post("/api/v1/cf/refresh").status_code, 403)
            # Sai token -> 403
            self.assertEqual(self.client.post("/api/v1/cf/refresh", headers={"x-internal-secret": "wrong"}).status_code, 403)
            # Đúng token -> 200
            with patch.object(collaborative, "load_data_from_db", return_value=True):
                r_ok = self.client.post("/api/v1/cf/refresh", headers={"x-internal-secret": "super-secret-key"})
                self.assertEqual(r_ok.status_code, 200)
                self.assertEqual(r_ok.json()["status"], "success")

    def test_flow_d_hybrid_recommendation(self):
        """Luồng D & Task 5: Hybrid Recommendation kết hợp CB + CF + Booking Boost."""
        with patch.object(hybrid, "get_user_ratings_from_db", return_value={101: 9.0}), patch.object(
            hybrid, "get_user_bookings_from_db", return_value=([], set(), set())
        ):
            resp = self.client.get("/api/v1/recommend/hybrid/1?top_k=3")
            self.assertEqual(resp.status_code, 200)
            data = resp.json()
            self.assertEqual(data["status"], "success")
            self.assertEqual(data["user_id"], 1)
            self.assertEqual(data["algorithm"], "weighted_adaptive_hybrid")
            self.assertIn("applied_alpha", data)
            self.assertGreater(len(data["recommendations"]), 0)
            rec1 = data["recommendations"][0]
            self.assertIn("final_score", rec1)
            self.assertIn("cb_score", rec1)
            self.assertIn("cf_predicted_score", rec1)

    def test_flow_e_movie_sync_atomic_write_and_reload(self):
        """Luồng E: Movie Sync từ AI Service cập nhật file nguyên tử và notify Recommend Service reload."""
        with tempfile.TemporaryDirectory() as tmpdir:
            v_path = os.path.join(tmpdir, "movie_vectors.npy")
            m_path = os.path.join(tmpdir, "movies_metadata.pkl")
            f_path = os.path.join(tmpdir, "faiss_index.bin")

            np.save(v_path, self.vectors)
            with open(m_path, "wb") as f:
                pickle.dump({"global_max_popularity": 100.0, "movies": self.metadata}, f)

            with patch.object(rec_main, "EMBEDDINGS_DIR", tmpdir), patch.object(
                rec_main, "VECTORS_PATH", v_path
            ), patch.object(rec_main, "METADATA_PATH", m_path), patch.object(
                rec_main, "FAISS_PATH", f_path
            ), patch.object(
                collaborative, "INTERNAL_SECRET", "test-secret"
            ):
                # 1. Ban đầu có 5 phim
                ctx_before = content_based.get_context()
                self.assertEqual(ctx_before.total_movies, 5)

                # 2. Giả lập AI Service ghi nguyên tử thêm phim thứ 6 (ID 106)
                new_vec = np.array([[1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0]], dtype=np.float32)
                updated_vectors = np.vstack([self.vectors, new_vec])
                updated_metadata = list(self.metadata) + [
                    {
                        "id": 106,
                        "title": "Newly Added Film 106",
                        "genres_text": "Action SciFi",
                        "director": "Nolan",
                        "popularity": 95.0,
                        "vote_average": 9.0,
                        "bayesian_rating": 0.90,
                        "release_date": "2025-01-01",
                        "status": "released",
                    }
                ]

                # Ghi nguyên tử bằng file tạm + replace
                tmp_v = f"{v_path}.tmp.npy"
                np.save(tmp_v, updated_vectors)
                os.replace(tmp_v, v_path)

                tmp_m = f"{m_path}.tmp"
                with open(tmp_m, "wb") as f:
                    pickle.dump({"global_max_popularity": 100.0, "movies": updated_metadata}, f)
                os.replace(tmp_m, m_path)

                # 3. AI Service gọi reload endpoint sang Recommend Service
                reload_resp = self.client.post("/api/v1/recommend/sync/reload", headers={"x-internal-secret": "test-secret"})
                self.assertEqual(reload_resp.status_code, 200)
                self.assertEqual(reload_resp.json()["total_movies"], 6)

                # 4. Recommend Service ngay lập tức tìm thấy phim mới mà không restart process
                sim_res = self.client.get("/api/v1/recommend/similar/106?top_k=2")
                self.assertEqual(sim_res.status_code, 200)
                self.assertEqual(sim_res.json()["target_movie_id"], 106)
                self.assertEqual(sim_res.json()["target_title"], "Newly Added Film 106")


if __name__ == "__main__":
    unittest.main(verbosity=2)
