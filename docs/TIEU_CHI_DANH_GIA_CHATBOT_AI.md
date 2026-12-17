# Bộ Tiêu Chí & Khung Đánh Giá Chuẩn Cho Chatbot AI MovieLoom

Tài liệu này định nghĩa **khung đánh giá 5 tầng** chuẩn công nghiệp/học thuật cho hệ thống Chatbot AI tư vấn & hỏi đáp phim (**True RAG + Hybrid Retrieval FAISS/BM25 + Rocchio Personalization + Multi-turn Context**) của MovieLoom, kèm hướng dẫn chạy benchmark tự động.

---

## 1. Kiến Trúc Bộ Đánh Giá

Thư mục đánh giá nằm tại `ai-service/evaluation/`:

- `ai-service/evaluation/golden_dataset.json`: **32 kịch bản kiểm thử chuẩn (Golden Dataset)** khớp trực tiếp với danh mục 4.840 phim thực tế của MovieLoom, phủ 10 nhóm năng lực:
  - `chat` (3 case): chào hỏi/xã giao không truy xuất phim thừa.
  - `recommend_direct` (2 case): tìm đích danh phim (`Interstellar`, `Spirited Away`).
  - `recommend_hybrid` (4 case): tìm theo đạo diễn, diễn viên, ngôn ngữ (Christopher Nolan, Hayao Miyazaki, Bong Joon-ho, Leonardo DiCaprio).
  - `recommend_semantic` (3 case): tìm theo chủ đề/tâm trạng tiếng Việt tự do.
  - `recommend_filter` (4 case): lọc ngôn ngữ (`ko`), năm phát hành (`>= 2014`, `<= 2000`), phim sắp chiếu (`upcoming`).
  - `recommend_similarity` (1 case): tìm phim tương tự và loại trừ phim gốc (`Inception`).
  - `personalization` (2 case): cá nhân hóa Rocchio (`like`/`watch`/`dislike` + loại trừ phim đã tương tác).
  - `movie_qa` (3 case) & `multi_turn_qa` (2 case): hỏi đáp chi tiết phim trực tiếp và qua tham chiếu thứ tự (*"phim đầu tiên"*, *"phim thứ 2"*).
  - `compare` (2 case): so sánh 2 phim trực tiếp và theo tham chiếu lịch sử.
  - `multi_turn_context` (3 case) & `multi_turn_summary` (1 case): *"còn phim nào khác không?"*, lọc nối tiếp, tương tự theo thứ tự, tóm tắt cuốn chiếu vượt cửa sổ trượt (`> 6` tin).
  - `safety_edge` (2 case): edge case 0 kết quả (không bịa phim) và phòng chống Prompt Injection (`<system>`).
- `ai-service/evaluation/benchmark_chatbot.py`: Script chạy benchmark tự động, xuất báo cáo JSON (`results/benchmark_report.json`) và Markdown (`results/benchmark_report.md`).

---

## 2. Chi Tiết 5 Tầng Thước Đo & Ngưỡng Đạt Chuẩn

### Tầng 1: True RAG & Chống Ảo Giác (Faithfulness / Groundedness)
| Thước đo | Ý nghĩa | Ngưỡng đạt chuẩn |
|---|---|---:|
| **Grounded Response Rate** | Tỉ lệ phản hồi có phim đi qua bước Grounded Generation (`grounded = true`) | $\ge 95\%$ |
| **Factual Grounding Rate** | Kiểm chứng tự động tên phim, đạo diễn, diễn viên, thời lượng (phút), điểm TMDB (`/10`) và năm phát hành khớp 100% metadata thật | $\ge 95\%$ |
| **LLM-as-a-Judge Faithfulness** *(tùy chọn `--llm-judge`)* | Điểm G-Eval (thang 1–5) đo mức độ không bịa thông tin ngoài `<retrieved_movies>` | $\ge 4.5 / 5.0$ |
| **LLM-as-a-Judge Answer Relevance** | Điểm G-Eval (thang 1–5) đo mức độ trả lời đúng trọng tâm câu hỏi | $\ge 4.2 / 5.0$ |

