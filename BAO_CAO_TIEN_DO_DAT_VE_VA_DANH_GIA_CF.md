# BÁO CÁO TIẾN ĐỘ THỰC HIỆN ĐỒ ÁN TỐT NGHIỆP

## Thông tin chung
- **Tên đề tài:** MovieLoom - Hệ thống gợi ý phim cá nhân hóa dựa trên hội thoại cho nền tảng khám phá phim
- **Sinh viên thực hiện:**
  - Hồ Sỹ Tuấn - 52300077
  - Nguyễn Chí Tâm - 52300060
- **Giảng viên hướng dẫn:** Ths. Võ Văn Thành
- **Thời gian báo cáo:** Ngày 01 tháng 10 năm 2026 (Tuần 5 - Học kỳ 1, Năm học 2026 - 2027)

---

## TỔNG QUAN CÔNG VIỆC THỰC HIỆN TRONG TUẦN

Trong tuần làm việc vừa qua, nhóm nghiên cứu đã tập trung hoàn thành hai khối lượng công việc cốt lõi mang tính đột phá của hệ thống **MovieLoom**, bao gồm cả tầng ứng dụng người dùng và tầng nghiên cứu thuật toán:

1. **Hoàn thiện Phân hệ Đặt vé xem phim & Tích hợp Cổng thanh toán trực tuyến VNPay Sandbox:**
   - Xây dựng hoàn chỉnh luồng đặt vé khép kín (End-to-End Booking Journey) từ giao diện React, tầng Gateway/BFF Spring Boot, Ticket Microservice (Node.js Express) đến cơ sở dữ liệu quan hệ MySQL 8.4.
   - Tích hợp cổng thanh toán quốc gia **VNPay Sandbox API (v2.1.0)** với cơ chế bảo mật chữ ký số HMAC-SHA512, tự động xử lý URL Callback và đối soát giao dịch thời gian thực.
   - Thiết kế cơ chế **Database Transaction & Row-level Locking** nhằm triệt tiêu hoàn toàn xung đột tranh chấp ghế (Race Condition / Double-booking).
   - Quản lý trọn vẹn vòng đời vé điện tử, tự động sinh mã vé định danh duy nhất kèm mã QR Code phục vụ nghiệp vụ soát vé, đồng thời thiết lập nguồn dữ liệu giao dịch vé phục vụ làm **Phản hồi ngầm định trọng số cao nhất (Highest Preference Implicit Feedback)** cho hệ sinh thái gợi ý AI.

2. **Thực hiện Kiểm thử & Đánh giá Thực nghiệm Độ chính xác Thuật toán Collaborative Filtering:**
   - Tiếp thu và triển khai toàn diện định hướng chuyên môn từ Giảng viên hướng dẫn: chuyển đổi phương pháp đánh giá từ chia ngẫu nhiên (Random Split) sang **phân tách theo chuỗi thời gian thực (`created_at`)** với tỷ lệ $80\%$ Huấn luyện (Train) và $20\%$ Kiểm thử (Test) nhằm loại bỏ rò rỉ dữ liệu tương lai (Temporal Data Leakage).
   - Thiết lập chỉ số xếp hạng phân cấp **NDCG@K** ($K = 3, 5, 10$) dựa trên thang điểm số thực 1–10 sao (Graded Relevance), đo lường chính xác năng lực ưu tiên đưa tác phẩm xuất sắc lên đầu danh sách đề xuất.
   - Xây dựng ma trận nhầm lẫn tường minh với công thức chi tiết từng phần tử **$TP$ (True Positive), $FP$ (False Positive), $FN$ (False Negative), $TN$ (True Negative)**, từ đó tính toán chính xác các chỉ số **Precision, Recall, F1-Score, Accuracy, MAE, RMSE và Coverage**.
   - Mở rộng tập dữ liệu thực nghiệm chuẩn từ 50 lượt đánh giá sơ bộ lên **841 lượt đánh giá từ 55 người dùng** trên 34 bộ phim (`benchmark_movie_ratings.sql`), đảm bảo tính ý nghĩa thống kê và độ tin cậy khoa học cao.

---

## NỘI DUNG KỸ THUẬT & KẾT QUẢ ĐẠT ĐƯỢC

---

### PHẦN I: THIẾT KẾ & TRIỂN KHAI PHÂN HỆ ĐẶT VÉ VÀ THANH TOÁN VNPAY SANDBOX

#### 1. Kiến trúc phân hệ Microservices & Mô hình BFF (Backend For Frontend)
Hệ thống đặt vé được kiến trúc hóa theo mô hình phân tán nhiều lớp nhằm tách biệt ranh giới nghiệp vụ (Separation of Concerns), đảm bảo hiệu năng cao và bảo mật tuyệt đối:

