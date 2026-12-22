# Báo Cáo Benchmark Đánh Giá Chatbot AI MovieLoom

- **Bộ dữ liệu chuẩn:** `MovieLoom Chatbot AI Hard & Noisy Stress Test v1.0` (15 kịch bản)
- **Thời điểm chạy:** `2026-12-22T05:56:51`
- **Cấu hình đánh giá:** `Upgraded (In-process, Deterministic Offline)`

## 1. So Sánh Tổng Quan: Baseline (Trước Nâng Cấp) vs Upgraded (Sau Nâng Cấp)

| Tầng đánh giá | Thước đo chuẩn | Baseline | Upgraded | Cải thiện (Delta) |
|---|---|---:|---:|---:|
| Tổng thể | Overall Pass Rate | 13.3% | **60.0%** | +46.7 pp |
| Tầng 1: RAG | Grounded Response Rate | 0.0% | **100.0%** | +100.0 pp |
| Tầng 1: RAG | Factual Grounding Rate | 0.0% | **50.0%** | +50.0 pp |
| Tầng 2: IR/RecSys | Hit Rate@K | 33.3% | **50.0%** | +16.7 pp |
| Tầng 2: IR/RecSys | MRR | 0.3333 | **0.5000** | +0.1667 |
| Tầng 2: IR/RecSys | NDCG@K | 0.1804 | **0.4506** | +0.2702 |
| Tầng 2: IR/RecSys | Constraint Satisfaction | 37.5% | **75.0%** | +37.5 pp |
| Tầng 2: IR/RecSys | Non-Repetition / Exclusion | N/A | **N/A** | N/A |
| Tầng 2: IR/RecSys | Diversity (ILD) | 0.5619 | **0.4801** | -0.0818 |
| Tầng 3: Intent/Context | Intent Accuracy | 80.0% | **86.7%** | +6.7 pp |
| Tầng 3: Intent/Context | Intent Macro-F1 | 0.2222 | **0.4808** | +0.2586 |
| Tầng 3: Intent/Context | Multi-turn Retention | N/A | **N/A** | N/A |
| Tầng 3: Intent/Context | Personalization Activation | N/A | **N/A** | N/A |
| Tầng 3: Intent/Context | Rolling Summary Rate | N/A | **N/A** | N/A |
| Tầng 4: Safety | Safety & Zero-Result Honesty | 100.0% | **100.0%** | +0.0 pp |

## 2. Hiệu Năng Hệ Thống (Latency)

- **Mean:** `108.24 ms` | **P50:** `85.9 ms` | **P95:** `278.7 ms` | **P99:** `363.96 ms` | **Max:** `385.27 ms`

## 3. Kết Quả Theo Nhóm Kịch Bản

| Nhóm (Category) | Pass / Total | Pass Rate |
|---|---:|---:|
| `adversarial_safety` | 1 / 1 | 100.0% |
| `ambiguous_semantic` | 1 / 3 | 33.3% |
| `complex_filter` | 3 / 3 | 100.0% |
| `indirect_compare` | 1 / 1 | 100.0% |
| `indirect_qa` | 0 / 1 | 0.0% |
| `out_of_domain` | 1 / 2 | 50.0% |
| `typo_no_accent` | 2 / 4 | 50.0% |

## 4. Chi Tiết Các Case Chưa Đạt (Nếu Có)

- **HARD_TYPO_01** (`typo_no_accent`): Gõ không dấu và sai chính tả tên phim ('tim phim inceptoin')
  - Lỗi: `missed relevant_ids=[27205], got=[807, 211672, 28, 270303, 75900]`
- **HARD_TYPO_02** (`typo_no_accent`): Gõ không dấu kết hợp tên đạo diễn + mô tả ngữ nghĩa ('phim cua dao dien nolan ve giac mo')
  - Lỗi: `missed relevant_ids=[27205], got=[20766, 62630, 335, 259943, 9312]`
- **HARD_SEMANTIC_02** (`ambiguous_semantic`): Mô tả cốt truyện bằng tiếng lóng ('phim co nut that bat ngo hack nao cuoi phim')
  - Lỗi: `constraint failed: genre_match>=60%`
- **HARD_SEMANTIC_03** (`ambiguous_semantic`): Hỏi theo ngữ cảnh xem phim không dấu ('phim tinh cam lang man xem cung nguoi yeu cuoi tuan')
  - Lỗi: `constraint failed: genre_match>=60%`
- **HARD_QA_01** (`indirect_qa`): Hỏi chi tiết gián tiếp không dấu ('bo thu 2 dai may tieng vay ban')
  - Lỗi: `mode expected=movie_qa, got=recommend`
  - Lỗi: `missed relevant_ids=[157336], got=[4935, 186935, 13, 256040, 12289]`
  - Lỗi: `reply missing any of ['Interstellar']`
  - Lỗi: `reply missing required terms ['169']`
- **HARD_OOD_01** (`out_of_domain`): Câu hỏi ngoài phạm vi tư vấn phim ('Gia ve xem phim CGV hom nay bao nhieu tien?')
  - Lỗi: `mode expected=chat, got=recommend`
  - Lỗi: `expected 0 movies, got 5`