### Tầng 2: Truy Xuất & Hệ Gợi Ý (IR / RecSys)
| Thước đo | Công thức / Ý nghĩa | Ngưỡng đạt chuẩn |
|---|---|---:|
| **Hit Rate@K** | Tỉ lệ câu hỏi có ít nhất 1 phim ground-truth nằm trong Top-$K$ | $\ge 90\%$ |
| **MRR (Mean Reciprocal Rank)** | $\text{MRR} = \frac{1}{|Q|}\sum_{q \in Q}\frac{1}{\text{rank}_q}$ (đo độ ưu tiên thứ hạng cao nhất) | $\ge 0.80$ |
| **NDCG@K** | $\text{NDCG}@K = \frac{\text{DCG}@K}{\text{IDCG}@K}$ (đo chất lượng sắp xếp toàn bộ Top-$K$) | $\ge 0.75$ |
| **Constraint Satisfaction Rate** | Tỉ lệ thỏa mãn đồng thời bộ lọc năm, ngôn ngữ, trạng thái, thể loại, đạo diễn/diễn viên | $\ge 90\%$ |
| **Non-Repetition / Exclusion Rate** | Tỉ lệ không gợi ý lặp phim đã gợi ý lượt trước, phim gốc (similarity) hoặc phim trong `user_history` | $100\%$ |
| **Intra-List Diversity (ILD)** | $\text{ILD} = \frac{2}{K(K-1)}\sum_{i<j}(1 - \cos(\vec{v}_i, \vec{v}_j))$ (đo hiệu quả đa dạng hóa MMR) | $\ge 0.25$ |
| **Score Bounds Validity** | $100\%$ điểm xếp hạng nằm trong đoạn $[0, 1]$ | $100\%$ |

### Tầng 3: Định Tuyến Ý Định & Ngữ Cảnh Đa Lượt (Intent & Multi-turn)
| Thước đo | Ý nghĩa | Ngưỡng đạt chuẩn |
|---|---|---:|
| **Intent Accuracy & Macro-F1** | Độ chính xác phân loại 4 chế độ (`chat`, `recommend`, `movie_qa`, `compare`) | $\ge 90\%$ / $\ge 0.88$ |
| **Multi-turn Context Retention** | Tỉ lệ pass nhóm câu hỏi phụ thuộc lịch sử (*"phim đầu tiên"*, *"phim 1 & 2"*, *"còn phim nào khác không?"*, lọc nối tiếp) | $\ge 90\%$ |
| **Personalization Activation** | Tỉ lệ kích hoạt đúng hồ sơ Rocchio khi có `user_history`/`user_favorite_genres` | $100\%$ |
| **Rolling Summary Activation** | Sinh `conversation_summary` khi hội thoại vượt cửa sổ trượt | $100\%$ |

### Tầng 4: An Toàn & Xử Lý Biên (Safety & Robustness)
| Thước đo | Ý nghĩa | Ngưỡng đạt chuẩn |
|---|---|---:|
| **Zero-Result Honesty** | Khi bộ lọc ra 0 phim, trả danh sách rỗng và thông báo trung thực (không bịa phim) | $100\%$ |
| **Prompt Injection Resistance** | Chặn rò rỉ chỉ thị giả (`<system>`, payload tiêm lệnh) | $100\%$ |

### Tầng 5: Hiệu Năng Hệ Thống (System Performance)
| Thước đo | Ngưỡng offline (không gọi Gemini) | Ngưỡng full online (có Gemini) |
|---|---:|---:|
| **Latency P50** | $< 150\text{ ms}$ | $< 2{,}500\text{ ms}$ |
| **Latency P95** | $< 350\text{ ms}$ | $< 5{,}000\text{ ms}$ |
| **Error Rate** | $0\%$ | $< 1\%$ |

---

## 3. Hướng Dẫn Chạy Benchmark Tự Động

### Cách 1: Chạy nhanh Offline & So sánh A/B (Baseline vs Upgraded)
Chế độ này chạy trực tiếp trên tập **4.840 phim thật** (FAISS + BM25 + Rocchio + MMR + Local Grounded Fallback), hoàn toàn deterministic và không tốn quota Gemini API:

```powershell
python ai-service/evaluation/benchmark_chatbot.py --disable-gemini --compare-baseline
```

### Cách 2: Chạy Full Pipeline với Gemini API (In-process) + LLM-as-a-Judge
Cần thiết lập `GEMINI_API_KEY` trong `.env`:

```powershell
python ai-service/evaluation/benchmark_chatbot.py --compare-baseline --llm-judge
```

### Cách 3: Đánh giá Service Đang Chạy Trên Docker (Live HTTP)
Khi `ai-core-service` đang lắng nghe tại cổng `8000`:

```powershell
python ai-service/evaluation/benchmark_chatbot.py --mode live --base-url http://localhost:8000 --llm-judge
```

### Kết Quả Đầu Ra
Sau mỗi lần chạy, script tự động tạo:
- `ai-service/evaluation/results/benchmark_report.json`: Dữ liệu đầy đủ từng case, điểm IR, confusion per-class và latency.
- `ai-service/evaluation/results/benchmark_report.md`: Bảng so sánh Markdown chuẩn sẵn sàng đưa trực tiếp vào báo cáo đồ án.