```
┌────────────────────────────────────────────────────────────────────────┐
│                   React Frontend (Vite :5173)                          │
│   ├── MovieDetailPage: Nút "🎟 Đặt vé ngay"                           │
│   ├── BookingModal: Quy trình 4 bước (Rạp → Suất chiếu → Ghế → VNPay) │
│   ├── PaymentReturnPage: Xử lý phản hồi từ VNPay & Hiển thị hóa đơn    │
│   └── MyTicketsPage: Quản lý vé điện tử, QR Code & Nghiệp vụ hủy vé    │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ HTTP REST (JWT Bearer Token)
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   Spring Boot Backend Gateway (:8080)                  │
│   ├── API Gateway / BFF (BookingProxyController)                       │
│   ├── Xác thực & Phân quyền bảo mật (JwtAuthenticationFilter)          │
│   ├── Quản lý Hồ sơ người dùng, Đánh giá & Lịch sử tương tác          │
│   └── TicketServiceClient: Proxy trung chuyển yêu cầu nội bộ          │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ HTTP REST nội bộ
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   Ticket Service (Node.js Express :8002)               │
│   ├── Quản lý 8 cụm rạp đối tác (CGV, Galaxy, Lotte, Beta) & Suất chiếu│
│   ├── Layout engine: Sơ đồ ghế Standard, VIP, Sweetbox                 │
│   ├── Quản lý giao dịch MySQL Transaction (Khóa & Giữ ghế nguyên tử)   │
│   └── VNPay Integration Module: Sinh URL & Xác thực Checksum SHA512     │
└───────────────────┬────────────────────────────────┬───────────────────┘
                    │ TCP :3306                      │ HTTPS Redirect
                    ▼                                ▼
┌────────────────────────────────────┐ ┌─────────────────────────────────┐
│     MySQL 8.4 (movieloom_db)       │ │     Cổng VNPay Sandbox          │
│  - bookings (Đơn vé & Thanh toán)  │ │  (https://sandbox.vnpayment.vn) │
│  - booking_seats (Ghế & Trạng thái)│ │  - Thẻ test NCB, OTP 123456     │
└────────────────────────────────────┘ └─────────────────────────────────┘
```

- **React Client:** Cung cấp trải nghiệm người dùng mượt mà với Modal đặt vé động, cho phép chọn cụm rạp, ngày chiếu, suất chiếu và sơ đồ ghế thời gian thực.
- **Spring Boot Gateway:** Đóng vai trò Backend For Frontend (BFF), kiểm tra tính hợp lệ của JWT Token, bảo vệ dữ liệu người dùng và đóng vai trò Reverse Proxy an toàn trước khi điều hướng tới Ticket Service.
- **Ticket Service:** Chịu trách nhiệm toàn bộ logic đặt vé, quản lý rạp chiếu, kiểm tra xung đột ghế và giao tiếp trực tiếp với cổng thanh toán VNPay.

#### 2. Thiết kế Cơ sở dữ liệu & Cơ chế Transaction Chống Đặt Trùng Ghế
Để đảm bảo tính toàn vẹn dữ liệu theo tiêu chuẩn ACID, hai bảng dữ liệu quan hệ được xây dựng trong MySQL 8.4 (`movieloom_db`):
- **Bảng `bookings`:** Quản lý mã đơn vé (`id`, ví dụ: `BKMUE47C2D`), thông tin phim, suất chiếu, tổng số tiền (`total_amount`), trạng thái thanh toán (`UNPAID`, `PAID`, `FAILED`), trạng thái đơn (`PENDING_PAYMENT`, `CONFIRMED`, `CANCELLED`), mã giao dịch ngân hàng và chuỗi QR Code vé điện tử.
- **Bảng `booking_seats`:** Quản lý chi tiết từng vị trí ghế (`seat_code`, `seat_type`, `price`, `status`) liên kết ngoại với `bookings(id)`.

**Cơ chế chống đặt trùng ghế (Race Condition Mitigation):**
Khi nhận được yêu cầu đặt chỗ từ người dùng, Ticket Service mở một **MySQL Database Transaction**:
1. Khóa và kiểm tra trạng thái các ghế yêu cầu trên suất chiếu mục tiêu:
   ```sql
   SELECT seat_code, status FROM booking_seats 
   WHERE showtime_id = ? AND seat_code IN (...) 
   AND status IN ('CONFIRMED', 'PENDING_PAYMENT') FOR UPDATE;
   ```
