# MovieLoom – Hệ thống gợi ý phim cá nhân hóa và đặt vé giả lập

Mốc đối chiếu mã nguồn là `71f4a70` trên nhánh `test`. MovieLoom giúp người xem tìm phim, xem thông tin chi tiết và nhận gợi ý. Phần đặt vé mô phỏng quá trình chọn suất, chọn ghế và thanh toán qua VNPay Sandbox. Hệ thống không phát hành vé có giá trị sử dụng tại rạp.

## 1. Người dùng và phạm vi chức năng

- Khách có thể tìm kiếm, xem chi tiết, xem video giới thiệu nếu có, đọc nhận xét đã duyệt, hỏi trợ lý hội thoại và xem lịch chiếu giả lập.
- Thành viên có thể chấm điểm, viết nhận xét, quản lý danh sách phim, lập đơn và xem vé của mình. Điểm chấm và đơn đã xác nhận là hai nguồn dữ liệu cá nhân cho hàng gợi ý trên trang chủ.
- Quản trị viên quản lý phim, người dùng, vé, doanh thu và nhận xét. Thao tác đồng bộ AI gửi danh mục phim hiện có trong MySQL đến AI Service.

## 2. Kiến trúc đang triển khai

[Docker Compose](../docker-compose.yml) định nghĩa các thành phần dưới đây. Tên trong cột thứ hai là tên dùng để liên lạc trong mạng Docker. Cổng nội bộ khác với cổng người dùng truy cập từ máy chủ.

| Thành phần | Tên trong Compose | Cổng nội bộ | Trách nhiệm chính |
|---|---|---:|---|
| Frontend Web | `frontend-web` | 80 | Nginx cung cấp giao diện React và chuyển yêu cầu API đến Gateway. Cổng cục bộ mặc định là 5173. |
| API Gateway | `gateway-service` | 8080 | Định tuyến, kiểm tra JWT và giới hạn tần suất một số nhóm yêu cầu. |
| Identity Service | `backend-service` | 8081 | Tài khoản, xác thực, hồ sơ và chuyển tiếp các yêu cầu đặt vé của giao diện. |
| Movie Service | `movie-service` | 8082 | Danh mục phim, trạng thái phát hành, đối chiếu kết quả gợi ý và chuyển tiếp câu hỏi. |
| Interaction Service | `interaction-service` | 8083 | Điểm chấm, nhận xét, phim yêu thích, danh sách muốn xem và lịch sử xem. |
| Ticket Service | `ticket-service` | 8002 | Rạp, lịch chiếu giả lập, đơn và ghế. |
| Payment Service | `payment-service` | 8004 | Liên kết VNPay Sandbox, giao dịch, thông báo kết quả và đối soát. |
| AI Service | `ai-core-service` | 8000 | Trợ lý hội thoại, kiểm duyệt bằng Gemini và cập nhật chỉ mục phim. |
| Recommendation Service | `recommend-service` | 8001 | Xếp hạng phim tương tự, lọc cộng tác và gợi ý kết hợp. |

Sơ đồ dưới đây thể hiện các luồng chính từ giao diện. Các lời gọi giữa dịch vụ trong mạng Docker được rút gọn để dễ theo dõi.

```mermaid
flowchart LR
    Web[Frontend Web] --> GW[API Gateway]
    GW --> Id[Identity Service]
    GW --> Movie[Movie Service]
    GW --> Inter[Interaction Service]
    GW -->|IPN| Pay[Payment Service]
    Id -->|Đơn và ghế| Ticket[Ticket Service]
    Id -->|Liên kết thanh toán| Pay
    Ticket -->|Kiểm tra ngày phát hành| Movie
    Ticket -->|Yêu cầu liên kết| Pay
    Pay -->|Xác nhận đơn| Ticket
    Movie -->|Hội thoại và đồng bộ| AI[AI Service]
    Movie -->|Gợi ý| Rec[Recommendation Service]
    Inter -->|Kiểm duyệt| AI
    Rec -->|Điểm chấm| Inter
    Rec -->|Vé đã xác nhận| Ticket
    AI -->|Nạp lại chỉ mục| Rec
```

