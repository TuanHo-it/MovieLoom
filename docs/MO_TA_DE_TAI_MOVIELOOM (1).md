# MÔ TẢ CHI TIẾT ĐỀ TÀI

---

## TÊN ĐỀ TÀI:
### **XÂY DỰNG HỆ THỐNG GỢI Ý PHIM CÁ NHÂN HÓA CHO NỀN TẢNG KHÁM PHÁ PHIM**
*(Personalized Movie Recommendation System for Movie Discovery Platform - MovieLoom)*

---

## 1. Đặt vấn đề & Lý do chọn đề tài

Sự bùng nổ của các nền tảng giải trí trực tuyến mang lại kho nội dung phim ảnh khổng lồ nhưng đồng thời gây ra tình trạng **quá tải thông tin (Information Overload)**, khiến người xem mất nhiều thời gian để tìm kiếm bộ phim thực sự phù hợp. 

Các hệ thống gợi ý (**Recommender Systems**) truyền thống thường gặp phải những rào cản lớn:
1. **Khởi động lạnh (Cold-Start):** Thuật toán Lọc cộng tác (Collaborative Filtering) giảm hiệu quả rõ rệt khi người dùng mới tham gia và chưa có dữ liệu đánh giá.
2. **Thiếu khả năng hiểu ngữ cảnh tức thời:** Khó nắm bắt được nhu cầu xem phim theo tâm trạng, cảm xúc hoặc diễn đạt bằng ngôn ngữ tự nhiên hàng ngày.
3. **Hạn chế trong hành trình trải nghiệm người dùng (Conversion Gap):** Các nền tảng hiện nay phần lớn chỉ dừng lại ở việc tra cứu thông tin, thiếu sự liên kết tới trải nghiệm thực tế như xem trailer, đặt vé rạp hay theo dõi lịch chiếu.

Đề tài **MovieLoom** được xây dựng nhằm giải quyết các hạn chế trên thông qua việc phát triển một nền tảng khám phá phim hiện đại, tích hợp **Hệ thống gợi ý hai giai đoạn (Two-Stage Recommendation Engine)** kết hợp **Trợ lý AI hội thoại (LLM)** và phân hệ **Giả lập đặt vé rạp trực tuyến (Mock Cinema Ticket Vendor)** trên nền tảng **Kiến trúc Vi dịch vụ (Microservices)**.

---

## 2. Mục tiêu đề tài

### 2.1. Đối với người dùng:
- **Khám phá phim đa chiều:** Tra cứu nhanh chóng thông tin chi tiết phim (nội dung, diễn viên, đạo diễn, điểm số, độ phổ biến, trailer YouTube chính thức).
- **Trợ lý ảo AI:** Tìm kiếm và nhận tư vấn phim bằng ngôn ngữ tự nhiên theo tâm trạng, ngữ cảnh; tự động nhận diện và dịch tên phim tiếng Việt sang tiếng Anh.
- **Gợi ý cá nhân hóa:** Nhận danh sách phim đề xuất phù hợp với sở thích cá nhân, kết hợp giữa gu xem phim dài hạn và xu hướng cộng đồng.
- **Trải nghiệm đặt vé:** Chọn cụm rạp đối tác (CGV, Galaxy, Lotte, Beta), chọn suất chiếu, chọn ghế trên sơ đồ trực quan, thanh toán an toàn qua **VNPay Sandbox** và nhận vé điện tử kèm mã QR Code.

### 2.2. Đối với hệ thống phần mềm:
- **Kiến trúc Microservices :** Tách biệt độc lập các dịch vụ nghiệp vụ (Frontend, Core Backend & API Gateway, Ticket Service, AI Recommendation Service).
- **Tính toàn vẹn dữ liệu & Xử lý đồng thời:** Đảm bảo an toàn giao dịch (ACID), chống đặt trùng ghế (**Double-booking / Race Condition**) bằng kỹ thuật khóa dòng dữ liệu (**Row-level Locking** trong MySQL Transaction).
- **Bảo mật:** Xác thực tập trung qua **JWT**, phân quyền người dùng (USER, ADMIN) và mã hóa chữ ký số giao dịch **HMAC-SHA512**.