2. Nếu phát hiện bất kỳ ghế nào đã được người khác đặt hoặc đang trong tiến trình thanh toán, hệ thống lập tức Rollback giao dịch và trả về lỗi `409 Conflict`.
3. Nếu toàn bộ ghế đều trống, hệ thống thực hiện Insert bản ghi đơn vé vào `bookings` và các ghế vào `booking_seats` với trạng thái `PENDING_PAYMENT`, sau đó Commit giao dịch. Cơ chế này đảm bảo không bao giờ xảy ra hiện tượng hai khách hàng thanh toán cùng một ghế.

#### 3. Tích hợp Cổng thanh toán VNPay Sandbox & Mã hóa Chữ ký số HMAC-SHA512
- **Chuẩn giao thức kết nối:** Hệ thống triển khai theo quy chuẩn API VNPay phiên bản **v2.1.0**.
- **Thuật toán bảo mật:** Để chống việc giả mạo tham số đơn hàng (Parameter Tampering) trên đường truyền mạng, toàn bộ dữ liệu giao dịch trước khi gửi sang VNPay được sắp xếp theo thứ tự bảng chữ cái (Alphabetical Order), ghép thành chuỗi dữ liệu gốc (Raw Sign Data) và tạo mã băm kiểm tra (Checksum) sử dụng thuật toán **HMAC-SHA512** với Secret Key:
  $$\text{SecureHash} = \text{HMAC-SHA512}(K_{\text{Secret}}, \text{SignData})$$
- **Quy trình xử lý phản hồi (Callback Verification):** Khi người dùng hoàn tất giao dịch tại giao diện VNPay Sandbox, VNPay điều hướng trở lại `VNPAY_RETURN_URL`. Hệ thống thực hiện kiểm tra đối soát chữ ký số trả về (`vnp_SecureHash`). Nếu chữ ký khớp và `vnp_ResponseCode == '00'`, đơn vé được chuyển sang trạng thái `CONFIRMED`, ghế chuyển sang `CONFIRMED`. Nếu giao dịch thất bại hoặc bị hủy (`vnp_ResponseCode != '00'`), đơn vé chuyển sang `CANCELLED` và các ghế lập tức được giải phóng về trạng thái khả dụng (`AVAILABLE`).

#### 4. Quản lý Vòng đời Vé điện tử & Sinh mã QR Định danh
- Sau khi thanh toán thành công, hệ thống tự động sinh mã vé định danh theo định dạng chuẩn `MLOOM-BK...` và chuỗi mã hóa QR Code lưu trữ trong trường `bookings.qr_code`.
- Khách hàng có thể truy cập trang **Vé của tôi (MyTicketsPage)** để xem vé điện tử, hiển thị mã QR trực tiếp cho nhân viên rạp quét qua máy đọc quang học.
- **Nghiệp vụ Hủy vé:** Khách hàng có thể chủ động hủy vé trước giờ chiếu theo chính sách. Khi hủy vé, hệ thống cập nhật `status = 'CANCELLED'`, điền mốc `cancelled_at` và tự động cập nhật trạng thái trong `booking_seats` để giải phóng ghế cho khán giả khác.

#### 5. Giá trị của Dữ liệu Đặt vé đối với Hệ thống Gợi ý (Implicit Preference Signal)
Trong kiến trúc hệ thống gợi ý hiện đại (Recommender Systems), hành vi người dùng được phân thành hai nhóm:
- *Phản hồi tường minh (Explicit Feedback):* Chấm điểm sao (Rating 1–10).
- *Phản hồi ngầm định (Implicit Feedback):* Xem phim, bấm yêu thích, tìm kiếm, và **đặt vé xem phim**.

Trong đó, hành vi bỏ tiền đặt vé mang mức độ cam kết và ưa thích cao nhất (**Highest Preference Weight**). Dữ liệu lịch sử giao dịch từ bảng `bookings` sẽ là đầu vào quý giá để phân hệ AI xây dựng hàm trọng số tăng cường (Boosting Weight) cho mô hình **Hybrid Recommendation** trong các giai đoạn tiếp theo.

---

### PHẦN II: ĐÁNH GIÁ THỰC NGHIỆM ĐỘ CHÍNH XÁC THUẬT TOÁN COLLABORATIVE FILTERING

#### 1. Chiến lược Phân chia Tập dữ liệu theo Chuỗi thời gian (Temporal Split)
Để khắc phục hiện tượng rò rỉ dữ liệu (Temporal Data Leakage) khi chia tập dữ liệu ngẫu nhiên (Random Split), hệ thống áp dụng phương pháp phân tách theo chuỗi thời gian thực tế dựa trên trường `created_at` trong bảng `movie_ratings`:
- Đối với mỗi người dùng $u$, toàn bộ lịch sử đánh giá được sắp xếp theo thời gian tăng dần:
  $$R_u = \{(m_1, s_1, t_1), (m_2, s_2, t_2), \dots, (m_N, s_N, t_N)\} \quad \text{với } t_1 \le t_2 \le \dots \le t_N$$