MySQL lưu dữ liệu nghiệp vụ. Redis lưu tạm kết quả tra cứu phim, hạn mức truy cập và thông tin thu hồi JWT. `db-init` chạy khi khởi tạo rồi kết thúc. Trên Azure, [cấu hình triển khai](../docker-compose.prod.yml) bổ sung Caddy tiếp nhận HTTPS và đóng các cổng dịch vụ nội bộ trên máy chủ.

## 3. Lưu trữ và liên kết dữ liệu

Một máy chủ MySQL 8.4 chứa năm cơ sở dữ liệu nghiệp vụ. Cơ sở dữ liệu nguồn `movieloom_db` phục vụ khởi tạo dữ liệu mẫu. Tên dưới đây là giá trị mặc định, có thể đổi bằng biến môi trường.

| Cơ sở dữ liệu | Các bảng | Vai trò trong hệ thống |
|---|---|---|
| [movieloom_identity_db](../migrations/identity/V1__init_identity_schema.sql) | `users` | Định danh và vai trò tài khoản |
| [movieloom_movie_db](../migrations/movie/V1__init_movie_schema.sql) | `movies` | Mã phim, mô tả, ngày phát hành, điểm và lượt bình chọn TMDB |
| [movieloom_interaction_db](../migrations/interaction/V1__init_interaction_schema.sql) | `movie_ratings`, `movie_reviews`, `movie_favorites`, `watch_history`, `watchlist` | Tương tác của thành viên |
| [movieloom_ticket_db](../migrations/ticket/V1__init_ticket_schema.sql) | `bookings`, `booking_seats` | Đơn và ghế theo suất |
| [movieloom_payment_db](../migrations/payment/V1__init_payment_schema.sql) | `payment_transactions` | Từng lần thử thanh toán và trạng thái đồng bộ với Ticket Service |

Các dịch vụ trao đổi mã tài khoản, mã phim và mã đơn qua API. Các mã tham chiếu giữa cơ sở dữ liệu là liên kết nghiệp vụ. Ví dụ, Payment Service lấy đơn từ Ticket Service theo mã đơn trước khi tạo liên kết thanh toán. Một giao dịch được ghi thành công vẫn có thể đang chờ Ticket Service xác nhận.

[MovieServiceImpl](../movie-service/src/main/java/com/moviestream/movie_service/service/impl/MovieServiceImpl.java) sử dụng Redis để giảm số lần truy vấn lặp lại. [RedisCacheConfig](../movie-service/src/main/java/com/moviestream/movie_service/config/RedisCacheConfig.java) quy định thời gian lưu tối đa là 5 phút cho danh sách 10 phim nổi bật, 10 phút cho phim sắp chiếu và 15 phút cho chi tiết theo mã phim. Bộ nhớ tạm này độc lập với chỉ mục véc-tơ.

## 4. Dữ liệu phim và ba loại điểm

[ReleaseCalendar](../movie-service/src/main/java/com/moviestream/movie_service/service/ReleaseCalendar.java) so sánh ngày phát hành của phim công khai với ngày hiện tại tại Việt Nam. Phim có ngày phát hành sau hôm nay thuộc nhóm sắp chiếu. Nếu thiếu ngày, hệ thống dựa vào trạng thái lưu sẵn. Phim đã phát hành có thể đặt vé giả lập. Trạng thái này không xác nhận phim đang chiếu tại rạp thật.