### 2.3. Đối với thuật toán gợi ý:
- Xây dựng mô hình gợi ý hai giai đoạn (**Two-Stage Recommendation Engine**):
  - *Giai đoạn 1 – Candidate Retrieval:* Rút gọn nhanh kho phim thành tập ứng viên tiềm năng bằng tìm kiếm vector tương đồng qua **FAISS** kết hợp lọc siêu dữ liệu.
  - *Giai đoạn 2 – Personalized Ranking:* Xếp hạng cá nhân hóa bằng mô hình gợi ý lai (**Hybrid Recommendation Framework**) kết hợp giữa **Content-Based Filtering** và **Collaborative Filtering**, tích hợp cơ chế trọng số thích ứng theo mức độ tương tác và tăng cường điểm từ lịch sử đặt vé rạp.
- Giải quyết hiệu quả bài toán **Cold-Start**, đảm bảo hệ thống sẵn sàng phục vụ người dùng mới.

---

## 3. Phạm vi & Giới hạn đề tài

1. **Về nội dung video:** Hệ thống không lưu trữ hay stream phim trực tiếp; giải pháp là khai thác siêu dữ liệu điện ảnh chuẩn và nhúng trailer chính thức từ **YouTube**.
2. **Về phân hệ bán vé rạp:** Do các chuỗi rạp thương mại không cung cấp Public API cho bên thứ ba, đề tài xây dựng phân hệ **Mock Cinema Ticket Vendor Service**:
   - Giả lập trọn vẹn quy trình rạp: suất chiếu, sơ đồ chọn ghế trực quan, thanh toán qua **VNPay Sandbox** và xuất vé QR Code.
   - Hành vi đặt vé thành công được dùng làm **nguồn phản hồi ngầm định có trọng số cao nhất (Implicit Feedback)** để nâng cao độ chính xác cho hệ thống gợi ý AI.

---

## 4. Kiến trúc Hệ thống & Phân chia Dịch vụ

Hệ thống được thiết kế theo kiến trúc Microservices, phân chia thành các dịch vụ độc lập:

1. **Frontend Web Client (`frontend-web` - Port 5173):** Xây dựng bằng React 19, Vite, TailwindCSS v4; cung cấp giao diện khám phá phim, trình phát trailer, khung chat với AI, modal đặt vé 4 bước và quản lý vé cá nhân.
2. **Core Backend & API Gateway  (`backend-service` - Port 8080):** Xây dựng bằng Spring Boot 4.x / Java 21; điểm tiếp nhận tập trung từ Frontend, quản lý xác thực JWT, phân quyền, dữ liệu tài khoản, danh mục phim, đánh giá, quản trị Admin và điều phối proxy đến các dịch vụ nội bộ.
3. **Mock Cinema Ticket Vendor Service (`ticket-service` - Port 8002):** Xây dựng bằng Node.js / Express; quản lý 8 cụm rạp, lịch chiếu, sơ đồ ghế Standard/VIP/Sweetbox, khóa dòng MySQL chống trùng ghế, tích hợp cổng thanh toán VNPay Sandbox (HMAC-SHA512) và phát hành vé QR Code.
4. **AI Recommendation Service (`ai-service` - Port 8000/8001):** Xây dựng bằng Python FastAPI; quản lý vector ngữ nghĩa 384 chiều, tìm kiếm vector qua FAISS, tích hợp Google Gemini LLM để hiểu ý định câu hỏi, thực thi thuật toán Item-based Collaborative Filtering và bộ định tuyến Hybrid ReSys.
5. **Cơ sở dữ liệu trung tâm (`movieloom_db` - MySQL 8.x):** Lưu trữ tập trung đảm bảo tính toàn vẹn ACID cho người dùng, phim ảnh, đánh giá và đơn đặt vé.

---

## 5. Các Chức năng Chính của Hệ thống

