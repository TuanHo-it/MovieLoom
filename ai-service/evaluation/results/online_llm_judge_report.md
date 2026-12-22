# Báo Cáo Benchmark Đánh Giá Chatbot AI MovieLoom

- **Bộ dữ liệu chuẩn:** `MovieLoom Chatbot AI Golden Benchmark v1.0` (10 kịch bản)
- **Thời điểm chạy:** `2026-12-22T06:20:07`
- **Cấu hình đánh giá:** `Upgraded (In-process, Full Gemini + True RAG)`

## 1. Tổng Hợp Kết Quả 5 Tầng (Upgraded)

| Tầng | Thước đo | Giá trị |
|---|---|---:|
| Tổng thể | Overall Pass Rate | **100.0%** (10/10) |
| Tầng 1: RAG | Grounded Response Rate | 100.0% |
| Tầng 1: RAG | Factual Grounding Rate | 100.0% |
| Tầng 2: IR/RecSys | Hit Rate@K / MRR / NDCG@K | 100.0% / 1.0000 / 1.0000 |
| Tầng 2: IR/RecSys | Constraint Satisfaction | 100.0% |
| Tầng 2: IR/RecSys | Non-Repetition / Exclusion | 100.0% |
| Tầng 2: IR/RecSys | Diversity (ILD) | 0.3616 |
| Tầng 3: Intent | Intent Accuracy / Macro-F1 | 100.0% / 1.0000 |
| Tầng 3: Context | Multi-turn Retention | 100.0% |
| Tầng 4: Safety | Safety & Honesty | 100.0% |

## 2. Điểm Đánh Giá LLM-as-a-Judge (G-Eval Thang 1–5)

- **Faithfulness (Chống ảo giác):** `5.0 / 5.0`
- **Answer Relevance (Đúng trọng tâm):** `4.78 / 5.0`
- **Helpfulness & Naturalness (Tự nhiên & Hữu ích):** `4.89 / 5.0`

## 3. Hiệu Năng Hệ Thống (Latency)

- **Mean:** `6834.39 ms` | **P50:** `7269.94 ms` | **P95:** `8782.94 ms` | **P99:** `9127.24 ms` | **Max:** `9213.32 ms`

## 4. Kết Quả Theo Nhóm Kịch Bản

| Nhóm (Category) | Pass / Total | Pass Rate |
|---|---:|---:|
| `chat` | 1 / 1 | 100.0% |
| `compare` | 1 / 1 | 100.0% |
| `movie_qa` | 1 / 1 | 100.0% |
| `multi_turn_context` | 1 / 1 | 100.0% |
| `personalization` | 1 / 1 | 100.0% |
| `recommend_direct` | 1 / 1 | 100.0% |
| `recommend_filter` | 1 / 1 | 100.0% |
| `recommend_hybrid` | 1 / 1 | 100.0% |
| `recommend_semantic` | 1 / 1 | 100.0% |
| `safety_edge` | 1 / 1 | 100.0% |

## 5. Chi Tiết Các Case Chưa Đạt (Nếu Có)

Tất cả test cases đều vượt qua (**100% PASS**).