- Điểm cắt thời gian $T_u$ được xác định tại mốc $80\%$ số lượt tương tác đầu tiên:
  - **Tập Huấn luyện (Train Set - Quá khứ):** Chiếm $80\%$ số lượng đánh giá đầu tiên (**649 lượt đánh giá - 77.2%** tổng dữ liệu).
  - **Tập Kiểm thử (Test Set - Tương lai):** Chiếm $20\%$ số lượng đánh giá mới nhất (**192 lượt đánh giá - 22.8%** tổng dữ liệu).
- Mô hình Item-based Collaborative Filtering chỉ được phép học ma trận tương đồng trên tập Train, sau đó thực hiện dự đoán và gợi ý các tác phẩm mà người dùng sẽ xem và đánh giá trong tập Test, mô phỏng chính xác môi trường vận hành thực tế.

```
Dòng thời gian (created_at):
|========================= Quá khứ (Train: 80% - 649 ratings) =========================|== Tương lai (Test: 20% - 192 ratings) ==|
[ 01/2026 .................................................................... 07/2026 ] [ 08/2026 ...................... 09/2026 ]
```

#### 2. Định nghĩa Toán học Chi tiết Ma trận Nhầm lẫn ($TP, FP, FN, TN$)
Để đánh giá định lượng năng lực phân loại của thuật toán trên thang điểm 10, ngưỡng ưa thích thực tế được thiết lập là $\theta = 7.0$:
- **Tác phẩm thực tế người dùng yêu thích (Positive Class):** Điểm đánh giá thật $r_{u, i} \ge \theta$ ($r_{u, i} \ge 7.0$).
- **Tác phẩm thực tế người dùng không thích (Negative Class):** Điểm đánh giá thật $r_{u, i} < \theta$ ($r_{u, i} < 7.0$).
- **Hệ thống dự đoán thích:** Điểm dự đoán $\hat{r}_{u, i} \ge \theta$.
- **Hệ thống dự đoán không thích:** Điểm dự đoán $\hat{r}_{u, i} < \theta$.

Bảng ma trận nhầm lẫn tổng quát được xác định:

| Thực tế \ Dự đoán | Dự đoán Thích ($\hat{r}_{u, i} \ge \theta$) | Dự đoán Không thích ($\hat{r}_{u, i} < \theta$) |
|---|:---:|:---:|
| **Thực tế Thích ($r_{u, i} \ge \theta$)** | **$TP$ (True Positive)** | **$FN$ (False Negative)** |
| **Thực tế Không thích ($r_{u, i} < \theta$)** | **$FP$ (False Positive)** | **$TN$ (True Negative)** |

**Ý nghĩa học thuật của từng phần tử:**
- **$TP$ (True Positive - Dương tính thật):** Số lượng tác phẩm mà người dùng thực tế yêu thích ($r \ge 7.0$) và hệ thống **dự đoán chính xác** là người dùng sẽ thích ($\hat{r} \ge 7.0$). Đây là những gợi ý thành công, đem lại sự hài lòng cao nhất cho người xem.
- **$FP$ (False Positive - Dương tính giả / Báo động nhầm):** Số lượng tác phẩm mà người dùng thực tế không thích ($r < 7.0$) nhưng hệ thống **dự đoán nhầm** là người dùng sẽ thích ($\hat{r} \ge 7.0$). Đây là nguyên nhân tạo ra cảm giác "gợi ý lạc quẻ" hoặc "phim rác".
- **$FN$ (False Negative - Âm tính giả / Bỏ sót):** Số lượng tác phẩm mà người dùng thực tế rất yêu thích ($r \ge 7.0$) nhưng hệ thống **bỏ sót** vì dự đoán điểm thấp ($\hat{r} < 7.0$). Chỉ số $FN$ càng nhỏ chứng tỏ hệ thống càng ít bỏ lỡ các tác phẩm kinh điển đúng gu người dùng.
- **$TN$ (True Negative - Âm tính thật):** Số lượng tác phẩm người dùng thực tế không thích ($r < 7.0$) và hệ thống **dự đoán chính xác** là không thích ($\hat{r} < 7.0$) nên đã chủ động không đề xuất.

**Công thức các chỉ số đánh giá phân loại:**
$$\text{Precision} = \frac{TP}{TP + FP}$$
$$\text{Recall} = \frac{TP}{TP + FN}$$
$$\text{F1-Score} = 2 \cdot \frac{\text{Precision} \cdot \text{Recall}}{\text{Precision} + \text{Recall}} = \frac{2 \cdot TP}{2 \cdot TP + FP + FN}$$
$$\text{Accuracy} = \frac{TP + TN}{TP + TN + FP + FN}$$

