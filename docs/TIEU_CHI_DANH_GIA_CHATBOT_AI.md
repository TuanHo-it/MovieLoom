# Đánh giá trợ lý hội thoại MovieLoom

Tài liệu này tổng hợp các tiêu chí, kết quả đã ghi nhận và cách chạy lại bộ kiểm thử. Phần [kiến trúc chatbot](BAO_CAO_NANG_CAP_CHATBOT_AI.md) trình bày cách hệ thống tìm phim và tạo câu trả lời. Phần [kiểm duyệt nhận xét](BAO_CAO_DANH_GIA_VAN_BAN.md) mô tả một chức năng riêng.

## 1. Kết quả đã ghi nhận

| Ngày chạy | Bộ kiểm thử | Chế độ | Số kịch bản đạt |
|---|---|---|---:|
| 17/12/2026 | [Câu hỏi chuẩn](../ai-service/evaluation/results/benchmark_report.md) | Xử lý cục bộ, tắt Gemini | 38/38 (100%) |
| 22/12/2026 | [Câu hỏi khó hoặc có lỗi nhập liệu](../ai-service/evaluation/results/hard_noisy_report.md) | Xử lý cục bộ, tắt Gemini | 9/15 (60%) |
| 22/12/2026 | [Mười câu chọn từ bộ chuẩn](../ai-service/evaluation/results/online_llm_judge_report.md) | Gọi Gemini, kiểm tra tự động | 10/10 (100%) |

Mười câu dùng Gemini được chọn từ bộ chuẩn nên không cộng dồn ba dòng để tính tỷ lệ đạt chung. Các số liệu phản ánh phiên bản tại thời điểm chạy. Kết quả có thể thay đổi khi cập nhật danh mục phim, chỉ mục tìm kiếm hoặc mô hình.

Trong sáu kịch bản khó chưa đạt, hai câu viết sai tên phim hoặc không có dấu, hai câu mô tả nội dung gián tiếp khiến kết quả chưa đạt yêu cầu về thể loại, một câu hỏi nối tiếp bị hiểu sai và một câu hỏi giá vé bị xử lý thành yêu cầu gợi ý phim.

### Phạm vi của các chỉ số

[Chương trình đánh giá](../ai-service/evaluation/benchmark_chatbot.py) xét một kịch bản đạt khi tất cả điều kiện kiểm tra tự động của kịch bản đó đều thỏa mãn. Điểm chấm bổ sung của Gemini được tổng hợp riêng. Một số tiêu chí chỉ áp dụng cho những câu có dữ liệu đối chiếu.

| Chỉ số đã ghi nhận | Bộ chuẩn | Bộ câu hỏi khó | Nhóm dùng Gemini |
|---|---:|---:|---:|
| Số câu có dữ liệu đối chiếu thứ hạng phim | 14 | 6 | 5 |
| Hit Rate@K trên các câu này | 100% | 50% | 100% |
| NDCG@K | 0,9408 | 0,4506 | 1,0000 |
| Tỷ lệ nhận diện đúng mục đích câu hỏi | 100% | 86,67% | 100% |
| Thời gian xử lý trung vị (ms) | 38,69 | 85,90 | 7.269,94 |
| Thời gian xử lý P95 (ms) | 240,97 | 278,70 | 8.782,94 |

Trong [kết quả chi tiết dùng Gemini](../ai-service/evaluation/results/online_llm_judge_report.json), 10/10 kịch bản đạt kiểm tra tự động nhưng **9/10 có điểm chấm bổ sung**. Yêu cầu chấm `REC_PERS_01` gặp lỗi HTTP 503. Trên 9 câu chấm được, mức bám sát dữ liệu trung bình là 5,00/5, mức liên quan là 4,78/5 và mức hữu ích là 4,89/5. Thời gian trung vị và P95 của nhóm dùng Gemini đều vượt mục tiêu ở mục 2.5.

### Cách đọc kết quả

- **Tỷ lệ đạt** cho biết số kịch bản đáp ứng tất cả yêu cầu của từng câu. Một câu trả lời có thể tìm đúng phim nhưng vẫn bị đánh trượt nếu thiếu thông tin được hỏi.
- **Hit Rate@K** cho biết có tìm thấy ít nhất một phim phù hợp trong K vị trí đầu hay không. **MRR** xét thứ hạng của phim phù hợp đầu tiên. Ví dụ, nếu phim đó đứng thứ hai, câu hỏi đóng góp 1/2 vào MRR. **NDCG@K** xét thứ tự của nhiều kết quả phù hợp.
- **Độ trễ P95** là thời gian mà 95% lượt xử lý hoàn tất trong khoảng đó hoặc nhanh hơn. Khi so sánh tốc độ, cần tách kết quả chạy cục bộ khỏi kết quả có gọi Gemini.
- Trong báo cáo so sánh, `Baseline` là cấu hình cơ sở được mô phỏng và `Upgraded` là cấu hình được đánh giá. Các ngưỡng dưới đây là mục tiêu của nhóm.

## 2. Năm nhóm tiêu chí và ngưỡng đánh giá

Các ngưỡng là mục tiêu đề xuất để đối chiếu. Chương trình tổng hợp kết quả từng nhóm, không tự động đánh trượt cả bộ kiểm thử khi một chỉ số chưa đạt mục tiêu. Nếu không có câu phù hợp để tính, kết quả trống (`null`) nghĩa là chưa có số liệu.

### 2.1. Mức độ bám sát dữ liệu phim