- **Quản lý Tài khoản & Phân quyền:** Đăng ký, đăng nhập, bảo mật với JWT, phân quyền USER / ADMIN, quản lý thông tin hồ sơ và lịch sử cá nhân.
- **Khám phá Phim (Discovery Platform):** Tìm kiếm, lọc phim theo danh mục (đang chiếu, sắp chiếu, phổ biến, đánh giá cao), xem chi tiết metadata, xem trailer YouTube nhúng, chấm điểm đánh giá (1–10 sao), quản lý danh sách yêu thích và xem sau.
- **Trợ lý Ảo AI Hội thoại:** Trò chuyện tự nhiên qua Gemini LLM, nhận diện tâm trạng và bối cảnh người xem, tự động dịch tên phim Việt - Anh để tư vấn phim phù hợp.
- **Giả lập Đặt vé & Thanh toán VNPay:** Chọn rạp, suất chiếu, chọn ghế trên sơ đồ trực quan thời gian thực, giao dịch nguyên tử chống đặt trùng ghế, thanh toán qua VNPay Sandbox.
- **Gợi ý Phim Cá nhân hóa:** Hàng phim *"Dành riêng cho bạn"* tự động tổng hợp theo sở thích cá nhân, xu hướng cộng đồng cùng gu và tác phẩm đã đặt vé.
- **Quản trị Hệ thống (Admin Dashboard):** Thống kê số liệu người dùng, phim, lượt đánh giá, doanh thu vé; quản lý danh mục phim (CRUD); đồng bộ phim mới sang AI Service mà không cần restart server.

---

## 6. Quy trình Thuật toán Gợi ý (Recommendation Pipeline)

Quy trình gợi ý phim được tổ chức theo 5 bước xử lý:

1. **Phân tích Ý định & Ngữ cảnh:** Mô hình **Google Gemini LLM** phân tích câu hỏi người dùng, nhận diện tâm trạng, chuẩn hóa tên phim và trích xuất các từ khóa thể loại/nội dung cốt lõi.
2. **Xây dựng Vector Sở thích:** Từ khóa được nhúng thành vector 384 chiều bằng mô hình SentenceTransformer, kết hợp với vector hồ sơ người dùng (Rocchio Profile xây dựng từ các phim đã đánh giá cao và phim đã đặt vé).
3. **Rút gọn Ứng viên (Candidate Retrieval):** Thư viện **FAISS** tìm kiếm vector lân cận nhanh trên toàn bộ kho phim để rút gọn thành danh sách Top-100 ứng viên tiềm năng, kết hợp lọc bỏ các phim người dùng đã xem.
4. **Xếp hạng Cá nhân hóa bằng Mô hình Lai (Hybrid Ranking):** Xếp hạng lại danh sách ứng viên bằng cách kết hợp giữa **Content-Based** (tương đồng nội dung) và **Collaborative Filtering** (tương đồng thị hiếu cộng đồng). Hệ thống sử dụng cơ chế trọng số thích ứng theo số lượng đánh giá của người dùng và cộng điểm thưởng nếu phim phù hợp với sở thích các bộ phim mà người dùng đã đặt vé ngoài rạp (Booking Affinity Boosting).
5. **Đa dạng hóa Danh mục (MMR):** Áp dụng thuật toán **Maximal Marginal Relevance (MMR)** để loại bỏ các phim quá trùng lặp, đảm bảo danh mục đề xuất Top-K xuất ra giao diện vừa đúng sở thích vừa có tính đa dạng.

*Xử lý Cold-Start:* Với người dùng mới chưa có lịch sử đánh giá, hệ thống tự động ưu tiên chế độ Content-Based dựa trên ngữ cảnh hội thoại, tâm trạng tức thời và điểm đánh giá uy tín toàn cục, hệ thống vẫn có thể cung cấp đề xuất cho người dùng mới.

---

## 7. Dữ liệu Sử dụng

