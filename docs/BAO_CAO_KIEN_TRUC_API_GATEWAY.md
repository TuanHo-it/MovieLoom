# API Gateway trong MovieLoom

API Gateway sử dụng Spring Cloud Gateway trên WebFlux, lắng nghe ở cổng 8080 trong mạng Docker. Giao diện gọi API cùng nguồn qua Nginx. Trong [cấu hình triển khai trên Azure](../docker-compose.prod.yml), Caddy tiếp nhận HTTPS ở phía trước Nginx.

## 1. Quy tắc định tuyến

Bảng sau tóm tắt [application.yml](../gateway-service/src/main/resources/application.yml). Đường dẫn trong bảng là đường dẫn tại Gateway. Một số tuyến cụ thể được xét trước tuyến tổng quát có cùng tiền tố.

| Nhóm đường dẫn | Dịch vụ đích | Cách xử lý |
|---|---|---|
| `/api/v1/auth/**`, `/api/v1/user/**`, `/api/v1/users/**`, `/api/v1/admin/**` | Identity Service · 8081 | Xác thực, tài khoản và quản trị. Các ngoại lệ về tương tác, phim và nhận xét được tách riêng bên dưới. |
| `/api/v1/booking/**` | Identity Service · 8081 | `BookingProxyController` chuyển yêu cầu từ giao diện đến Ticket Service hoặc Payment Service. |
| `/api/v1/admin/movies/**`, `/api/v1/movies/**`, `/api/v1/recommendation/**`, `/api/v1/collaborative/**` | Movie Service · 8082 | Danh mục, gợi ý và trợ lý hội thoại. Riêng `POST /api/v1/movies/sync` có tuyến đến AI Service. |
| `/api/v1/ratings/**`, `/api/v1/admin/reviews/**` | Interaction Service · 8083 | Chấm điểm, viết và kiểm duyệt nhận xét. |
| `/api/v1/user/watchlist/**`, `/api/v1/user/favorites/**`, `/api/v1/user/watch-history/**` | Interaction Service · 8083 | Danh sách muốn xem, yêu thích và lịch sử xem. |
| `/cinemas/**`, `/showtimes/**`, `/bookings/**`, `/api/v1/tickets/**` | Ticket Service · 8002 | Tuyến cuối bỏ tiền tố `/api/v1/tickets` trước khi chuyển tiếp. |
| `/payments/**`, `/api/v1/payments/**` | Payment Service · 8004 | Đưa về đường dẫn bắt đầu bằng `/payments`. |
| `POST /api/v1/recommend`, `POST /api/v1/movies/sync`, `/api/v1/ai/core/**` | AI Service · 8000 | Xử lý câu hỏi và cập nhật chỉ mục. Tuyến tương thích `/api/v1/ai/core/` được đổi thành `/api/v1/`. |
| `/api/v1/recommend/similar/**`, `/api/v1/recommend/hybrid/**`, `/api/v1/recommend/health`, `/api/v1/recommend/sync/reload`, `/api/v1/cf/**`, `/api/v1/ai/cf/**` | Recommendation Service · 8001 | Gợi ý theo nội dung, lọc cộng tác, gợi ý kết hợp và nạp lại dữ liệu. Tuyến cuối được chuyển về `/api/v1/cf/**`. |

Ví dụ, khi người dùng gửi câu hỏi, giao diện gọi `POST /api/v1/recommendation/chat`. Gateway chuyển đến Movie Service để bổ sung hồ sơ tương tác. Movie Service sau đó gọi AI Service qua mạng nội bộ. Yêu cầu này chỉ đi qua bộ giới hạn của tuyến hội thoại tại Gateway một lần.

Khi thành viên lập đơn, giao diện gọi `POST /api/v1/booking/bookings`. Identity Service chuyển yêu cầu đến Ticket Service. Khi VNPay Sandbox gửi IPN đến `/api/v1/payments/vnpay-ipn`, Gateway chuyển thẳng đến Payment Service. Xem [quy trình đặt vé](BAO_CAO_TINH_NANG_DAT_VE_VA_THANH_TOAN_VNPAY.md).

## 2. Xác thực và phân quyền

[JwtAuthFilter](../gateway-service/src/main/java/com/moviestream/gateway/filter/JwtAuthFilter.java) loại bỏ các trường `X-User-*` do bên gọi gửi trước khi xác định danh tính. Với JWT hợp lệ và chưa bị thu hồi, Gateway tạo lại `X-User-Id`, `X-User-Email`, `X-User-Role` và `X-User-FullName` từ thông tin đã xác thực.

