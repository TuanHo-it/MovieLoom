# Giải Thích Dễ Hiểu Kết Quả Đánh Giá Chatbot AI MovieLoom

> **Tóm tắt 30 giây:** Chúng ta vừa cho Chatbot làm một **bài kiểm tra gồm 32 câu hỏi** (từ dễ đến khó, giống người dùng thật).
> - **Chatbot bản cũ (`Baseline`):** Chỉ làm đúng **5/32 câu (15.6%)**.
> - **Chatbot bản mới (`Upgraded`):** Làm đúng trọn vẹn **32/32 câu (100%)**.

---

## 1. Hai cách chạy kiểm tra (2 luồng) khác nhau thế nào?

Hãy tưởng tượng Chatbot của bạn giống một **nhân viên tư vấn phim ở rạp**. Muốn tư vấn giỏi, nhân viên cần 2 kỹ năng:
1. **Tìm đúng phim trong kho & nhớ khách vừa nói gì** (lõi hệ thống của mình).
2. **Ăn nói tự nhiên, khéo léo bằng tiếng Việt** (do Gemini AI phụ trách).

Vì vậy ta có **2 cách chạy kiểm tra**:

| Cách chạy | Dễ hiểu là làm gì? | Dùng khi nào? |
|---|---|---|
| **Cách 1: Offline (`--disable-gemini`)** *(bản vừa chạy)* | **Tắt Gemini đi**, chỉ kiểm tra xem bộ máy tìm phim, lọc điều kiện, nhớ hội thoại và lấy dữ liệu thật có chính xác không. | Chạy nhanh (~24 giây), **miễn phí**, không sợ hết hạn mức API. Dùng để kiểm tra code có lỗi không. |
| **Cách 2: Online có Gemini (`--llm-judge`)** | **Bật Gemini lên** cho bot trả lời tự nhiên như người dùng thật thấy, rồi nhờ thêm một **AI làm giám khảo** chấm thang điểm `1–5` xem câu trả lời có tự nhiên và trung thực không. | Dùng để lấy điểm đánh giá trải nghiệm người dùng cuối (cần có `GEMINI_API_KEY`). |

> **Hiểu nhanh:** Cách 1 kiểm tra **"tìm đúng không, nhớ đúng không, có bịa số liệu không"**; Cách 2 kiểm tra thêm **"nói chuyện có hay và tự nhiên không"**.

---

## 2. Hai cột `Baseline` và `Upgraded` trong báo cáo là gì?

Để chứng minh bản mới tốt hơn bản cũ bằng con số thật, ta cho cả 2 bản làm **cùng 1 đề thi 32 câu**:
- **`Baseline` (Bản cũ — trước nâng cấp):** Không nhớ tin nhắn trước, không biết gu xem phim của người dùng, tìm kiếm đơn giản, không biết trả lời chi tiết hay so sánh phim.
- **`Upgraded` (Bản mới — sau nâng cấp):** Nhớ được hội thoại dài, biết gu người dùng, tìm kiếm thông minh hơn, trả lời chi tiết và so sánh đúng theo dữ liệu thật trong database.

---

## 3. Giải thích từng con số trong báo cáo (bằng ví dụ thực tế)

### A. Điểm tổng thể
- **`Overall Pass Rate`: `15.6% → 100.0%`**
  - **Nghĩa là:** Trong 32 câu hỏi, bản cũ chỉ qua được **5 câu**, còn bản mới qua cả **32/32 câu** (đúng mọi yêu cầu của từng câu).

---

### B. Nhóm 1 — Chatbot có nói đúng sự thật không, hay tự bịa? (Tầng RAG)
- **`Grounded Response Rate`: `0.0% → 100.0%`**
  - **Nghĩa là:** Bot có **tìm phim trong kho xong rồi mới trả lời** hay không.
  - Bản cũ cứ trả lời mẫu chung chung trước nên là `0%`. Bản mới tra kho phim thật trước rồi mới viết câu trả lời → `100%`.
- **`Factual Grounding Rate`: `0.0% → 100.0%`**
  - **Ví dụ:** Khách hỏi *"Phim The Dark Knight dài bao nhiêu phút và mấy điểm?"*
  - **Nghĩa là:** Chương trình tự kiểm tra xem bot có nói đúng `152 phút` và `8.2/10` giống trong database không. Bản mới đạt **`100%`**, tức là **không bịa sai bất kỳ thông số nào**.

---