| Giá trị | Cách sử dụng |
|---|---|
| Điểm danh mục | [MovieScore](../frontend-web/src/components/MovieScore.jsx) hiển thị điểm TMDB hợp lệ, làm tròn một chữ số thập phân. Phim sắp chiếu hiện nhãn riêng. |
| Điểm tổng hợp | [Trang chi tiết](../frontend-web/src/pages/MovieDetailPage.jsx) tính trung bình theo tổng số lượt bình chọn TMDB và lượt chấm của thành viên. Điểm của chính người xem được hiển thị riêng. |
| Điểm xếp hạng | Recommendation Service dùng để chọn và sắp xếp phim cho từng người. Điểm này không dùng làm số sao trên thẻ phim. |

## 5. Từ dữ liệu đến kết quả gợi ý

1. [Chương trình chuẩn bị dữ liệu](../movie-data-prep/prepare_data.py) ghép thông tin phim với danh sách diễn viên và đoàn làm phim, tạo véc-tơ, chuẩn hóa và ghi chỉ mục FAISS. Mã phim liên kết bản ghi trong MySQL với vị trí trong ma trận véc-tơ.
2. Trang chi tiết yêu cầu các phim tương tự phim đang mở. Trang chủ yêu cầu danh sách kết hợp dựa trên lịch sử chấm điểm và đơn vé đã xác nhận. Với người chưa có tín hiệu cá nhân, độ phổ biến và điểm đánh giá đã hiệu chỉnh giúp chọn phim ban đầu.
3. Movie Service đối chiếu các mã phim với danh mục công khai trước khi trả kết quả. Trợ lý hội thoại có quy trình truy xuất riêng dựa trên câu hỏi, lịch sử hội thoại và hồ sơ tương tác.

Chỉ mục tại phiên bản này gồm **4.855 phim**, mỗi véc-tơ có **384 chiều**. Bộ dùng khi viết báo cáo tốt nghiệp gồm **4.850 phim**. Khi tái lập kết quả cần ghi rõ phiên bản dữ liệu, nhất là khi tính độ bao phủ danh mục.

## 6. Khởi tạo, cập nhật và triển khai

- Với thư mục dữ liệu MySQL mới, Docker dùng `data.sql` để khởi tạo nguồn dữ liệu. [db-init](../migrations/scripts/docker_bootstrap_db.py) tạo lược đồ và chỉ sao chép dữ liệu mẫu vào bảng đích trống. Thay `data.sql` trong Git không tự cập nhật các bảng đang có dữ liệu.
- [Workflow triển khai](../.github/workflows/deploy-azure.yml) chạy khi đẩy mã lên nhánh `test` hoặc khi được kích hoạt thủ công. Sau kiểm thử Java, quy trình dựng 10 image, đẩy lên GitHub Container Registry và yêu cầu máy ảo cập nhật bằng Docker Compose.
- Chức năng **Đồng bộ AI** đọc danh mục từ Movie Service. AI Service ghi các tệp trong thư mục embeddings dùng chung và gửi yêu cầu nạp lại cho Recommendation Service. Việc nạp lại cần được kiểm tra riêng nếu dịch vụ gặp lỗi.

## 7. Tài liệu chuyên đề

- [Thuật toán gợi ý](BAO_CAO_HYBRID_RECOMMENDATION.md) và [kết quả đánh giá trên nhóm 100 tài khoản](BAO_CAO_BENCHMARK_RECSYS_100_USER.md)
- [API Gateway](BAO_CAO_KIEN_TRUC_API_GATEWAY.md), [đặt vé và thanh toán giả lập](BAO_CAO_TINH_NANG_DAT_VE_VA_THANH_TOAN_VNPAY.md) và [liên kết đến trang đối tác](CO_CHE_DIEU_HUONG.md)
- [Trợ lý hội thoại](BAO_CAO_NANG_CAP_CHATBOT_AI.md), [đánh giá trợ lý](TIEU_CHI_DANH_GIA_CHATBOT_AI.md) và [kiểm duyệt nhận xét](BAO_CAO_DANH_GIA_VAN_BAN.md)