- Các tuyến tài khoản, danh sách cá nhân, đơn vé và thao tác ghi điểm yêu cầu đăng nhập. Yêu cầu đọc công khai theo `GET /api/v1/ratings/movie/**` có thể thực hiện với tư cách khách.
- Thiếu JWT trên tuyến được bảo vệ hoặc gửi JWT không hợp lệ có thể dẫn đến HTTP 401. Các tuyến quản trị yêu cầu vai trò `ADMIN`, người đã xác thực nhưng thiếu quyền nhận HTTP 403.
- Yêu cầu `OPTIONS` được xử lý riêng. Hai tuyến phản hồi `vnpay-return` và `vnpay-ipn` không yêu cầu JWT của thành viên. Payment Service kiểm tra chữ ký, mã tham chiếu, số tiền và trạng thái giao dịch.
- Khi đăng xuất, Gateway lưu dấu nhận diện JWT đã thu hồi với tiền tố `jwt:blacklist:` trong Redis theo thời hạn còn lại. Nếu ghi Redis thất bại, bộ nhớ cục bộ chỉ có tác dụng trong tiến trình đang chạy.

## 3. Giới hạn tần suất bằng Redis

Gateway cấp cho mỗi đối tượng một hạn mức. Mỗi yêu cầu tiêu hao một số đơn vị. Hạn mức được bổ sung theo thời gian và không vượt quá mức tối đa. Cột cuối giả định hạn mức ban đầu đầy và chưa kịp bổ sung.

| Nhóm yêu cầu | Phân theo | Tối đa | Bổ sung mỗi giây | Chi phí mỗi yêu cầu | Số yêu cầu liên tiếp ban đầu |
|---|---|---:|---:|---:|---:|
| `POST /api/v1/auth/register` | IP | 60 | 1 | 20 | 3 |
| Các tuyến `/api/v1/auth/**` còn lại | IP | 10 | 2 | 1 | 10 |
| `POST /api/v1/recommendation/chat` | Tài khoản hoặc IP | 5 | 1 | 1 | 5 |
| `POST /api/v1/recommend` | Tài khoản hoặc IP | 5 | 1 | 1 | 5 |
| `POST`, `PUT`, `PATCH`, `DELETE` trên `/api/v1/ratings/**` | Tài khoản hoặc IP | 25 | 1 | 5 | 5 |

Ví dụ, sau khi dùng hết hạn mức đăng ký, cùng địa chỉ IP cần tích lũy thêm 20 đơn vị cho yêu cầu tiếp theo. Khi hạn mức không đủ, Gateway trả HTTP 429. Yêu cầu đọc nhận xét không tiêu hao hạn mức ghi.

[RateLimitConfig](../gateway-service/src/main/java/com/moviestream/gateway/config/RateLimitConfig.java) ưu tiên mã tài khoản cho những tuyến dùng `clientKeyResolver`. Nếu thiếu mã, hoặc tuyến dùng `ipKeyResolver`, hệ thống lần lượt xét `X-Real-IP`, địa chỉ đầu trong `X-Forwarded-For` và địa chỉ kết nối trực tiếp. Nếu không xác định được địa chỉ, hệ thống dùng `ip:unknown`.

## 4. Kiểm tra khi vận hành

Trong cấu hình Docker cục bộ mặc định, có thể kiểm tra bằng các lệnh chỉ đọc sau.

```powershell
Invoke-RestMethod -Uri 'http://localhost:8080/api/v1/gateway/status'
Invoke-RestMethod -Uri 'http://localhost:8080/api/v1/recommend/health'
Invoke-RestMethod -Uri 'http://localhost:8080/api/v1/recommendation/hybrid?topK=3'
```

Lệnh đầu kiểm tra Gateway, lệnh thứ hai kiểm tra Recommendation Service qua Gateway và lệnh cuối kiểm tra luồng gợi ý dành cho khách qua Movie Service. Nếu trường `algorithm` là `fallback_popularity`, Movie Service đang trả danh sách dự phòng. HTTP 200 riêng lẻ chưa đủ để xác nhận thuật toán kết hợp đã chạy.

- `GET /api/v1/gateway/status` cho biết Gateway có phản hồi hay không. Muốn xác nhận một chức năng, cần gọi thêm tuyến tương ứng của dịch vụ đích.
- `GET /actuator/health` cung cấp thông tin sức khỏe ứng dụng khi được cấu hình cho phép truy cập.
- Khi bật tài liệu API, `/v3/api-docs/{tên}` nhận các tên `identity`, `movie`, `interaction`, `ticket`, `payment`, `recommendation` và `ai`. Gateway chuyển tiếp về `/v3/api-docs` hoặc `/openapi.json` tùy dịch vụ. Môi trường triển khai có thể tắt Swagger và OpenAPI.
- Khi đối chiếu nhật ký, cần phân biệt mã HTTP của Gateway với mã kết quả nghiệp vụ trong nội dung phản hồi từ dịch vụ đích.