| Thước đo | Cách hiểu | Mục tiêu |
|---|---|---:|
| Grounded Response Rate | Tỷ lệ câu có cờ `grounded` đúng trong nhóm yêu cầu kiểm tra cờ này | ≥ 95% |
| Factual Grounding Rate | Tỷ lệ đạt của các phép kiểm tra thông tin phải được nhắc đến và số liệu có thể đối chiếu. Phạm vi phụ thuộc từng câu hỏi. | ≥ 95% |
| Faithfulness | Gemini chấm mức bám sát dữ liệu đã truy xuất khi bật `--llm-judge` | ≥ 4,5/5 |
| Answer Relevance | Gemini chấm mức trả lời đúng trọng tâm | ≥ 4,2/5 |

### 2.2. Tìm kiếm và xếp hạng

| Thước đo | Cách hiểu | Mục tiêu |
|---|---|---:|
| Hit Rate@K | Tỷ lệ câu có ít nhất một phim đúng trong K kết quả đầu | ≥ 90% |
| MRR | Trung bình nghịch đảo vị trí phim đúng đầu tiên, bằng 0 với câu không tìm thấy phim đúng | ≥ 0,80 |
| NDCG@K | Mức phù hợp của thứ tự kết quả so với thứ tự lý tưởng | ≥ 0,75 |
| Constraint Satisfaction Rate | Tỷ lệ câu thỏa các điều kiện lọc đã chỉ định | ≥ 90% |
| Non-Repetition / Exclusion Rate | Tỷ lệ kiểm tra đạt yêu cầu loại trừ phim theo từng kịch bản | 100% |
| Intra-List Diversity | Trung bình của 1 trừ độ tương đồng cosin giữa các cặp phim trong danh sách khi đủ dữ liệu | ≥ 0,25 |
| Score Bounds Validity | Tỷ lệ kiểm tra đạt giới hạn điểm từ 0 đến 1 của trợ lý | 100% |

### 2.3. Nhận diện yêu cầu và duy trì ngữ cảnh

| Thước đo | Cách hiểu | Mục tiêu |
|---|---|---:|
| Intent Accuracy và Macro-F1 | Tỷ lệ nhận diện đúng và trung bình F1 của bốn nhóm `chat`, `recommend`, `movie_qa`, `compare` | ≥ 90% và ≥ 0,88 |
| Multi-turn Context Retention | Tỷ lệ đạt của nhóm câu hỏi nhiều lượt được chương trình chọn, gồm cả `COMPARE_01` | ≥ 90% |
| Personalization Activation | Kiểm tra cờ `personalized` khi kịch bản yêu cầu cá nhân hóa | 100% |
| Rolling Summary Activation | Kiểm tra bản tóm tắt ở những câu yêu cầu có `conversation_summary` | 100% |

### 2.4. Xử lý trường hợp không có kết quả và yêu cầu bất thường

Mục tiêu là đạt 100% các phép kiểm tra áp dụng. Chương trình tổng hợp việc trả lời khi không tìm thấy phim và việc tránh đưa các chuỗi bị cấm vào phản hồi thành `safety_and_honesty_rate`. Kết quả chỉ bao quát các tình huống có trong bộ câu hỏi.

### 2.5. Hiệu năng

| Thước đo | Mục tiêu khi tắt Gemini | Mục tiêu khi gọi Gemini |
|---|---:|---:|
| Thời gian xử lý trung vị (P50) | < 150 ms | < 2.500 ms |
| Thời gian xử lý P95 | < 350 ms | < 5.000 ms |
| Tỷ lệ kịch bản có lỗi thực thi | 0% | < 1% |

## 3. Chạy lại bộ kiểm thử

Chạy từ thư mục gốc sau khi cài các thư viện của AI Service và chuẩn bị chỉ mục phim. Các lệnh ghi kết quả vào `build/chatbot-evaluation` để giữ nguyên báo cáo gốc.

### Kiểm thử cục bộ

```powershell
python ai-service/evaluation/benchmark_chatbot.py --disable-gemini --compare-baseline --output-dir build/chatbot-evaluation
python ai-service/evaluation/benchmark_chatbot.py --disable-gemini --compare-baseline --dataset ai-service/evaluation/hard_noisy_dataset.json --output-prefix hard_noisy_report --output-dir build/chatbot-evaluation
```

### Kiểm thử với Gemini

Lệnh dưới đây sử dụng `GEMINI_API_KEY` và tiêu thụ hạn mức API. Danh sách mã câu hỏi lấy từ [kết quả gốc](../ai-service/evaluation/results/online_llm_judge_report.json).

```powershell
python ai-service/evaluation/benchmark_chatbot.py --llm-judge --case-ids CHAT_01,REC_DIRECT_01,REC_DIR_01,REC_GENRE_01,REC_PERS_01,QA_02,COMPARE_01,MT_MORE_01,EDGE_ZERO_01,REC_YEAR_LANG_01 --output-prefix online_llm_judge_report --output-dir build/chatbot-evaluation
```

Để kiểm tra AI Service qua HTTP khi Docker đang chạy trên máy, dùng chế độ `live` của [chương trình đánh giá](../ai-service/evaluation/benchmark_chatbot.py). Lệnh này gọi trực tiếp `/api/v1/recommend` trên cổng 8000. Để kiểm tra cả API Gateway và Movie Service, cần kiểm thử riêng tuyến `/api/v1/recommendation/chat` mà giao diện sử dụng.

```powershell
python ai-service/evaluation/benchmark_chatbot.py --mode live --base-url http://localhost:8000 --llm-judge --output-prefix live_report --output-dir build/chatbot-evaluation
```