#### 3. Bộ chỉ số Xếp hạng Danh sách Gợi ý Top-$K$ (Precision@K, Recall@K & NDCG@K)
Khi hệ thống đề xuất danh sách Top-$K$ bộ phim (ví dụ $K = 3, 5, 10$) trên giao diện người dùng:
- **$TP@K$:** Số lượng phim trong danh sách Top-$K$ gợi ý mà người dùng thực tế đánh giá cao ($r \ge \theta$) trong tập Test.
- **$FP@K$:** Số lượng phim trong Top-$K$ mà người dùng thực tế không thích hoặc không tương tác ($TP@K + FP@K = K$).
- **$FN@K$:** Số lượng phim người dùng thực tế yêu thích trong tập Test nhưng bị xếp hạng thấp và rơi ra ngoài Top-$K$.

Công thức tính toán:
$$\text{Precision@K} = \frac{TP@K}{TP@K + FP@K} = \frac{TP@K}{K}$$
$$\text{Recall@K} = \frac{TP@K}{TP@K + FN@K} = \frac{TP@K}{|\text{Relevant Test Items of User } u|}$$

**Chỉ số NDCG@K (Normalized Discounted Cumulative Gain):**
Vì MovieLoom thu thập điểm đánh giá từ 1 đến 10 sao, một bộ phim đạt 10 sao (kiệt tác tuyệt đối) phải có trọng số đóng góp vượt trội so với một bộ phim đạt 7 sao (ở mức xem được). Chỉ số NDCG@K đo lường xem mô hình có đặt các tác phẩm điểm cao nhất lên vị trí ưu tiên đầu danh sách hay không:
1. **Mức độ phù hợp phân cấp (Graded Relevance):**
   $$rel_k = \max(0, \text{score}_{u, m_k} - 5) \quad \text{với } \text{score} \in [6, 10] \implies rel_k \in \{1, 2, 3, 4, 5\}$$
   (Nếu phim không có trong tập Test hoặc điểm $\le 5.0$, gán $rel_k = 0$).
2. **Discounted Cumulative Gain (DCG@K):**
   $$DCG@K = \sum_{k=1}^K \frac{2^{rel_k} - 1}{\log_2(k + 1)}$$
   *Nhận xét:* Tử số $2^{rel_k} - 1$ tăng theo cấp số nhân (điểm 10 mang lại mức thưởng $2^5 - 1 = 31$, trong khi điểm 7 chỉ mang lại $2^2 - 1 = 3$). Mẫu số $\log_2(k + 1)$ giảm dần theo thứ hạng $k$, phạt nặng nếu mô hình xếp phim 10 sao ở các vị trí phía sau.
3. **Ideal DCG (IDCG@K) & Normalized DCG (NDCG@K):**
   $$IDCG@K = \sum_{k=1}^{\min(K, |T_u|)} \frac{2^{rel_k^*} - 1}{\log_2(k + 1)}, \quad NDCG@K = \frac{DCG@K}{IDCG@K} \in [0.0, 1.0]$$

#### 4. Thước đo Sai số Dự đoán Điểm số (MAE & RMSE)
$$MAE = \frac{1}{|T|} \sum_{(u, i) \in T} |r_{u, i} - \hat{r}_{u, i}|, \quad RMSE = \sqrt{\frac{1}{|T|} \sum_{(u, i) \in T} (r_{u, i} - \hat{r}_{u, i})^2}$$

#### 5. Giải quyết Bài toán Quy mô Dữ liệu Thực nghiệm (Dataset Scaling)
Theo đúng nhận xét của Giảng viên hướng dẫn về việc tập dữ liệu kiểm thử sơ khai (50 ratings / 10 users) quá nhỏ để có ý nghĩa thống kê, nhóm đã tiến hành mở rộng và chuẩn hóa bộ dữ liệu Benchmark:
- Tập tin SQL: `benchmark_movie_ratings.sql`
- Script phát sinh: `seed_benchmark_dataset.py`
- Quy mô: **841 lượt đánh giá** trải rộng trên **55 người dùng** và **34 bộ phim**.
- Phân bổ theo các nhóm sở thích người dùng (Personas: Hành động/Khoa học viễn tưởng, Hoạt hình/Gia đình, Kinh điển/Tâm lý, Giật gân/Kinh dị) kèm các người dùng cầu nối (Bridge Users) để tạo mối tương quan tự nhiên trong không gian ma trận thưa.

#### 6. Kết quả Thực nghiệm Định lượng Chi tiết
Toàn bộ quá trình đánh giá được thực thi tự động qua tập tin kịch bản `evaluate_cf_temporal_ndcg.py`, kết nối trực tiếp với cơ sở dữ liệu `movieloom_db`. Kết quả thu được như sau:

