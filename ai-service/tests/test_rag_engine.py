"""Bộ kiểm thử cho RAG Engine (Lexical BM25, Hybrid RRF, Exact Metadata Retrieval và Grounded Generation)."""

import os
import sys
import unittest
from unittest.mock import MagicMock

AI_SERVICE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if AI_SERVICE_DIR not in sys.path:
    sys.path.insert(0, AI_SERVICE_DIR)

from context_manager import ContextManager  # noqa: E402
from rag_engine import (  # noqa: E402
    LexicalBM25Index,
    QueryMode,
    build_grounded_context,
    detect_fallback_query_mode,
    detect_language_filter,
    detect_quality_intent,
    extract_requested_count,
    generate_grounded_reply,
    is_generic_quality_query,
    reciprocal_rank_fusion,
    resolve_target_movie_indices,
    synthesize_local_grounded_reply,
)


class TestRagEngine(unittest.TestCase):
    def setUp(self):
        self.movies = [
            {
                "id": 101,
                "title": "Inception",
                "original_title": "Inception",
                "genres_text": "Action Science Fiction Thriller",
                "director": "Christopher Nolan",
                "top_cast": "Leonardo DiCaprio, Joseph Gordon-Levitt",
                "overview": "A thief who steals corporate secrets through dream-sharing technology.",
                "release_date": "2010-07-16",
                "runtime": 148,
                "vote_average": 8.8,
                "status": "released",
                "original_language": "en",
            },
            {
                "id": 102,
                "title": "Parasite",
                "original_title": "기생충",
                "genres_text": "Comedy Thriller Drama",
                "director": "Bong Joon-ho",
                "top_cast": "Song Kang-ho, Lee Sun-kyun",
                "overview": "Greed and class discrimination threaten a newly formed symbiotic relationship.",
                "release_date": "2019-05-30",
                "runtime": 132,
                "vote_average": 8.5,
                "status": "released",
                "original_language": "ko",
            },
            {
                "id": 103,
                "title": "Spirited Away",
                "original_title": "千と千尋の神隠し",
                "genres_text": "Animation Family Fantasy",
                "director": "Hayao Miyazaki",
                "top_cast": "Rumi Hiiragi, Miyu Irino",
                "overview": "A young girl enters a magical spirit world to save her parents.",
                "release_date": "2001-07-20",
                "runtime": 125,
                "vote_average": 8.6,
                "status": "released",
                "original_language": "ja",
            },
        ]
        self.id_to_idx = {m["id"]: i for i, m in enumerate(self.movies)}
        self.title_to_idx = {m["title"].lower(): i for i, m in enumerate(self.movies)}
        self.title_list = [m["title"] for m in self.movies]
        self.cm = ContextManager()

    def test_lexical_bm25_and_hybrid_rrf(self):
        bm25 = LexicalBM25Index(self.movies)
        hits = bm25.search("Bong Joon-ho Song Kang-ho Parasite", top_k=5)
        self.assertTrue(len(hits) >= 1)
        self.assertEqual(hits[0][0], 1)  # Parasite o index 1

        # Gia lap dense xep 0 -> 2 -> 1, nhung lexical xep 1 dung dau
        merged, scores = reciprocal_rank_fusion([0, 2, 1], hits)
        self.assertIn(1, merged)
        self.assertGreater(scores[1], scores[2])
        for sc in scores.values():
            self.assertLessEqual(sc, 1.0)
            self.assertGreater(sc, 0.0)

    def test_detect_mode_and_language(self):
        ctx = self.cm.build_context([
            {
                "role": "assistant",
                "text": "Gợi ý",
                "recommendedMovieIds": [101, 102],
                "recommendedMovieTitles": ["Inception", "Parasite"],
            }
        ])
        self.assertEqual(detect_fallback_query_mode("So sánh phim 1 & 2", ctx, self.cm), QueryMode.COMPARE)
        self.assertEqual(detect_fallback_query_mode("Phim nào ngắn hơn?", ctx, self.cm), QueryMode.COMPARE)
        self.assertEqual(detect_fallback_query_mode("Phim đầu tiên nói về gì?", ctx, self.cm), QueryMode.MOVIE_QA)
        self.assertEqual(detect_fallback_query_mode("Ai đóng chính phim thứ 2?", ctx, self.cm), QueryMode.MOVIE_QA)
        self.assertEqual(detect_fallback_query_mode("Phim giống phim đầu tiên", ctx, self.cm), QueryMode.RECOMMEND)

        self.assertEqual(detect_language_filter("phim kinh dị Hàn Quốc"), "ko")
        self.assertEqual(detect_language_filter("hoạt hình Nhật Bản"), "ja")
        self.assertIsNone(detect_language_filter("phim hành động gay cấn"))

    def test_resolve_target_movies_and_grounded_synthesis(self):
        ctx = self.cm.build_context([
            {
                "role": "assistant",
                "text": "Gợi ý",
                "recommendedMovieIds": [101, 102],
                "recommendedMovieTitles": ["Inception", "Parasite"],
            }
        ])
        compare_indices = resolve_target_movie_indices(
            query="So sánh phim 1 và 2",
            mode=QueryMode.COMPARE,
            managed_ctx=ctx,
            context_manager=self.cm,
            extracted_movie_title=None,
            target_movie_titles=[],
            movies_metadata=self.movies,
            id_to_idx=self.id_to_idx,
            title_to_idx=self.title_to_idx,
            movie_title_list=self.title_list,
        )
        self.assertEqual(compare_indices, [0, 1])

        grounded_xml = build_grounded_context([self.movies[0], self.movies[1]])
        self.assertIn("<retrieved_movies>", grounded_xml)
        self.assertIn("Inception", grounded_xml)
        self.assertIn("148 phút", grounded_xml)
        self.assertIn("Bong Joon-ho", grounded_xml)

        local_compare = synthesize_local_grounded_reply("So sánh phim 1 và 2", QueryMode.COMPARE, [self.movies[0], self.movies[1]])
        self.assertIn("Inception", local_compare)
        self.assertIn("Parasite", local_compare)
        self.assertIn("8.8/10", local_compare)
        self.assertIn("132 phút", local_compare)

        local_qa = synthesize_local_grounded_reply("Ai đóng chính phim thứ 2?", QueryMode.MOVIE_QA, [self.movies[1]])
        self.assertIn("Song Kang-ho", local_qa)

    def test_generate_grounded_reply_uses_gemini_and_falls_back_safely(self):
        mock_client = MagicMock()
        ok_resp = MagicMock()
        ok_resp.text = "**Inception** có điểm 8.8/10 và thời lượng 148 phút, dài hơn **Parasite** (132 phút)."
        mock_client.models.generate_content.return_value = ok_resp

        reply, used_llm = generate_grounded_reply(
            ai_client=mock_client,
            query="So sánh phim 1 và 2",
            mood="Tò mò",
            mode=QueryMode.COMPARE,
            movies=[self.movies[0], self.movies[1]],
        )
        self.assertTrue(used_llm)
        self.assertIn("Inception", reply)
        sent_prompt = mock_client.models.generate_content.call_args.kwargs["contents"]
        self.assertIn("<retrieved_movies>", sent_prompt)
        self.assertIn("STRICT GROUNDING", sent_prompt)

        # Fallback khi Gemini gap loi 429/timeout -> van tra loi chinh xac tu metadata
        mock_client.models.generate_content.side_effect = RuntimeError("429 quota exceeded")
        fb_reply, fb_used_llm = generate_grounded_reply(
            ai_client=mock_client,
            query="So sánh phim 1 và 2",
            mood="Tò mò",
            mode=QueryMode.COMPARE,
            movies=[self.movies[0], self.movies[1]],
        )
        self.assertFalse(fb_used_llm)
        self.assertIn("Inception", fb_reply)
        self.assertIn("Parasite", fb_reply)

    def test_stopwords_count_and_quality_intent(self):
        # Stopwords tieng Anh phai chan nhieu ten phim kieu "The Watch" khi query la "one good movie to watch"
        noisy_movies = list(self.movies) + [
            {
                "id": 999,
                "title": "The Watch",
                "original_title": "The Watch",
                "genres_text": "Comedy",
                "director": "Akiva Schaffer",
                "top_cast": "Ben Stiller",
                "overview": "A suburban neighborhood watch group.",
            }
        ]
        bm25 = LexicalBM25Index(noisy_movies)
        self.assertEqual(bm25.search("one good movie to watch"), [])
        self.assertEqual(bm25.search("1 phim hay duy nhất"), [])

        # Trich xuat so luong phim yeu cau
        self.assertEqual(extract_requested_count("1 phim hay duy nhất"), 1)
        self.assertEqual(extract_requested_count("Chỉ một bộ phim duy nhất thôi"), 1)
        self.assertEqual(extract_requested_count("Gợi ý 2 phim khoa học viễn tưởng"), 2)
        self.assertEqual(extract_requested_count("Top 5 phim kinh dị"), 5)
        self.assertIsNone(extract_requested_count("Mình muốn xem một bộ phim thú vị tối nay"))
        self.assertIsNone(extract_requested_count("So sánh phim 1 và phim 2"))

        # Phat hien yeu cau phim chat luong cao & cau hoi chung chung
        strong, min_r = detect_quality_intent("1 phim hay duy nhất")
        self.assertTrue(strong)
        self.assertGreaterEqual(min_r, 7.5)
        self.assertTrue(is_generic_quality_query("1 phim hay duy nhất", "one good movie to watch", [], None, False, None, "released"))
        self.assertFalse(is_generic_quality_query("Phim hành động hay", "action", ["Action"], None, False, None, "released"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