- **Dữ liệu Phim:** Sử dụng tập dữ liệu phim điện ảnh chuẩn từ **TMDB (The Movie Database)** với quy mô gần 5,000 bộ phim, đầy đủ thông tin siêu dữ liệu (tiêu đề, tóm tắt, thể loại, diễn viên, đạo diễn, ngày phát hành, trailer YouTube key). Mỗi bộ phim được nhúng sẵn vector đặc trưng 384 chiều.
- **Dữ liệu Tương tác Người dùng:** Thu thập trực tiếp từ quá trình trải nghiệm hệ thống thực tế (lịch sử chấm điểm sao, danh sách yêu thích, lịch sử xem và giao dịch đặt vé).

---

## 8. Tiêu chí Đánh giá Hệ thống Gợi ý (ReSys Evaluation)

Đề tài áp dụng các tiêu chí đánh giá nhằm đo lường hiệu quả của hệ thống gợi ý:

- **Phương pháp thực nghiệm:** Áp dụng phân tách theo chuỗi thời gian (**Temporal Train/Test Split**) để mô phỏng chính xác hành vi người dùng trong thực tế (huấn luyện trên dữ liệu quá khứ, kiểm thử trên tương tác tương lai).
- **Các chỉ số đo lường hiệu quả (dựa trên ma trận nhầm lẫn):**
  - **Độ chuẩn xác (Precision@K):** Tỷ lệ phim được hệ thống gợi ý thực sự đúng với sở thích của người dùng.
  - **Độ bao phủ (Recall@K):** Tỷ lệ các phim phù hợp trong thực tế được hệ thống tìm thấy và đưa vào danh sách đề xuất.
  - **Chỉ số F1-Score@K:** Đánh giá mức độ cân bằng tổng thể giữa độ chính xác và độ bao quát.
  - **Tỷ lệ gợi ý trúng (Hit Rate@K):** Tỷ lệ các lượt gợi ý có ít nhất một tác phẩm người dùng yêu thích.
- **Đánh giá kịch bản Khởi động lạnh (Cold-Start):** Kiểm tra khả năng duy trì hoạt động ổn định và độ chính xác của hệ thống khi người dùng mới chỉ có rất ít hoặc chưa có tương tác ban đầu.
- **Kiểm thử chức năng gợi ý (Functional Testing):** Kiểm tra khả năng hiểu ngữ cảnh và trích xuất từ khóa qua Trợ lý AI, kiểm tra tính thích ứng của danh sách đề xuất khi người dùng phát sinh tương tác mới (đánh giá phim, đặt vé) và tính nhất quán của tiến trình đồng bộ dữ liệu phim sang AI Service.

---

## 9. Đóng góp Dự kiến & Hướng Phát triển

### 9.1. Đóng góp dự kiến:
1. **Kiến trúc phần mềm linh hoạt:** Hiện thực hóa kiến trúc Microservices kết hợp BFF, phân tách ranh giới rõ ràng giữa Gateway xác thực, phân hệ rạp giả lập và các dịch vụ AI, dễ dàng mở rộng và bảo trì.
2. **Hoàn thiện chuỗi trải nghiệm người dùng:** Kết nối liền mạch chu trình từ Khám phá phim $\rightarrow$ Trò chuyện tư vấn AI $\rightarrow$ Xem trailer $\rightarrow$ Đặt vé rạp thanh toán trực tuyến $\rightarrow$ Đánh giá phản hồi.
3. **Mô hình gợi ý hai giai đoạn hiệu quả:** Giải quyết bài toán Cold-Start bằng mô hình Hybrid Recommendation hai giai đoạn có trọng số thích ứng, kết hợp khai thác hành vi đặt vé rạp làm tín hiệu tăng cường sở thích.

### 9.2. Hướng phát triển mở rộng:
- Tích hợp giọng nói thời gian thực (Speech-to-Text / Text-to-Speech) vào trợ lý ảo AI.
- Xây dựng biểu đồ phân tích đa chiều hồ sơ sở thích điện ảnh của người dùng (Radar Chart).
- Định hướng tích hợp **Apache Kafka** để truyền nhận bất đồng bộ sự kiện người dùng và **Redis Cache** nhằm tối ưu hóa độ trễ phản hồi trong điều kiện tải cao.