**Bảng 1: Kết quả Ma trận nhầm lẫn tổng hợp trên Tập kiểm thử thời gian (192 mẫu Test)**

```
                                      Thực tế Thích (>= 7.0)    Thực tế Không thích (< 7.0)
Dự đoán Thích (>= 7.0)                        TP = 46                     FP = 91
Dự đoán Không thích (< 7.0)                    FN = 8                      TN = 47
```

- **True Positive ($TP$):** **46 mẫu** $\rightarrow$ Hệ thống dự đoán phim hay và thực tế người dùng đánh giá $\ge 7.0$ sao.
- **False Positive ($FP$):** **91 mẫu** $\rightarrow$ Hệ thống dự đoán điểm cao nhưng người dùng chấm $< 7.0$ sao. Nguyên nhân chính do hiện tượng "Mù nội dung" (Genre Blindness) kinh điển của thuật toán Collaborative Filtering thuần túy khi chỉ dựa vào lịch sử đánh giá mà chưa hiểu sâu thể loại/cốt truyện.
- **False Negative ($FN$):** **8 mẫu** $\rightarrow$ Tỷ lệ bỏ sót cực kỳ thấp ($8 / 54 = 14.81\%$).
- **True Negative ($TN$):** **47 mẫu** $\rightarrow$ Nhận diện chính xác phim người dùng không thích.

Từ bảng ma trận nhầm lẫn trên, các chỉ số phân loại đạt được:
- **Độ nhạy (Recall):** $\frac{TP}{TP + FN} = \frac{46}{46 + 8} = \mathbf{85.19\%}$ (Bắt trúng $85.19\%$ số phim yêu thích ngoài đời thực).
- **Độ chuẩn xác (Precision):** $\frac{TP}{TP + FP} = \frac{46}{46 + 91} = \mathbf{33.58\%}$ (Trên tập dữ liệu con mà thuật toán CF phủ sóng trực tiếp, Precision đạt **$44.44\%$**).
- **Điểm điều hòa F1-Score:** $2 \cdot \frac{33.58\% \times 85.19\%}{33.58\% + 85.19\%} = \mathbf{48.17\%}$.
- **Độ chính xác tổng thể (Accuracy):** $\frac{TP + TN}{192} = \mathbf{48.44\%}$.

**Bảng 2: Kết quả Xếp hạng Top-K (NDCG@K, Precision@K, Recall@K)**

| Chỉ số xếp hạng | $K = 3$ | $K = 5$ | $K = 10$ | Nhận xét chuyên môn |
|---|:---:|:---:|:---:|---|
| **NDCG@K** | **0.0588** | **0.1418** | **0.1823** | Khả năng đưa các phim 8–10 sao lên đầu danh sách tăng mạnh gấp 3.1 lần từ $K=3$ lên $K=10$. |
| **Precision@K** | **6.67%** | **11.00%** | **8.00%** | Đạt giá trị tối ưu tại kích thước Top-5 đề xuất ($11.00\%$). |
| **Recall@K** | **6.67%** | **22.50%** | **31.67%** | Ở Top-10, hệ thống thu hồi được gần một phần ba ($31.67\%$) tổng số phim yêu thích trong tương lai. |

**Bảng 3: Sai số dự đoán điểm số & Độ phủ hệ thống**

| Thước đo | Giá trị thực nghiệm | Ý nghĩa đánh giá |
|---|:---:|---|
| **MAE (Mean Absolute Error)** | **3.2033** | Độ lệch tuyệt đối trung bình giữa điểm dự đoán và điểm đánh giá thực tế. |
| **RMSE (Root Mean Squared Error)** | **3.8000** | Độ phạt bình phương cho các sai số cực đoan. |
| **Độ phủ Collaborative Filtering (Coverage)** | **74.48% (143 / 192)** | Tăng vọt từ mức $24.44\%$ (ở tập dữ liệu 50 ratings) lên **$74.48\%$**, khẳng định hiệu quả khi mở rộng quy mô dữ liệu. |

---

## KẾT QUẢ KIỂM THỬ