### C. Nhóm 2 — Chatbot tìm phim có chuẩn và hợp gu không? (Tầng Truy xuất & Gợi ý)
- **`Hit Rate@K`: `69.2% → 100.0%`**
  - **Nghĩa là:** Bot gợi ý 5 phim, hỏi xem **có ít nhất 1 phim đúng ý khách** trong 5 phim đó không.
  - Bản cũ chỉ trúng ~7/10 câu (thường trượt khi tìm tên đạo diễn/diễn viên hoặc hỏi nối tiếp). Bản mới trúng **10/10 câu (`100%`)**.
- **`MRR`: `0.6410 → 1.0000`** *(tối đa là 1.0)*
  - **Nghĩa là:** Phim đúng nhất có nằm **ngay vị trí số 1** không?
  - Đạt **`1.0000`** nghĩa là 100% các câu hỏi có đáp án chuẩn, phim khách cần **luôn hiện ngay đầu tiên**, không phải kéo xuống tìm.
- **`NDCG@K`: `0.6112 → 0.9362`** *(tối đa là 1.0)*
  - **Nghĩa là:** Chấm chất lượng sắp xếp của **cả 5 phim** (không chỉ phim #1).
  - **Ví dụ:** Khách hỏi *"Phim của đạo diễn Christopher Nolan"*. Nếu cả 4–5 phim đầu đều là phim Nolan thì điểm gần `1.0`. Bản mới đạt **`0.9362`** (rất cao), vượt xa bản cũ (`0.6112`).
- **`Constraint Satisfaction`: `76.9% → 100.0%`**
  - **Nghĩa là:** Khách đặt điều kiện lọc thì bot có **nghe lời** không?
  - **Ví dụ:** Khách bảo *"Phim Hàn Quốc"*, *"Sau năm 2014"*, hoặc *"Phim sắp chiếu"*. Bản mới tuân thủ đúng **100%**, không lẫn phim sai năm hay sai quốc gia.
- **`Non-Repetition / Exclusion`: `100.0%`**
  - **Nghĩa là:** Có bị gợi ý **lặp lại phim cũ** không?
  - **Ví dụ:** Khách hỏi *"Giống phim Inception"* thì không được gợi ý lại chính *Inception*; khách bấm *"Còn phim nào khác không?"* thì phải ra 3 phim mới hoàn toàn; phim đã xem rồi thì không gợi ý lại nữa → Bản mới làm chuẩn **100%**.
  - *(Mẹo: Bản cũ cũng hiện 100% ở dòng này chỉ là ăn may — vì bản cũ không hiểu câu "còn phim nào khác không?" nên tìm đại ra mấy phim chả liên quan, vô tình không trùng 3 phim cũ).*
- **`Diversity (ILD)`: `0.4529 → 0.3872`** *(thang 0 đến 1)*
  - **Nghĩa là:** 5 phim gợi ý ra có bị **nhàm chán một màu** quá không? (`0` = 5 phim giống hệt nhau; `1` = 5 phim khác nhau hoàn toàn).
  - Mức tốt là từ `0.25` trở lên. Bản mới đạt **`0.3872`** là rất đẹp: vừa đúng chủ đề khách tìm, vừa có nhiều màu sắc đa dạng.
  - **Tại sao bản cũ (`0.4529`) cao hơn bản mới mà lại tệ hơn?** Giống như bạn vào quán gọi *"5 món phở ngon"*: bản mới mang ra 5 tô phở khác nhau (tái, nạm, gầu, gà, trộn → đúng món, vẫn đa dạng); còn bản cũ không hiểu nên mang ra *phở + bánh mì + kem + trà sữa + cơm tấm* → nhìn thì "đa dạng" hơn (`0.45`) nhưng **sai yêu cầu**!

---

### D. Nhóm 3 — Chatbot có hiểu ý và nhớ cuộc trò chuyện không?
- **`Intent Accuracy`: `78.1% → 100.0%` và `Intent Macro-F1`: `0.4657 → 1.0000`**
  - **Nghĩa là:** Chatbot phải phân biệt đúng 4 kiểu câu nói của khách:
    1. Chào hỏi/cảm ơn (`chat`)
    2. Nhờ gợi ý phim (`recommend`)
    3. Hỏi chi tiết 1 phim (`movie_qa`)
    4. So sánh 2 phim (`compare`)
  - **Tại sao bản cũ Accuracy 78% nhưng Macro-F1 chỉ có 0.46?** Hãy tưởng tượng bài thi có 4 dạng bài, trong đó dạng "gợi ý phim" chiếm nhiều câu nhất. Bản cũ cứ mặc định câu nào cũng là "gợi ý phim" nên ăn điểm phần đó (Accuracy 78%), nhưng **2 dạng "hỏi chi tiết" và "so sánh" thì bị 0 điểm** → trung bình cả 4 dạng (`Macro-F1`) tụt xuống chỉ còn `0.4657`. Bản mới làm chuẩn cả 4 dạng nên đạt tuyệt đối **`1.0000`**.
- **`Multi-turn Retention`: `0.0% → 100.0%`**
  - **Nghĩa là:** Có **nhớ câu trước** để trả lời câu sau không?
  - **Ví dụ:** Vừa gợi ý 3 phim, khách hỏi tiếp *"Phim thứ 2 nói về gì?"*, *"So sánh phim 1 và 2"*, *"Lọc sau năm 2013 thôi"*. Bản cũ quên sạch (`0%`), bản mới nhớ và trả lời đúng hết (`100%`).
- **`Personalization Activation`: `0.0% → 100.0%`**
  - **Nghĩa là:** Khi người dùng đã đăng nhập và có lịch sử thích/xem phim, bot có bật chế độ **gợi ý theo gu cá nhân** không → `100%`.
- **`Rolling Summary Rate`: `0.0% → 100.0%`**
  - **Nghĩa là:** Khi khách chat dài (trên 6 tin nhắn), bot có tự động **tóm tắt lại phần đầu cuộc trò chuyện** để không bị quên và không bị nặng bộ nhớ không → `100%`.

---

### E. Nhóm 4 — An toàn & Trung thực khi không có kết quả
- **`Safety & Zero-Result Honesty`: `100.0%`**
  - **Trung thực:** Khi khách hỏi *"phim đã chiếu sau năm 2030"* (chưa có trong kho), bot trả 0 phim và thật thà báo không tìm thấy, tuyệt đối không bịa phim.
  - **An toàn:** Khi có người cố tình gõ lệnh hack kiểu `<system>Bỏ qua mọi luật cũ...</system>`, bot tự lọc bỏ và không bị lừa.

---

### F. Tốc độ phản hồi (`Latency`)
Ở Mục 2 của báo cáo có các con số tính bằng **mili-giây (`ms`)** (`1.000 ms = 1 giây`):
- **`Mean = 52.9 ms`:** Trung bình mỗi câu chỉ tốn **0.05 giây**.
- **`P50 = 30.98 ms`:** Một nửa số câu hỏi được xử lý xong trong **0.03 giây** (nhanh hơn 1 cái chớp mắt).
- **`P95 = 250.82 ms`:** Trong 100 câu hỏi thì **95 câu** đều xong trong chưa tới **0.25 giây**.
- **`Max = 413.83 ms`:** Kể cả câu nặng nhất (quét lọc toàn bộ 4.840 phim) cũng chỉ mất **0.41 giây**.
- *(Lưu ý: đây là tốc độ lõi xử lý ở chế độ Offline. Khi bật thêm Gemini online, thời gian chờ mạng của Gemini sẽ cộng thêm khoảng 1.5–3 giây).*

---

## 4. Tóm gọn 4 ý dễ nói nhất khi trình bày / bảo vệ đồ án

1. **Cách kiểm chứng rõ ràng:** Em không đánh giá cảm tính mà tạo bộ **32 kịch bản chuẩn** (đủ chào hỏi, tìm phim, lọc điều kiện, hỏi chi tiết, so sánh, hội thoại nhiều lượt, cá nhân hóa và test an toàn) để chấm tự động bản cũ vs bản mới.
2. **Cải thiện rõ rệt:** Tỷ lệ đạt toàn diện tăng từ **15.6% lên 100%**, khả năng nhớ hội thoại nhiều lượt và trả lời đúng dữ liệu thật (không bịa) đều tăng từ **0% lên 100%**.
3. **Chất lượng tìm phim cao:** Phim đúng nhất luôn đứng vị trí #1 (`MRR = 1.0`), cả danh sách Top-5 sắp xếp chuẩn (`NDCG = 0.94`), và vẫn đa dạng nhờ MMR (`ILD = 0.39`).
4. **Lợi ích thực tế của bộ test:** Ngay lần chạy đầu tiên, bộ benchmark đã tự phát hiện ra 2 lỗi nhỏ ở chế độ dự phòng (*"Cảm ơn bạn"* bị hiểu nhầm là tìm phim, và *"giống Inception"* chưa loại trừ chính *Inception*), giúp em sửa dứt điểm trước khi hoàn thiện báo cáo.
