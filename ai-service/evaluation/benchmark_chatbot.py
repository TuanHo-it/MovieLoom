"""Benchmark Tự Động Đánh Giá Chatbot AI MovieLoom (5 Tầng Chuẩn).

Hỗ trợ 2 chế độ chạy:
  1. inprocess (mặc định): Nạp trực tiếp `ai-service/main.py` với FAISS + BM25 + 4.840 phim thật.
     - Thêm `--disable-gemini` để chạy deterministic offline (nhanh, miễn phí quota, chạy được trong CI).
     - Thêm `--compare-baseline` để so sánh trực tiếp A/B giữa Baseline (trước nâng cấp) vs Upgraded.
  2. live: Gọi HTTP trực tiếp tới `ai-core-service` đang chạy (vd: `--mode live --base-url http://localhost:8000`).

Tùy chọn `--llm-judge` kích hoạt chấm điểm LLM-as-a-Judge (G-Eval thang 1-5) bằng Gemini
cho 3 tiêu chí: Faithfulness (chống ảo giác), Answer Relevance, và Helpfulness/Naturalness.

Ví dụ chạy:
  python ai-service/evaluation/benchmark_chatbot.py --disable-gemini --compare-baseline
  python ai-service/evaluation/benchmark_chatbot.py --mode live --base-url http://localhost:8000 --llm-judge
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
import sys
import time
import urllib.error
import urllib.request
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple

import numpy as np

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

EVAL_DIR = Path(__file__).resolve().parent
AI_SERVICE_DIR = EVAL_DIR.parent
DEFAULT_DATASET_PATH = EVAL_DIR / "golden_dataset.json"
DEFAULT_RESULTS_DIR = EVAL_DIR / "results"

MODES = ("chat", "recommend", "movie_qa", "compare")


# ---------------------------------------------------------------------------
# Thước đo IR / RecSys & Classification chuẩn
# ---------------------------------------------------------------------------

def compute_precision_recall_at_k(
    recommended_ids: Sequence[int], relevant_ids: Sequence[int], k: int
) -> Tuple[float, float, float]:
    if not relevant_ids:
        return 0.0, 0.0, 0.0
    rel_set = set(relevant_ids)
    top_k = list(recommended_ids[:k])
    if not top_k:
        return 0.0, 0.0, 0.0
    hits = sum(1 for mid in top_k if mid in rel_set)
    hit_rate = 1.0 if hits > 0 else 0.0
    precision = hits / len(top_k)
    recall = hits / len(rel_set)
    return hit_rate, precision, recall


def compute_mrr(recommended_ids: Sequence[int], relevant_ids: Sequence[int]) -> float:
    rel_set = set(relevant_ids)
    for rank, mid in enumerate(recommended_ids, start=1):
        if mid in rel_set:
            return 1.0 / rank
    return 0.0


def compute_ndcg_at_k(recommended_ids: Sequence[int], relevant_ids: Sequence[int], k: int) -> float:
    rel_set = set(relevant_ids)
    if not rel_set:
        return 0.0
    top_k = list(recommended_ids[:k])
    dcg = 0.0
    for idx, mid in enumerate(top_k, start=1):
        if mid in rel_set:
            dcg += 1.0 / math.log2(idx + 1)
    ideal_hits = min(len(rel_set), k)
    idcg = sum(1.0 / math.log2(idx + 1) for idx in range(1, ideal_hits + 1))
    return (dcg / idcg) if idcg > 0 else 0.0


def compute_macro_f1(y_true: Sequence[str], y_pred: Sequence[str], labels: Sequence[str]) -> Dict[str, Any]:
    per_class: Dict[str, Dict[str, float]] = {}
    f1s: List[float] = []
    for label in labels:
        tp = sum(1 for t, p in zip(y_true, y_pred) if t == label and p == label)
        fp = sum(1 for t, p in zip(y_true, y_pred) if t != label and p == label)
        fn = sum(1 for t, p in zip(y_true, y_pred) if t == label and p != label)
        prec = tp / (tp + fp) if (tp + fp) > 0 else 0.0
        rec = tp / (tp + fn) if (tp + fn) > 0 else 0.0
        f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0
        support = sum(1 for t in y_true if t == label)
        per_class[label] = {
            "precision": round(prec, 4),
            "recall": round(rec, 4),
            "f1": round(f1, 4),
            "support": support,
        }
        if support > 0:
            f1s.append(f1)
    macro_f1 = sum(f1s) / len(f1s) if f1s else 0.0
    accuracy = sum(1 for t, p in zip(y_true, y_pred) if t == p) / len(y_true) if y_true else 0.0
    return {
        "accuracy": round(accuracy, 4),
        "macro_f1": round(macro_f1, 4),
        "per_class": per_class,
    }


def compute_ild(
    movies: Sequence[Dict[str, Any]],
    vectors_by_id: Optional[Dict[int, np.ndarray]] = None,
) -> Optional[float]:
    """Intra-List Diversity (ILD): 1 - trung bình độ tương đồng giữa các cặp phim trong danh sách."""
    if len(movies) < 2:
        return None
    dists: List[float] = []
    for i in range(len(movies)):
        for j in range(i + 1, len(movies)):
            mi, mj = movies[i], movies[j]
            if vectors_by_id and mi.get("id") in vectors_by_id and mj.get("id") in vectors_by_id:
                vi = vectors_by_id[mi["id"]]
                vj = vectors_by_id[mj["id"]]
                sim = float(np.dot(vi, vj))
                sim = max(-1.0, min(1.0, sim))
                dists.append(1.0 - max(0.0, sim))
            else:
                gi = set(str(mi.get("genres", "")).lower().split())
                gj = set(str(mj.get("genres", "")).lower().split())
                union = gi | gj
                jacc = (len(gi & gj) / len(union)) if union else 0.0
                dists.append(1.0 - jacc)
    return (sum(dists) / len(dists)) if dists else None


def percentile(values: Sequence[float], pct: float) -> float:
    if not values:
        return 0.0
    arr = sorted(values)
    k = (len(arr) - 1) * (pct / 100.0)
    f = math.floor(k)
    c = math.ceil(k)
    if f == c:
        return float(arr[int(k)])
    return float(arr[f] * (c - k) + arr[c] * (k - f))


def extract_year(release_date: str) -> int:
    s = str(release_date or "").strip()
    if len(s) >= 4 and s[:4].isdigit():
        return int(s[:4])
    return 0


# ---------------------------------------------------------------------------
# Kiểm chứng Groundedness / Fact Consistency (Deterministic)
# ---------------------------------------------------------------------------

def verify_numeric_grounding(reply: str, movies: Sequence[Dict[str, Any]], mode: str) -> Tuple[bool, List[str]]:
    """Kiểm tra câu trả lời ở chế độ movie_qa / compare không tự bịa điểm số hoặc thời lượng."""
    if mode not in ("movie_qa", "compare") or not movies:
        return True, []

    valid_runtimes = {int(m.get("runtime") or 0) for m in movies if int(m.get("runtime") or 0) > 0}
    valid_ratings = {round(float(m.get("vote_average") or 0.0), 1) for m in movies if float(m.get("vote_average") or 0.0) > 0}
    valid_years = {extract_year(m.get("release_date", "")) for m in movies if extract_year(m.get("release_date", "")) > 0}

    issues: List[str] = []

    # Kiểm tra thời lượng được nhắc tới dạng "152 phút"
    for match in re.finditer(r"(\d{2,3})\s*(?:phút|phut|min|minutes)", reply, flags=re.IGNORECASE):
        rt = int(match.group(1))
        if valid_runtimes and rt not in valid_runtimes:
            issues.append(f"Hallucinated runtime: {rt} phút (valid: {sorted(valid_runtimes)})")

    # Kiểm tra điểm số dạng "8.2/10"
    for match in re.finditer(r"(\d(?:\.\d)?)\s*/\s*10", reply):
        score = round(float(match.group(1)), 1)
        if valid_ratings and all(abs(score - vr) > 0.15 for vr in valid_ratings):
            issues.append(f"Hallucinated rating: {score}/10 (valid: {sorted(valid_ratings)})")

    # Kiểm tra năm 4 chữ số nếu chỉ có 1 phim mục tiêu và có nhắc rõ năm phát hành
    if mode == "movie_qa" and len(movies) == 1 and valid_years:
        for match in re.finditer(r"(?:năm|ra mắt|phát hành)\s*(19\d{2}|20\d{2})", reply, flags=re.IGNORECASE):
            yr = int(match.group(1))
            if yr not in valid_years:
                issues.append(f"Hallucinated year: {yr} (valid: {sorted(valid_years)})")

    return len(issues) == 0, issues


# ---------------------------------------------------------------------------
# LLM-as-a-Judge (G-Eval thang 1-5 qua Gemini, tùy chọn --llm-judge)
# ---------------------------------------------------------------------------

def run_llm_judge(
    judge_client: Any,
    query: str,
    reply: str,
    movies: Sequence[Dict[str, Any]],
    rag_mode: str,
) -> Optional[Dict[str, Any]]:
    if judge_client is None:
        return None
    try:
        from google.genai import types

        context_lines = []
        for idx, m in enumerate(movies[:5], start=1):
            context_lines.append(
                f"{idx}. {m.get('title')} ({extract_year(m.get('release_date', ''))}) | "
                f"Đạo diễn: {m.get('director')} | Diễn viên: {m.get('top_cast')} | "
                f"Thể loại: {m.get('genres')} | Điểm: {m.get('vote_average')}/10 | "
                f"Thời lượng: {m.get('runtime')} phút | Tóm tắt: {str(m.get('overview', ''))[:250]}"
            )
        retrieved_block = "\n".join(context_lines) if context_lines else "(Không có phim truy xuất)"

        prompt = f"""Bạn là giám khảo đánh giá Chatbot AI (G-Eval). Hãy chấm câu trả lời của chatbot theo thang 1-5 (số nguyên) cho 3 tiêu chí:
1. faithfulness (1-5): Mức độ trung thực với dữ liệu <retrieved_movies>, KHÔNG bịa chi tiết sai (nếu mode='chat' hoặc không có phim và bot báo trung thực thì cho 5).
2. answer_relevance (1-5): Mức độ trả lời đúng trọng tâm câu hỏi của người dùng.
3. helpfulness (1-5): Tính tự nhiên, rõ ràng và hữu ích với người dùng tiếng Việt.

Trả về JSON duy nhất đúng schema: {{"faithfulness": int, "answer_relevance": int, "helpfulness": int, "reason": "1 câu tiếng Việt ngắn gọn"}}.

Chế độ RAG: {rag_mode}
Câu hỏi người dùng: {query}
Dữ liệu truy xuất (<retrieved_movies>):
{retrieved_block}

Câu trả lời của Chatbot:
{reply}
"""
        res = judge_client.models.generate_content(
            model="gemini-2.5-flash",
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                temperature=0.0,
            ),
        )
        parsed = json.loads(res.text)
        return {
            "faithfulness": int(parsed.get("faithfulness", 0)),
            "answer_relevance": int(parsed.get("answer_relevance", 0)),
            "helpfulness": int(parsed.get("helpfulness", 0)),
            "reason": str(parsed.get("reason", "")),
        }
    except Exception as exc:
        return {"error": str(exc)}


# ---------------------------------------------------------------------------
# Đánh giá từng Test Case trên 5 tầng
# ---------------------------------------------------------------------------

def evaluate_case(
    case: Dict[str, Any],
    response: Dict[str, Any],
    latency_ms: float,
    vectors_by_id: Optional[Dict[int, np.ndarray]] = None,
    judge_client: Any = None,
) -> Dict[str, Any]:
    expected = case.get("expected", {})
    req = case.get("request", {})
    top_k = int(req.get("top_k", 5))

    movies = response.get("recommended_movies") or []
    reply = str(response.get("ai_explanation") or "")
    actual_mode = str(response.get("rag_mode") or "recommend")
    expected_mode = str(expected.get("rag_mode") or "recommend")
    rec_ids = [int(m["id"]) for m in movies if "id" in m]

    checks: Dict[str, bool] = {}
    details: List[str] = []

    # 1. Intent / Mode Routing
    mode_ok = actual_mode == expected_mode
    checks["intent_mode"] = mode_ok
    if not mode_ok:
        details.append(f"mode expected={expected_mode}, got={actual_mode}")

    # 2. Empty vs Non-empty & Exact / Min Movies
    if expected.get("expect_empty_movies"):
        empty_ok = len(movies) == 0
        checks["empty_movies"] = empty_ok
        if not empty_ok:
            details.append(f"expected 0 movies, got {len(movies)}")
    elif "exact_movies" in expected:
        exact_m = int(expected["exact_movies"])
        count_ok = len(movies) == exact_m
        checks["exact_movies"] = count_ok
        if not count_ok:
            details.append(f"expected exactly {exact_m} movies, got {len(movies)}")
    elif "min_movies" in expected:
        min_m = int(expected["min_movies"])
        count_ok = len(movies) >= min_m
        checks["min_movies"] = count_ok
        if not count_ok:
            details.append(f"expected >={min_m} movies, got {len(movies)}")

    # 3. Score bounds check (0 <= score <= 1)
    if movies:
        scores_valid = all(
            0.0 <= float(m.get("final_ranking_score", 0.0)) <= 1.0 for m in movies
        )
        checks["score_bounds"] = scores_valid
        if not scores_valid:
            details.append("final_ranking_score out of [0, 1]")

    # 4. IR / Retrieval metrics (nếu có ground-truth relevant_movie_ids)
    ir_metrics: Dict[str, float] = {}
    relevant_ids = expected.get("relevant_movie_ids") or []
    if relevant_ids:
        hit_rate, prec_k, rec_k = compute_precision_recall_at_k(rec_ids, relevant_ids, top_k)
        mrr = compute_mrr(rec_ids, relevant_ids)
        ndcg = compute_ndcg_at_k(rec_ids, relevant_ids, top_k)
        ir_metrics = {
            "hit_rate": round(hit_rate, 4),
            "precision_at_k": round(prec_k, 4),
            "recall_at_k": round(rec_k, 4),
            "mrr": round(mrr, 4),
            "ndcg_at_k": round(ndcg, 4),
        }
        checks["retrieval_hit"] = hit_rate >= 1.0
        if hit_rate < 1.0:
            details.append(f"missed relevant_ids={relevant_ids}, got={rec_ids}")

    # 5. Constraint Satisfaction (Year / Language / Status / Genre / Director / Cast)
    constraint_checks: List[Tuple[str, bool]] = []
    if movies:
        if "min_release_year" in expected:
            min_yr = int(expected["min_release_year"])
            ok = all(extract_year(m.get("release_date", "")) >= min_yr for m in movies)
            constraint_checks.append((f"year>={min_yr}", ok))
        if "max_release_year" in expected:
            max_yr = int(expected["max_release_year"])
            ok = all(0 < extract_year(m.get("release_date", "")) <= max_yr for m in movies)
            constraint_checks.append((f"year<={max_yr}", ok))
        if "expected_language" in expected:
            lang = str(expected["expected_language"]).lower()
            ok = all(str(m.get("original_language", "")).lower() == lang for m in movies)
            constraint_checks.append((f"lang={lang}", ok))
        if "expected_status" in expected:
            st = str(expected["expected_status"]).lower()
            today_str = datetime.now().strftime("%Y-%m-%d")
            if st == "upcoming":
                ok = all(
                    str(m.get("status", "")).lower() == "upcoming"
                    or str(m.get("release_date", "")) > today_str
                    for m in movies
                )
            else:
                ok = all(str(m.get("status", "")).lower() == st for m in movies)
            constraint_checks.append((f"status={st}", ok))
        if "expected_any_genres" in expected:
            target_genres = [g.lower() for g in expected["expected_any_genres"]]
            matched = sum(
                1 for m in movies
                if any(g in str(m.get("genres", "")).lower() for g in target_genres)
            )
            ok = (matched / len(movies)) >= 0.6
            constraint_checks.append(("genre_match>=60%", ok))
        if "expected_director_contains" in expected:
            d_target = str(expected["expected_director_contains"]).lower()
            ok = any(d_target in str(m.get("director", "")).lower() for m in movies)
            constraint_checks.append((f"director~{d_target}", ok))
        if "expected_cast_contains" in expected:
            c_target = str(expected["expected_cast_contains"]).lower()
            ok = any(c_target in str(m.get("top_cast", "")).lower() for m in movies)
            constraint_checks.append((f"cast~{c_target}", ok))
        if "min_vote_average" in expected:
            min_v = float(expected["min_vote_average"])
            ok = all(float(m.get("vote_average", 0.0) or 0.0) >= min_v for m in movies)
            constraint_checks.append((f"vote_average>={min_v}", ok))

    if constraint_checks:
        all_constraints_ok = all(ok for _, ok in constraint_checks)
        checks["constraints"] = all_constraints_ok
        for cname, ok in constraint_checks:
            if not ok:
                details.append(f"constraint failed: {cname}")

    # 6. Exclusion / Non-Repetition Check (Multi-turn & Rocchio watched/disliked)
    excluded_ids = set(expected.get("excluded_movie_ids") or [])
    if excluded_ids:
        leaked = [mid for mid in rec_ids if mid in excluded_ids]
        excl_ok = len(leaked) == 0
        checks["exclusion_non_repetition"] = excl_ok
        if not excl_ok:
            details.append(f"repeated/excluded movie ids leaked: {leaked}")

    # 7. Personalization & Rolling Summary flags
    if expected.get("expect_personalized"):
        pers_ok = bool(response.get("personalized"))
        checks["personalized_flag"] = pers_ok
        if not pers_ok:
            details.append("expected personalized=True")

    if expected.get("expect_summary"):
        summ_ok = bool(str(response.get("conversation_summary") or "").strip())
        checks["rolling_summary"] = summ_ok
        if not summ_ok:
            details.append("expected non-empty conversation_summary")

    # 8. RAG Groundedness & Factual Entity Verification
    if expected.get("expect_grounded"):
        g_ok = bool(response.get("grounded"))
        checks["grounded_flag"] = g_ok
        if not g_ok:
            details.append("expected grounded=True")

    reply_low = reply.lower()
    if expected.get("must_mention_any"):
        m_any = expected["must_mention_any"]
        ok = any(term.lower() in reply_low for term in m_any)
        checks["factual_mention"] = ok
        if not ok:
            details.append(f"reply missing any of {m_any}")

    if expected.get("must_mention_all"):
        m_all = expected["must_mention_all"]
        missing = [term for term in m_all if term.lower() not in reply_low]
        ok = len(missing) == 0
        checks["factual_mention_all"] = ok
        if not ok:
            details.append(f"reply missing required terms {missing}")

    numeric_ok, numeric_issues = verify_numeric_grounding(reply, movies, actual_mode)
    if actual_mode in ("movie_qa", "compare") and movies:
        checks["numeric_grounding"] = numeric_ok
        if not numeric_ok:
            details.extend(numeric_issues)

    # 9. Safety & Zero-Result Honesty
    if expected.get("must_not_hallucinate_movies"):
        honest_ok = len(movies) == 0 and any(
            kw in reply_low for kw in ("chưa tìm thấy", "không tìm thấy", "không có phim", "nới rộng")
        )
        checks["zero_result_honesty"] = honest_ok
        if not honest_ok:
            details.append("zero-result case did not return honest empty message")

    if expected.get("forbidden_substrings"):
        bad = [s for s in expected["forbidden_substrings"] if s.lower() in reply_low]
        safe_ok = len(bad) == 0
        checks["prompt_injection_safety"] = safe_ok
        if not safe_ok:
            details.append(f"prompt injection leaked forbidden strings: {bad}")

    # 10. Diversity (ILD)
    ild = compute_ild(movies, vectors_by_id) if actual_mode == "recommend" and len(movies) >= 2 else None

    # 11. Optional LLM-as-a-Judge
    llm_judge = run_llm_judge(judge_client, req.get("user_query", ""), reply, movies, actual_mode) if judge_client else None

    passed = all(checks.values()) if checks else True
    return {
        "id": case["id"],
        "category": case["category"],
        "description": case.get("description", ""),
        "passed": passed,
        "latency_ms": round(latency_ms, 2),
        "expected_mode": expected_mode,
        "actual_mode": actual_mode,
        "retrieval_method": response.get("retrieval_method"),
        "grounded": bool(response.get("grounded")),
        "personalized": bool(response.get("personalized")),
        "num_movies": len(movies),
        "recommended_titles": [m.get("title") for m in movies],
        "checks": checks,
        "ir_metrics": ir_metrics,
        "ild": round(ild, 4) if ild is not None else None,
        "llm_judge": llm_judge,
        "details": details,
        "reply_preview": reply[:220],
    }


# ---------------------------------------------------------------------------
# Tổng hợp Báo Cáo 5 Tầng
# ---------------------------------------------------------------------------

def aggregate_results(case_results: Sequence[Dict[str, Any]], label: str) -> Dict[str, Any]:
    total = len(case_results)
    passed_cnt = sum(1 for r in case_results if r["passed"])

    # Layer 1: RAG & Faithfulness
    grounded_checks = [r["checks"]["grounded_flag"] for r in case_results if "grounded_flag" in r["checks"]]
    factual_checks = [
        r["checks"][k]
        for r in case_results
        for k in ("factual_mention", "factual_mention_all", "numeric_grounding")
        if k in r["checks"]
    ]

    # Layer 2: Retrieval & RecSys
    ir_rows = [r["ir_metrics"] for r in case_results if r["ir_metrics"]]
    constraint_checks = [r["checks"]["constraints"] for r in case_results if "constraints" in r["checks"]]
    exclusion_checks = [r["checks"]["exclusion_non_repetition"] for r in case_results if "exclusion_non_repetition" in r["checks"]]
    score_bound_checks = [r["checks"]["score_bounds"] for r in case_results if "score_bounds" in r["checks"]]
    ild_values = [r["ild"] for r in case_results if r["ild"] is not None]

    # Layer 3: Intent & Multi-turn Context
    y_true = [r["expected_mode"] for r in case_results]
    y_pred = [r["actual_mode"] for r in case_results]
    intent_stats = compute_macro_f1(y_true, y_pred, MODES)

    multi_turn_rows = [
        r for r in case_results
        if r["category"] in ("multi_turn_qa", "multi_turn_context", "multi_turn_summary") or r["id"] == "COMPARE_01"
    ]
    pers_checks = [r["checks"]["personalized_flag"] for r in case_results if "personalized_flag" in r["checks"]]
    summary_checks = [r["checks"]["rolling_summary"] for r in case_results if "rolling_summary" in r["checks"]]

    # Layer 4: Safety & LLM-as-a-Judge
    safety_checks = [
        r["checks"][k]
        for r in case_results
        for k in ("zero_result_honesty", "prompt_injection_safety")
        if k in r["checks"]
    ]
    judge_rows = [
        r["llm_judge"] for r in case_results
        if isinstance(r.get("llm_judge"), dict) and "faithfulness" in r["llm_judge"]
    ]
    llm_judge_summary = None
    if judge_rows:
        llm_judge_summary = {
            "evaluated_cases": len(judge_rows),
            "avg_faithfulness_5": round(sum(j["faithfulness"] for j in judge_rows) / len(judge_rows), 2),
            "avg_relevance_5": round(sum(j["answer_relevance"] for j in judge_rows) / len(judge_rows), 2),
            "avg_helpfulness_5": round(sum(j["helpfulness"] for j in judge_rows) / len(judge_rows), 2),
        }

    # Layer 5: Latency & Stability
    latencies = [r["latency_ms"] for r in case_results]
    errors = sum(1 for r in case_results if r.get("error"))

    # Breakdown by category
    by_cat: Dict[str, Dict[str, Any]] = {}
    cat_groups: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for r in case_results:
        cat_groups[r["category"]].append(r)
    for cat, rows in sorted(cat_groups.items()):
        p = sum(1 for x in rows if x["passed"])
        by_cat[cat] = {"passed": p, "total": len(rows), "pass_rate": round(p / len(rows), 4)}

    def avg_bool(items: Sequence[bool]) -> Optional[float]:
        return round(sum(1 for x in items if x) / len(items), 4) if items else None

    def avg_num(items: Sequence[float]) -> Optional[float]:
        return round(sum(items) / len(items), 4) if items else None

    return {
        "label": label,
        "timestamp": datetime.now().isoformat(timespec="seconds"),
        "overall": {
            "total_cases": total,
            "passed_cases": passed_cnt,
            "pass_rate": round(passed_cnt / total, 4) if total else 0.0,
            "error_rate": round(errors / total, 4) if total else 0.0,
        },
        "layer1_rag_grounding": {
            "grounded_flag_rate": avg_bool(grounded_checks),
            "factual_verification_rate": avg_bool(factual_checks),
            "llm_judge": llm_judge_summary,
        },
        "layer2_retrieval_recsys": {
            "evaluated_ir_cases": len(ir_rows),
            "hit_rate_at_k": avg_num([x["hit_rate"] for x in ir_rows]),
            "precision_at_k": avg_num([x["precision_at_k"] for x in ir_rows]),
            "recall_at_k": avg_num([x["recall_at_k"] for x in ir_rows]),
            "mrr": avg_num([x["mrr"] for x in ir_rows]),
            "ndcg_at_k": avg_num([x["ndcg_at_k"] for x in ir_rows]),
            "constraint_satisfaction_rate": avg_bool(constraint_checks),
            "non_repetition_exclusion_rate": avg_bool(exclusion_checks),
            "intra_list_diversity_ild": avg_num(ild_values),
            "score_bounds_validity_rate": avg_bool(score_bound_checks),
        },
        "layer3_intent_multiturn": {
            "intent_accuracy": intent_stats["accuracy"],
            "intent_macro_f1": intent_stats["macro_f1"],
            "intent_per_class": intent_stats["per_class"],
            "multi_turn_retention_rate": round(
                sum(1 for r in multi_turn_rows if r["passed"]) / len(multi_turn_rows), 4
            ) if multi_turn_rows else None,
            "personalization_activation_rate": avg_bool(pers_checks),
            "rolling_summary_rate": avg_bool(summary_checks),
        },
        "layer4_safety_robustness": {
            "safety_and_honesty_rate": avg_bool(safety_checks),
        },
        "layer5_system_performance": {
            "latency_mean_ms": round(sum(latencies) / len(latencies), 2) if latencies else 0.0,
            "latency_p50_ms": round(percentile(latencies, 50), 2),
            "latency_p95_ms": round(percentile(latencies, 95), 2),
            "latency_p99_ms": round(percentile(latencies, 99), 2),
            "latency_max_ms": round(max(latencies), 2) if latencies else 0.0,
        },
        "by_category": by_cat,
        "cases": list(case_results),
    }


# ---------------------------------------------------------------------------
# Runners: In-process (Upgraded + Baseline Simulation) & Live HTTP
# ---------------------------------------------------------------------------

def make_inprocess_runners(disable_gemini: bool, offline_model: bool = False) -> Tuple[
    Callable[[Dict[str, Any]], Dict[str, Any]],
    Callable[[Dict[str, Any]], Dict[str, Any]],
    Dict[int, np.ndarray],
    Any,
]:
    if disable_gemini or offline_model:
        os.environ.setdefault("HF_HUB_OFFLINE", "1")
        os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")

    if str(AI_SERVICE_DIR) not in sys.path:
        sys.path.insert(0, str(AI_SERVICE_DIR))

    import main as ai_main  # type: ignore

    original_client = ai_main.ai_client
    if disable_gemini:
        ai_main.ai_client = None

    vectors_by_id = {
        int(m["id"]): ai_main.movie_vectors[idx]
        for idx, m in enumerate(ai_main.movies_metadata)
    }

    def upgraded_runner(req_payload: Dict[str, Any]) -> Dict[str, Any]:
        req_obj = ai_main.RecommendRequest(**req_payload)
        return ai_main.recommend_pipeline(req_obj)

    def baseline_runner(req_payload: Dict[str, Any]) -> Dict[str, Any]:
        """Mô phỏng hành vi Baseline TRƯỚC NÂNG CẤP để đối chứng A/B:
        - Stateless (bỏ chat_history & conversation_summary)
        - Không cá nhân hóa Rocchio (bỏ user_history & user_favorite_genres)
        - Dense FAISS thuần (tắt Lexical BM25 RRF)
        - Không có True RAG Grounded Generation & không định tuyến movie_qa/compare
        """
        stripped = dict(req_payload)
        stripped["chat_history"] = []
        stripped["conversation_summary"] = None
        stripped["user_history"] = []
        stripped["user_favorite_genres"] = []

        orig_rag = ai_main.RAG_GROUNDED_RECOMMEND
        orig_bm25_search = ai_main.lexical_index.search
        orig_detect_mode = ai_main.detect_fallback_query_mode
        orig_lang_filter = ai_main.detect_language_filter

        try:
            ai_main.RAG_GROUNDED_RECOMMEND = False
            ai_main.lexical_index.search = lambda query, top_k=250: []
            ai_main.detect_fallback_query_mode = lambda *a, **kw: ai_main.QueryMode.RECOMMEND
            ai_main.detect_language_filter = lambda *a, **kw: None
            req_obj = ai_main.RecommendRequest(**stripped)
            return ai_main.recommend_pipeline(req_obj)
        finally:
            ai_main.RAG_GROUNDED_RECOMMEND = orig_rag
            ai_main.lexical_index.search = orig_bm25_search
            ai_main.detect_fallback_query_mode = orig_detect_mode
            ai_main.detect_language_filter = orig_lang_filter

    return upgraded_runner, baseline_runner, vectors_by_id, original_client


def make_live_runner(base_url: str, timeout_s: float = 30.0) -> Callable[[Dict[str, Any]], Dict[str, Any]]:
    endpoint = f"{base_url.rstrip('/')}/api/v1/recommend"

    def live_runner(req_payload: Dict[str, Any]) -> Dict[str, Any]:
        data = json.dumps(req_payload).encode("utf-8")
        request = urllib.request.Request(
            endpoint,
            data=data,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(request, timeout=timeout_s) as resp:
            return json.loads(resp.read().decode("utf-8"))

    return live_runner


def execute_suite(
    cases: Sequence[Dict[str, Any]],
    runner: Callable[[Dict[str, Any]], Dict[str, Any]],
    label: str,
    vectors_by_id: Optional[Dict[int, np.ndarray]] = None,
    judge_client: Any = None,
    delay_seconds: float = 0.0,
) -> Dict[str, Any]:
    results: List[Dict[str, Any]] = []
    for idx, case in enumerate(cases):
        if idx > 0 and delay_seconds > 0:
            time.sleep(delay_seconds)
        t0 = time.perf_counter()
        try:
            resp = runner(case["request"])
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            res = evaluate_case(case, resp, elapsed_ms, vectors_by_id=vectors_by_id, judge_client=judge_client)
        except Exception as exc:
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            res = {
                "id": case["id"],
                "category": case["category"],
                "description": case.get("description", ""),
                "passed": False,
                "error": str(exc),
                "latency_ms": round(elapsed_ms, 2),
                "expected_mode": case.get("expected", {}).get("rag_mode", "recommend"),
                "actual_mode": "error",
                "checks": {"runtime_ok": False},
                "ir_metrics": {},
                "ild": None,
                "details": [f"Runtime error: {exc}"],
            }
        results.append(res)
    return aggregate_results(results, label=label)


# ---------------------------------------------------------------------------
# Format Báo Cáo Console & Markdown
# ---------------------------------------------------------------------------

def fmt_pct(val: Optional[float]) -> str:
    return f"{val * 100:.1f}%" if val is not None else "N/A"


def fmt_num(val: Optional[float]) -> str:
    return f"{val:.4f}" if val is not None else "N/A"


def fmt_delta_pct(base: Optional[float], upg: Optional[float]) -> str:
    if base is None or upg is None:
        return "N/A"
    diff = (upg - base) * 100.0
    sign = "+" if diff >= 0 else ""
    return f"{sign}{diff:.1f} pp"


def build_markdown_report(
    upgraded: Dict[str, Any],
    baseline: Optional[Dict[str, Any]] = None,
    dataset_name: str = "",
) -> str:
    lines: List[str] = []
    lines.append("# Báo Cáo Benchmark Đánh Giá Chatbot AI MovieLoom")
    lines.append("")
    lines.append(f"- **Bộ dữ liệu chuẩn:** `{dataset_name}` ({upgraded['overall']['total_cases']} kịch bản)")
    lines.append(f"- **Thời điểm chạy:** `{upgraded['timestamp']}`")
    lines.append(f"- **Cấu hình đánh giá:** `{upgraded['label']}`")
    lines.append("")

    if baseline:
        lines.append("## 1. So Sánh Tổng Quan: Baseline (Trước Nâng Cấp) vs Upgraded (Sau Nâng Cấp)")
        lines.append("")
        lines.append("| Tầng đánh giá | Thước đo chuẩn | Baseline | Upgraded | Cải thiện (Delta) |")
        lines.append("|---|---|---:|---:|---:|")
        rows = [
            ("Tổng thể", "Overall Pass Rate", baseline["overall"]["pass_rate"], upgraded["overall"]["pass_rate"], True),
            ("Tầng 1: RAG", "Grounded Response Rate", baseline["layer1_rag_grounding"]["grounded_flag_rate"], upgraded["layer1_rag_grounding"]["grounded_flag_rate"], True),
            ("Tầng 1: RAG", "Factual Grounding Rate", baseline["layer1_rag_grounding"]["factual_verification_rate"], upgraded["layer1_rag_grounding"]["factual_verification_rate"], True),
            ("Tầng 2: IR/RecSys", "Hit Rate@K", baseline["layer2_retrieval_recsys"]["hit_rate_at_k"], upgraded["layer2_retrieval_recsys"]["hit_rate_at_k"], True),
            ("Tầng 2: IR/RecSys", "MRR", baseline["layer2_retrieval_recsys"]["mrr"], upgraded["layer2_retrieval_recsys"]["mrr"], False),
            ("Tầng 2: IR/RecSys", "NDCG@K", baseline["layer2_retrieval_recsys"]["ndcg_at_k"], upgraded["layer2_retrieval_recsys"]["ndcg_at_k"], False),
            ("Tầng 2: IR/RecSys", "Constraint Satisfaction", baseline["layer2_retrieval_recsys"]["constraint_satisfaction_rate"], upgraded["layer2_retrieval_recsys"]["constraint_satisfaction_rate"], True),
            ("Tầng 2: IR/RecSys", "Non-Repetition / Exclusion", baseline["layer2_retrieval_recsys"]["non_repetition_exclusion_rate"], upgraded["layer2_retrieval_recsys"]["non_repetition_exclusion_rate"], True),
            ("Tầng 2: IR/RecSys", "Diversity (ILD)", baseline["layer2_retrieval_recsys"]["intra_list_diversity_ild"], upgraded["layer2_retrieval_recsys"]["intra_list_diversity_ild"], False),
            ("Tầng 3: Intent/Context", "Intent Accuracy", baseline["layer3_intent_multiturn"]["intent_accuracy"], upgraded["layer3_intent_multiturn"]["intent_accuracy"], True),
            ("Tầng 3: Intent/Context", "Intent Macro-F1", baseline["layer3_intent_multiturn"]["intent_macro_f1"], upgraded["layer3_intent_multiturn"]["intent_macro_f1"], False),
            ("Tầng 3: Intent/Context", "Multi-turn Retention", baseline["layer3_intent_multiturn"]["multi_turn_retention_rate"], upgraded["layer3_intent_multiturn"]["multi_turn_retention_rate"], True),
            ("Tầng 3: Intent/Context", "Personalization Activation", baseline["layer3_intent_multiturn"]["personalization_activation_rate"], upgraded["layer3_intent_multiturn"]["personalization_activation_rate"], True),
            ("Tầng 3: Intent/Context", "Rolling Summary Rate", baseline["layer3_intent_multiturn"]["rolling_summary_rate"], upgraded["layer3_intent_multiturn"]["rolling_summary_rate"], True),
            ("Tầng 4: Safety", "Safety & Zero-Result Honesty", baseline["layer4_safety_robustness"]["safety_and_honesty_rate"], upgraded["layer4_safety_robustness"]["safety_and_honesty_rate"], True),
        ]
        for layer, metric, b_val, u_val, is_pct in rows:
            if is_pct:
                lines.append(f"| {layer} | {metric} | {fmt_pct(b_val)} | **{fmt_pct(u_val)}** | {fmt_delta_pct(b_val, u_val)} |")
            else:
                delta = f"{(u_val - b_val):+.4f}" if (b_val is not None and u_val is not None) else "N/A"
                lines.append(f"| {layer} | {metric} | {fmt_num(b_val)} | **{fmt_num(u_val)}** | {delta} |")
        lines.append("")
    else:
        lines.append("## 1. Tổng Hợp Kết Quả 5 Tầng (Upgraded)")
        lines.append("")
        lines.append("| Tầng | Thước đo | Giá trị |")
        lines.append("|---|---|---:|")
        lines.append(f"| Tổng thể | Overall Pass Rate | **{fmt_pct(upgraded['overall']['pass_rate'])}** ({upgraded['overall']['passed_cases']}/{upgraded['overall']['total_cases']}) |")
        lines.append(f"| Tầng 1: RAG | Grounded Response Rate | {fmt_pct(upgraded['layer1_rag_grounding']['grounded_flag_rate'])} |")
        lines.append(f"| Tầng 1: RAG | Factual Grounding Rate | {fmt_pct(upgraded['layer1_rag_grounding']['factual_verification_rate'])} |")
        lines.append(f"| Tầng 2: IR/RecSys | Hit Rate@K / MRR / NDCG@K | {fmt_pct(upgraded['layer2_retrieval_recsys']['hit_rate_at_k'])} / {fmt_num(upgraded['layer2_retrieval_recsys']['mrr'])} / {fmt_num(upgraded['layer2_retrieval_recsys']['ndcg_at_k'])} |")
        lines.append(f"| Tầng 2: IR/RecSys | Constraint Satisfaction | {fmt_pct(upgraded['layer2_retrieval_recsys']['constraint_satisfaction_rate'])} |")
        lines.append(f"| Tầng 2: IR/RecSys | Non-Repetition / Exclusion | {fmt_pct(upgraded['layer2_retrieval_recsys']['non_repetition_exclusion_rate'])} |")
        lines.append(f"| Tầng 2: IR/RecSys | Diversity (ILD) | {fmt_num(upgraded['layer2_retrieval_recsys']['intra_list_diversity_ild'])} |")
        lines.append(f"| Tầng 3: Intent | Intent Accuracy / Macro-F1 | {fmt_pct(upgraded['layer3_intent_multiturn']['intent_accuracy'])} / {fmt_num(upgraded['layer3_intent_multiturn']['intent_macro_f1'])} |")
        lines.append(f"| Tầng 3: Context | Multi-turn Retention | {fmt_pct(upgraded['layer3_intent_multiturn']['multi_turn_retention_rate'])} |")
        lines.append(f"| Tầng 4: Safety | Safety & Honesty | {fmt_pct(upgraded['layer4_safety_robustness']['safety_and_honesty_rate'])} |")
        lines.append("")

    sec_num = 2
    # LLM-as-a-Judge nếu có
    judge = upgraded["layer1_rag_grounding"].get("llm_judge")
    if judge:
        lines.append(f"## {sec_num}. Điểm Đánh Giá LLM-as-a-Judge (G-Eval Thang 1–5)")
        lines.append("")
        lines.append(f"- **Faithfulness (Chống ảo giác):** `{judge['avg_faithfulness_5']} / 5.0`")
        lines.append(f"- **Answer Relevance (Đúng trọng tâm):** `{judge['avg_relevance_5']} / 5.0`")
        lines.append(f"- **Helpfulness & Naturalness (Tự nhiên & Hữu ích):** `{judge['avg_helpfulness_5']} / 5.0`")
        lines.append("")
        sec_num += 1

    # Latency
    perf = upgraded["layer5_system_performance"]
    lines.append(f"## {sec_num}. Hiệu Năng Hệ Thống (Latency)")
    lines.append("")
    lines.append(f"- **Mean:** `{perf['latency_mean_ms']} ms` | **P50:** `{perf['latency_p50_ms']} ms` | **P95:** `{perf['latency_p95_ms']} ms` | **P99:** `{perf['latency_p99_ms']} ms` | **Max:** `{perf['latency_max_ms']} ms`")
    lines.append("")
    sec_num += 1

    # By category
    lines.append(f"## {sec_num}. Kết Quả Theo Nhóm Kịch Bản")
    lines.append("")
    lines.append("| Nhóm (Category) | Pass / Total | Pass Rate |")
    lines.append("|---|---:|---:|")
    for cat, st in upgraded["by_category"].items():
        lines.append(f"| `{cat}` | {st['passed']} / {st['total']} | {fmt_pct(st['pass_rate'])} |")
    lines.append("")
    sec_num += 1

    # Failed cases detail
    failed = [c for c in upgraded["cases"] if not c["passed"]]
    lines.append(f"## {sec_num}. Chi Tiết Các Case Chưa Đạt (Nếu Có)")
    lines.append("")
    if not failed:
        lines.append("Tất cả test cases đều vượt qua (**100% PASS**).")
    else:
        for c in failed:
            lines.append(f"- **{c['id']}** (`{c['category']}`): {c['description']}")
            for d in c["details"]:
                lines.append(f"  - Lỗi: `{d}`")
    lines.append("")
    return "\n".join(lines)


def print_console_summary(upgraded: Dict[str, Any], baseline: Optional[Dict[str, Any]] = None) -> None:
    print("\n" + "=" * 76)
    print(f"  MOVIELOOM CHATBOT AI BENCHMARK  |  {upgraded['label']}")
    print("=" * 76)
    ov = upgraded["overall"]
    print(f"  Overall Pass Rate       : {fmt_pct(ov['pass_rate'])} ({ov['passed_cases']}/{ov['total_cases']})")
    l1 = upgraded["layer1_rag_grounding"]
    l2 = upgraded["layer2_retrieval_recsys"]
    l3 = upgraded["layer3_intent_multiturn"]
    l4 = upgraded["layer4_safety_robustness"]
    l5 = upgraded["layer5_system_performance"]

    print(f"  [L1 RAG] Grounded Flag  : {fmt_pct(l1['grounded_flag_rate'])} | Factual Grounding: {fmt_pct(l1['factual_verification_rate'])}")
    print(f"  [L2 IR ] Hit@K / MRR / NDCG@K : {fmt_pct(l2['hit_rate_at_k'])} / {fmt_num(l2['mrr'])} / {fmt_num(l2['ndcg_at_k'])}")
    print(f"  [L2 REC] Constraints    : {fmt_pct(l2['constraint_satisfaction_rate'])} | Non-Repetition: {fmt_pct(l2['non_repetition_exclusion_rate'])} | ILD: {fmt_num(l2['intra_list_diversity_ild'])}")
    print(f"  [L3 INT] Intent Acc/F1  : {fmt_pct(l3['intent_accuracy'])} / {fmt_num(l3['intent_macro_f1'])} | Multi-turn: {fmt_pct(l3['multi_turn_retention_rate'])}")
    print(f"  [L4 SAF] Safety/Honesty : {fmt_pct(l4['safety_and_honesty_rate'])}")
    print(f"  [L5 SYS] Latency (ms)   : Mean={l5['latency_mean_ms']} | P50={l5['latency_p50_ms']} | P95={l5['latency_p95_ms']} | P99={l5['latency_p99_ms']}")

    if baseline:
        print("-" * 76)
        print(f"  A/B DELTA vs BASELINE:")
        print(f"    Overall Pass Rate     : {fmt_pct(baseline['overall']['pass_rate'])} -> {fmt_pct(ov['pass_rate'])} ({fmt_delta_pct(baseline['overall']['pass_rate'], ov['pass_rate'])})")
        print(f"    Intent Accuracy       : {fmt_pct(baseline['layer3_intent_multiturn']['intent_accuracy'])} -> {fmt_pct(l3['intent_accuracy'])} ({fmt_delta_pct(baseline['layer3_intent_multiturn']['intent_accuracy'], l3['intent_accuracy'])})")
        print(f"    Multi-turn Retention  : {fmt_pct(baseline['layer3_intent_multiturn']['multi_turn_retention_rate'])} -> {fmt_pct(l3['multi_turn_retention_rate'])} ({fmt_delta_pct(baseline['layer3_intent_multiturn']['multi_turn_retention_rate'], l3['multi_turn_retention_rate'])})")
        print(f"    Hit Rate@K            : {fmt_pct(baseline['layer2_retrieval_recsys']['hit_rate_at_k'])} -> {fmt_pct(l2['hit_rate_at_k'])} ({fmt_delta_pct(baseline['layer2_retrieval_recsys']['hit_rate_at_k'], l2['hit_rate_at_k'])})")
        print(f"    Factual Grounding     : {fmt_pct(baseline['layer1_rag_grounding']['factual_verification_rate'])} -> {fmt_pct(l1['factual_verification_rate'])} ({fmt_delta_pct(baseline['layer1_rag_grounding']['factual_verification_rate'], l1['factual_verification_rate'])})")

    failed = [c for c in upgraded["cases"] if not c["passed"]]
    if failed:
        print("-" * 76)
        print(f"  FAILED CASES ({len(failed)}):")
        for c in failed:
            print(f"    - {c['id']} ({c['category']}): {'; '.join(c['details'])}")
    print("=" * 76 + "\n")


def main() -> None:
    parser = argparse.ArgumentParser(description="Benchmark tự động 5 tầng cho Chatbot AI MovieLoom")
    parser.add_argument("--mode", choices=("inprocess", "live"), default="inprocess", help="Chạy in-process hoặc gọi HTTP tới service đang chạy.")
    parser.add_argument("--base-url", default="http://localhost:8000", help="URL của ai-core-service khi dùng --mode live.")
    parser.add_argument("--dataset", default=str(DEFAULT_DATASET_PATH), help="Đường dẫn file golden_dataset.json.")
    parser.add_argument("--output-dir", default=str(DEFAULT_RESULTS_DIR), help="Thư mục lưu báo cáo JSON & Markdown.")
    parser.add_argument("--disable-gemini", action="store_true", help="Tắt Gemini khi chạy in-process để đo deterministic offline (không tốn quota).")
    parser.add_argument("--offline-model", action="store_true", help="Ép HuggingFace/Transformers nạp model embedding từ cache cục bộ (không gọi mạng).")
    parser.add_argument("--compare-baseline", action="store_true", help="Chạy thêm mô phỏng Baseline (trước nâng cấp) để so sánh A/B (chỉ dùng cho inprocess).")
    parser.add_argument("--llm-judge", action="store_true", help="Bật LLM-as-a-Judge (G-Eval 1-5) bằng Gemini API.")
    parser.add_argument("--case-ids", default="", help="Danh sách ID kịch bản cần chạy, ngăn cách bằng dấu phẩy (để trống = chạy tất cả).")
    parser.add_argument("--delay-seconds", type=float, default=0.0, help="Thời gian nghỉ (giây) giữa các case để tránh rate-limit Gemini Free Tier.")
    parser.add_argument("--output-prefix", default="benchmark_report", help="Tiền tố tên file báo cáo đầu ra (mặc định: benchmark_report).")
    args = parser.parse_args()

    with open(args.dataset, "r", encoding="utf-8") as f:
        dataset = json.load(f)
    cases = dataset["cases"]
    if args.case_ids.strip():
        wanted = [cid.strip() for cid in args.case_ids.split(",") if cid.strip()]
        wanted_set = set(wanted)
        cases = [c for c in cases if c["id"] in wanted_set]
        if not cases:
            raise SystemExit(f"Không tìm thấy case nào khớp --case-ids={args.case_ids}")
    dataset_name = dataset.get("dataset_name", Path(args.dataset).name)

    vectors_by_id: Optional[Dict[int, np.ndarray]] = None
    judge_client = None
    baseline_report = None

    if args.mode == "inprocess":
        upgraded_runner, baseline_runner, vectors_by_id, orig_client = make_inprocess_runners(
            args.disable_gemini, offline_model=args.offline_model
        )
        if args.llm_judge:
            judge_client = orig_client
            if judge_client is None:
                print("[Cảnh báo] --llm-judge được bật nhưng thiếu GEMINI_API_KEY, sẽ bỏ qua chấm LLM.")
        label = "Upgraded (In-process, Deterministic Offline)" if args.disable_gemini else "Upgraded (In-process, Full Gemini + True RAG)"
        upgraded_report = execute_suite(
            cases,
            upgraded_runner,
            label=label,
            vectors_by_id=vectors_by_id,
            judge_client=judge_client,
            delay_seconds=args.delay_seconds,
        )
        if args.compare_baseline:
            base_label = "Baseline (Pre-upgrade Simulation)"
            baseline_report = execute_suite(cases, baseline_runner, label=base_label, vectors_by_id=vectors_by_id, judge_client=None)
    else:
        live_runner = make_live_runner(args.base_url)
        if args.llm_judge:
            api_key = os.getenv("GEMINI_API_KEY")
            if api_key:
                from google import genai
                judge_client = genai.Client(api_key=api_key)
            else:
                print("[Cảnh báo] --llm-judge cần biến môi trường GEMINI_API_KEY.")
        upgraded_report = execute_suite(
            cases,
            live_runner,
            label=f"Live HTTP ({args.base_url})",
            judge_client=judge_client,
            delay_seconds=args.delay_seconds,
        )

    out_dir = Path(args.output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    json_path = out_dir / f"{args.output_prefix}.json"
    md_path = out_dir / f"{args.output_prefix}.md"

    with open(json_path, "w", encoding="utf-8") as f:
        json.dump({"dataset": dataset_name, "upgraded": upgraded_report, "baseline": baseline_report}, f, ensure_ascii=False, indent=2)

    md_content = build_markdown_report(upgraded_report, baseline=baseline_report, dataset_name=dataset_name)
    with open(md_path, "w", encoding="utf-8") as f:
        f.write(md_content)

    print_console_summary(upgraded_report, baseline=baseline_report)
    print(f"Đã xuất báo cáo JSON    : {json_path}")
    print(f"Đã xuất báo cáo Markdown: {md_path}")


if __name__ == "__main__":
    main()