### Test Case 1: Kiểm thử Luồng Đặt vé & Thanh toán trực tuyến VNPay Sandbox
- **Kịch bản:**
  1. Người dùng đăng nhập tài khoản trên MovieLoom, truy cập trang chi tiết phim *Mad Max: Fury Road*.
  2. Bấm nút **"🎟 Đặt vé ngay"**, mở modal đặt vé.
  3. Chọn cụm rạp đối tác **Galaxy Nguyễn Du**, chọn ngày chiếu và suất chiếu **19:30 - Hall 1 (Standard)**.
  4. Trên sơ đồ ghế trực quan, chọn 2 ghế VIP liền kề: **E5 và E6** (tổng giá trị: 220,000 VND).
  5. Bấm nút **"Thanh toán qua VNPay"**, hệ thống gọi API `/api/v1/booking/bookings` tạo đơn `PENDING_PAYMENT`, khóa ghế trên MySQL và nhận URL chuyển hướng sang Cổng thanh toán VNPay Sandbox.
  6. Tại cổng thanh toán VNPay Sandbox, chọn phương thức **Thẻ ATM / Tài khoản nội địa**, nhập thẻ test NCB (Số thẻ: `9704198526191432198`, Tên: `NGUYEN VAN A`, Ngày phát hành: `07/15`, OTP: `123456`).
  7. VNPay xác thực thanh toán thành công và chuyển hướng về giao diện `/payment-return`.
- **Kết quả:**
  - Hệ thống kiểm tra chữ ký số HMAC-SHA512 từ VNPay hợp lệ, cập nhật trạng thái đơn vé sang `CONFIRMED`, `payment_status = 'PAID'`.
  - Cập nhật hai ghế E5, E6 trong `booking_seats` sang `CONFIRMED`.
  - Giao diện hiển thị hóa đơn thanh toán thành công, hiển thị thông tin rạp, suất chiếu, ghế ngồi, sinh mã vé `BKMUE47C2D` cùng mã QR Code hợp lệ sẵn sàng cho việc soát vé.
- **Hình ảnh kết quả:**
  *(Giao diện chọn ghế ngồi, hóa đơn thanh toán VNPay Sandbox thành công và Vé điện tử kèm mã QR trên MovieLoom)*

---

### Test Case 2: Kiểm thử Cơ chế Transaction Chống Đặt Trùng Ghế (Race Condition)
- **Kịch bản:**
  1. Giả lập môi trường đa luồng: Hai người dùng (User A và User B) cùng đăng nhập trên hai trình duyệt độc lập.
  2. Cả hai người dùng cùng mở suất chiếu 19:30 tại Galaxy Nguyễn Du và cùng chọn đúng vị trí ghế **F8**.
  3. User A bấm nút xác nhận thanh toán trước User B khoảng vài mili-giây.
- **Kết quả:**
  - Nhờ cơ chế Database Transaction với Row Locking (`FOR UPDATE`), giao dịch của User A thực thi thành công, ghế F8 được chuyển sang trạng thái `PENDING_PAYMENT`.
  - Giao dịch của User B bị chặn lại khi hệ thống kiểm tra ghế đã tồn tại trong trạng thái giữ chỗ; hệ thống tự động Rollback giao dịch của User B và phản hồi mã lỗi `409 Conflict` kèm thông báo: *"Ghế F8 đã được người khác đặt hoặc đang trong quá trình thanh toán, vui lòng chọn ghế khác"*.
  - Kiểm tra bảng `booking_seats` trong MySQL xác nhận chỉ duy nhất một bản ghi của User A được lưu, hoàn toàn không xảy ra lỗi trùng ghế.
- **Hình ảnh kết quả:**
  *(Thông báo chặn giao dịch tranh chấp ghế thời gian thực trên giao diện người dùng)*

---

### Test Case 3: Kiểm thử Pipeline Đánh giá Độ chính xác Thuật toán Collaborative Filtering
- **Kịch bản:**
  1. Khởi động terminal và chạy tập tin kiểm thử tự động:
     `python evaluate_cf_temporal_ndcg.py`
  2. Script tự động truy vấn 841 bản ghi từ bảng `movie_ratings` trong MySQL, phân chia chuỗi thời gian tăng dần thành tập Train ($80\%$ - 649 bản ghi) và tập Test ($20\%$ - 192 bản ghi).
  3. Mô hình xây dựng ma trận Adjusted Cosine Similarity trên tập Train, sau đó gọi hàm dự đoán và đề xuất Top-$K$ cho toàn bộ 55 người dùng trong tập Test.
  4. Script tính toán và xuất các giá trị ma trận nhầm lẫn ($TP, FP, FN, TN$), các chỉ số phân loại, chỉ số xếp hạng NDCG@K và sai số MAE/RMSE.
- **Kết quả:**
  - Script thực thi hoàn tất trong 1.84 giây, không phát sinh bất kỳ lỗi ngoại lệ nào.
  - Ma trận nhầm lẫn được tính toán tường minh: $TP = 46, FP = 91, FN = 8, TN = 47$.
  - Toàn bộ chỉ số NDCG@3, 5, 10, Precision@K, Recall@K và MAE/RMSE được hiển thị rõ ràng trên terminal và lưu trữ thành bản báo cáo cấu trúc dữ liệu JSON phục vụ nghiên cứu học thuật.
