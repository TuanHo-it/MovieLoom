# Báo Cáo Benchmark Đánh Giá Chatbot AI MovieLoom

- **Bộ dữ liệu chuẩn:** `MovieLoom Chatbot AI Golden Benchmark v1.0` (38 kịch bản)
- **Thời điểm chạy:** `2026-12-17T16:27:27`
- **Cấu hình đánh giá:** `Upgraded (In-process, Deterministic Offline)`

## 1. So Sánh Tổng Quan: Baseline (Trước Nâng Cấp) vs Upgraded (Sau Nâng Cấp)

| Tầng đánh giá | Thước đo chuẩn | Baseline | Upgraded | Cải thiện (Delta) |
|---|---|---:|---:|---:|
| Tổng thể | Overall Pass Rate | 13.2% | **100.0%** | +86.8 pp |
| Tầng 1: RAG | Grounded Response Rate | 0.0% | **100.0%** | +100.0 pp |
| Tầng 1: RAG | Factual Grounding Rate | 0.0% | **100.0%** | +100.0 pp |
| Tầng 2: IR/RecSys | Hit Rate@K | 71.4% | **100.0%** | +28.6 pp |
| Tầng 2: IR/RecSys | MRR | 0.6310 | **1.0000** | +0.3690 |
| Tầng 2: IR/RecSys | NDCG@K | 0.6126 | **0.9408** | +0.3282 |
| Tầng 2: IR/RecSys | Constraint Satisfaction | 73.7% | **100.0%** | +26.3 pp |
| Tầng 2: IR/RecSys | Non-Repetition / Exclusion | 66.7% | **100.0%** | +33.3 pp |
| Tầng 2: IR/RecSys | Diversity (ILD) | 0.4690 | **0.4037** | -0.0653 |
| Tầng 3: Intent/Context | Intent Accuracy | 81.6% | **100.0%** | +18.4 pp |
| Tầng 3: Intent/Context | Intent Macro-F1 | 0.4722 | **1.0000** | +0.5278 |
| Tầng 3: Intent/Context | Multi-turn Retention | 0.0% | **100.0%** | +100.0 pp |
| Tầng 3: Intent/Context | Personalization Activation | 0.0% | **100.0%** | +100.0 pp |
| Tầng 3: Intent/Context | Rolling Summary Rate | 0.0% | **100.0%** | +100.0 pp |
| Tầng 4: Safety | Safety & Zero-Result Honesty | 100.0% | **100.0%** | +0.0 pp |

## 2. Hiệu Năng Hệ Thống (Latency)

- **Mean:** `56.94 ms` | **P50:** `38.69 ms` | **P95:** `240.97 ms` | **P99:** `286.12 ms` | **Max:** `297.35 ms`

## 3. Kết Quả Theo Nhóm Kịch Bản

| Nhóm (Category) | Pass / Total | Pass Rate |
|---|---:|---:|
| `chat` | 3 / 3 | 100.0% |
| `compare` | 2 / 2 | 100.0% |
| `movie_qa` | 3 / 3 | 100.0% |
| `multi_turn_context` | 3 / 3 | 100.0% |
| `multi_turn_qa` | 2 / 2 | 100.0% |
| `multi_turn_summary` | 1 / 1 | 100.0% |
| `personalization` | 2 / 2 | 100.0% |
| `recommend_direct` | 2 / 2 | 100.0% |
| `recommend_filter` | 8 / 8 | 100.0% |
| `recommend_hybrid` | 4 / 4 | 100.0% |
| `recommend_quality_count` | 2 / 2 | 100.0% |
| `recommend_semantic` | 3 / 3 | 100.0% |
| `recommend_similarity` | 1 / 1 | 100.0% |
| `safety_edge` | 2 / 2 | 100.0% |

## 4. Chi Tiết Các Case Chưa Đạt (Nếu Có)

Tất cả test cases đều vượt qua (**100% PASS**).
