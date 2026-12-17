# Báo Cáo Tiến Độ Tuần: Chức Năng & Đánh Giá Chatbot AI MovieLoom

## 1. Các Chức Năng Chính Của Chatbot AI

Chatbot đóng vai trò trợ lý tư vấn phim thông minh trên toàn bộ website (trừ trang đăng nhập/quản trị), gồm **5 nhóm chức năng chính**:

1. **Tìm kiếm & Gợi ý phim thông minh (Hybrid Search):**
   - Hiểu cả mô tả tự nhiên/tâm trạng (tìm kiếm ngữ nghĩa **FAISS**) lẫn tên phim, đạo diễn, diễn viên (tìm kiếm từ khóa **BM25 + RRF**).
   - Tự động lọc theo điều kiện người dùng yêu cầu: **năm phát hành**, **quốc gia/ngôn ngữ** (Hàn, Nhật, Việt, Trung...), **trạng thái** (sắp chiếu/đã chiếu), đồng thời cân bằng độ đa dạng kết quả (**MMR**).
2. **Hỏi đáp chi tiết & So sánh phim chuẩn xác (True RAG):**
   - Tự động phân loại 4 chế độ xử lý: trò chuyện xã giao (`chat`), gợi ý phim (`recommend`), hỏi chi tiết 1 phim (`movie_qa`) và so sánh nhiều phim (`compare`).
   - Tra cứu dữ liệu thật từ database (điểm TMDB, thời lượng, đạo diễn, diễn viên, tóm tắt) trước khi sinh câu trả lời, giúp **không bịa thông tin**.
3. **Hội thoại đa lượt & Ghi nhớ ngữ cảnh:**
   - Giữ ngữ cảnh qua nhiều lượt chat (nhớ 6 tin gần nhất + tự động tóm tắt các tin cũ hơn khi chat dài).
   - Hiểu các câu hỏi nối tiếp như *"Còn phim nào khác không?"*, *"Lọc sau năm 2020"*, *"Phim thứ 2 nói về gì?"*, *"Giống phim đầu tiên"* và tự động loại trừ các phim đã gợi ý trước đó.
4. **Cá nhân hóa theo gu người dùng (Rocchio):**
   - Khi người dùng đăng nhập, hệ thống tự tổng hợp lịch sử **thích / đã xem / không thích** để suy luận Top 3 thể loại yêu thích, điều chỉnh kết quả gợi ý sát gu cá nhân hơn và ẩn các phim người dùng đã xem.
5. **An toàn, ổn định & Trải nghiệm người dùng:**
   - Tự lọc thẻ lạ chống **prompt injection**, trung thực báo không tìm thấy khi kho không có phim phù hợp (không bịa phim).
   - Có cơ chế dự phòng cục bộ tự tổng hợp câu trả lời nếu Gemini API bị timeout hoặc hết hạn mức.
   - Giao diện lưu phiên chat khi chuyển trang, tự reset khi đổi tài khoản và có sẵn các chip gợi ý câu hỏi nhanh.

---

## 2. Kết Quả Kiểm Thử & Đánh Giá Độ Chính Xác

- **Kiểm thử đơn vị (Unit Test):** Đạt **52/52 test PASS** trên cả 3 service liên quan (`ai-service`: 17, `movie-service`: 18, `interaction-service`: 17).
- **Đánh giá độ chính xác trên bộ 32 kịch bản chuẩn** *(chế độ kiểm tra lõi Offline, đối chứng với cấu hình cơ bản ban đầu chưa có RAG/ngữ cảnh)*:

| Tiêu chí đánh giá | Cấu hình cơ bản | Cấu hình hoàn chỉnh | Ý nghĩa |
|---| :---: | :---: |---|
| **Tỷ lệ đạt tổng thể** | `15.6%` (5/32) | **`100.0%` (32/32)** | Đáp ứng đúng toàn bộ yêu cầu của 32 kịch bản |
| **Chống ảo giác & bám sát DB** | `0.0%` | **`100.0%`** | Trả lời đúng điểm TMDB, thời lượng, đạo diễn từ DB |
| **Tìm đúng phim (Hit Rate@K)** | `69.2%` | **`100.0%`** | Top-5 gợi ý luôn có phim đúng ý người dùng |
| **Thứ hạng phim chuẩn (MRR / NDCG)** | `0.64` / `0.61` | **`1.00` / `0.94`** | Phim đúng nhất luôn đứng #1; Top-5 sắp xếp chuẩn |
| **Tuân thủ lọc & không lặp phim** | `76.9%` | **`100.0%`** | Lọc đúng năm/quốc gia, không lặp phim cũ/đã xem |
| **Độ đa dạng (ILD)** | `0.45` | **`0.39`** | Kết quả vừa đúng chủ đề vừa đa dạng (mức tốt $\ge 0.25$) |
| **Hiểu ý định (Intent Macro-F1)** | `0.47` | **`1.00`** | Phân biệt chuẩn 4 chế độ (chào, gợi ý, hỏi đáp, so sánh) |
| **Nhớ nhiều lượt & Cá nhân hóa** | `0.0%` | **`100.0%`** | Trả lời được câu nối tiếp, bật cá nhân hóa và tóm tắt hội thoại dài |
| **An toàn & Tốc độ lõi** | — | **`100%` an toàn / `52.9 ms`** | Chặn prompt injection, không bịa khi 0 kết quả; `P95 = 250.8 ms` |

---

## 3. Việc Tiếp Theo

- Chạy bổ sung lượt đánh giá **Online (`--llm-judge`)** có bật Gemini để chấm điểm độ tự nhiên của câu trả lời tiếng Việt (thang `1–5`).
- Đưa toàn bộ số liệu và kết quả đánh giá vào báo cáo đồ án chính thức.

---

## 4. Gợi Ý Trình Bày Miệng (~45 giây)

> *"Thưa thầy, tuần này em đã hoàn thiện và kiểm thử đầy đủ các chức năng của Chatbot AI MovieLoom. Hiện Chatbot đáp ứng được 5 nhóm chức năng chính: tìm kiếm kết hợp ngữ nghĩa và từ khóa theo tên đạo diễn/diễn viên/lọc năm-quốc gia; hỏi đáp chi tiết và so sánh phim trực tiếp từ database theo cơ chế True RAG để không bịa thông tin; nhớ ngữ cảnh hội thoại nhiều lượt; cá nhân hóa gợi ý theo lịch sử xem của từng tài khoản; và có cơ chế chống prompt injection cũng như dự phòng khi API quá tải.*
> *Về kiểm chứng, toàn bộ 52 unit test đều pass. Em cũng chạy đánh giá trên 32 kịch bản chuẩn và đạt 100% các tiêu chí về độ chính xác dữ liệu thật, tìm đúng phim top 1 (`MRR = 1.0`), nhớ hội thoại nhiều lượt và tốc độ xử lý lõi khoảng 53 ms/câu. Tuần tới em sẽ chạy thêm bước chấm độ tự nhiên câu trả lời khi bật Gemini online để hoàn thiện phần báo cáo ạ."*