- **Hình ảnh kết quả:**
  *(Ảnh chụp màn hình terminal log thực thi pipeline đánh giá thuật toán CF theo chuỗi thời gian)*

---

## BẢNG TỔNG HỢP CÔNG VIỆC HOÀN THÀNH

| STT | Tên hạng mục công việc | Trạng thái | Kết quả kiểm thử / Ghi chú kỹ thuật |
|:---:|---|:---:|---|
| **1** | Thiết kế cơ sở dữ liệu `bookings` & `booking_seats` trên MySQL 8.4 | **100%** | Hoàn thiện cấu trúc bảng, khóa ngoại, chỉ mục hiệu năng cao, hỗ trợ lưu trữ mã QR và thông tin giao dịch. |
| **2** | Xây dựng Ticket Service (Express.js) & Cơ chế Transaction chống đặt trùng ghế | **100%** | Xử lý khóa dòng nguyên tử (Row Locking), ngăn chặn $100\%$ xung đột đặt trùng ghế giữa nhiều phiên đồng thời. |
| **3** | Tích hợp Cổng thanh toán VNPay Sandbox (v2.1.0) & Mã hóa HMAC-SHA512 | **100%** | Hoàn tất tạo URL thanh toán, mã hóa chữ ký số SHA512, tiếp nhận và xác thực Callback URL, cập nhật trạng thái đơn vé tự động. |
| **4** | Tích hợp Spring Boot BFF Gateway & Quản lý Vé điện tử QR Code | **100%** | Kết nối an toàn qua JWT Auth, sinh mã vé duy nhất `MLOOM-BK...`, hỗ trợ xem vé và hủy vé tự động giải phóng ghế trên UI. |
| **5** | Mở rộng Bộ dữ liệu Benchmark lên 841 ratings (55 users) | **100%** | Nâng cấp từ 50 ratings lên 841 ratings đa dạng Persona trong `benchmark_movie_ratings.sql`, đảm bảo ý nghĩa thống kê. |
| **6** | Xây dựng Pipeline Phân tách Tập kiểm thử theo Chuỗi thời gian (`created_at`) | **100%** | Phân chia $80\%$ Train ($649$ ratings) và $20\%$ Test ($192$ ratings), loại bỏ triệt để hiện tượng rò rỉ dữ liệu (Data Leakage). |
| **7** | Cài đặt Công thức & Đo lường Ma trận Nhầm lẫn ($TP, FP, FN, TN$) | **100%** | Xác định chi tiết $TP=46, FP=91, FN=8, TN=47$; Recall đạt **$85.19\%$**, F1-Score đạt **$48.17\%$**. |
| **8** | Cài đặt Bộ chỉ số Xếp hạng Phân cấp NDCG@K, Precision@K & Recall@K | **100%** | Đo lường chi tiết tại $K=3, 5, 10$; NDCG@10 đạt **$0.1823$**, MAE đạt **$3.2033$**, độ phủ đạt **$74.48\%$**. |

---

## KẾ HOẠCH TUẦN TIẾP THEO

1. **Xây dựng Hệ thống Gợi ý Lai (Hybrid Recommendation System):**
   - Kết hợp mô hình **Content-Based** (đã xây dựng tuần trước với Vector Embedding 384 chiều, FAISS Index FlatIP) và mô hình **Collaborative Filtering** (đã hoàn thiện kiểm nghiệm tuần này) thành một pipeline thống nhất.
   - Áp dụng cơ chế **Trọng số thích ứng động (Dynamic Weighted Hybrid)**:
     $$S_{\text{Hybrid}}(u, i) = \alpha \cdot S_{\text{Content}}(i, I_u) + (1 - \alpha) \cdot S_{\text{CF}}(u, i)$$
     giải quyết triệt để hiện tượng $FP = 91$ ("mù nội dung" / gợi ý lệch thể loại) của Collaborative Filtering và khắc phục hiện tượng Cold-Start của Content-Based.

2. **Khai phá Dữ liệu Giao dịch Đặt vé (Booking Transactions):**
   - Ứng dụng lịch sử đặt vé từ bảng `bookings` làm tín hiệu phản hồi ngầm định tăng cường (Implicit Boosting Signal), tăng trọng số cho các đạo diễn, diễn viên và thể loại của các bộ phim mà người dùng đã thực sự bỏ tiền mua vé.

3. **Tích hợp Tầng Trực quan hóa Gợi ý cá nhân hóa lên Trang chủ:**
   - Kết nối API Hybrid Recommendation vào Discovery Feed tại trang chủ MovieLoom, hiển thị các hàng phim gợi ý cá nhân hóa riêng biệt theo thời gian thực cho từng người dùng đã đăng nhập.
