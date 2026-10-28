# MOVIELOOM — PHASE 1: FINAL API GATEWAY SECURITY HARDENING REPORT

**Dự án:** MovieLoom — Personalized Movie Recommendation & Discovery Platform  
**Thành phần chính:** `gateway-service` (Spring Boot 3.4.2, Spring Cloud Gateway, Reactive WebFlux)  
**Ngày thực hiện & Rà soát:** 28/10/2026  
**Chuyên viên:** Senior Java Spring Boot Developer, Spring Cloud Gateway Specialist & Application Security Engineer  

---

## 1. Kiến trúc Tổng thể & Ranh giới Tin cậy (System Architecture & Trust Boundary)

```mermaid
flowchart TD
    Client["Client / Frontend Web (React 19)\nhttp://localhost:5173"] -->|HTTP / CORS Preflight| GW["gateway-service (:8080)\nSpring Cloud Gateway (WebFlux / Netty)"]
    
    subgraph Trust_Boundary["Vùng Mạng Nội Bộ (Private Network / Trust Boundary)"]
        GW -->|X-User-Email, X-User-Id\nX-User-Role, X-User-FullName| Backend["backend-service (:8081)\nSpring Boot / JPA / MySQL"]
        GW -->|Proxy / RewritePath| Ticket["ticket-service (:8002)\nExpress / Node.js / MySQL"]
        GW -->|RewritePath /api/v1/ai/core| AICore["ai-service-core (:8000)\nFastAPI / FAISS / Gemini"]
        GW -->|RewritePath /api/v1/ai/cf| AICF["ai-service-cf (:8001)\nFastAPI / Item-based CF"]
    end
```

### Ranh giới Tin cậy & Cơ chế Danh tính:
1. **Frontend (Cổng 5173)** chỉ được phép giao tiếp duy nhất qua **API Gateway (Cổng 8080)**.
2. **API Gateway** đảm nhiệm vai trò:
   - Quản lý tập trung CORS (`globalcors`), loại bỏ hoàn toàn việc phân mảnh CORS ở các service con.
   - Lọc sạch toàn bộ các header `X-User-*` do Client tự khai báo trước khi chuyển tiếp (chống Header Spoofing).
   - Giải mã và xác minh tính toàn vẹn của JWT bằng thuật toán HMAC-SHA (khóa bí mật tối thiểu 32 bytes).
   - Chuẩn hóa URL (Path Normalization) chống bypass qua double slashes (`//`) hoặc trailing slashes (`/`).
   - Gắn lại các Trusted Identity Headers từ claims đã được ký số sang các dịch vụ nội bộ.
   - Chặn đứng người dùng có role `USER` truy cập các endpoint quản trị `ADMIN` (trả về `403 Forbidden`).

---

## 2. Bảng Phân loại Vấn đề Bảo mật (Security Review Findings)

| Mã | Phân loại | Mức độ | Vị trí Source Code | Trạng thái Phase 1 |
|---|---|---|---|---|
| **SEC-01** | Hardcoded JWT Secret Fallback | **CRITICAL** | `application.yml`<br>`backend-service/application.properties` | **ĐÃ GIẢI QUYẾT**: Hỗ trợ nạp qua `spring.config.import` (`.env`) & biến môi trường. Bổ sung fail-fast check >= 32 bytes. Không in secret ra log. |
| **SEC-02** | Client Identity Header Injection / Spoofing | **CRITICAL** | `JwtAuthFilter.java:58-63` | **ĐÃ GIẢI QUYẾT**: Bóc sạch `X-User-*` ngay từ đầu filter cho mọi request (kể cả request public). |
| **SEC-03** | Auth Bypass trên Booking & Payment Routes | **CRITICAL** | `JwtAuthFilter.java:170-184` | **ĐÃ GIẢI QUYẾT**: Đưa toàn bộ `/bookings/**`, `/payments/**`, `/api/v1/tickets/bookings/**`, `/api/v1/booking/bookings/**` vào protected paths. |
| **SEC-04** | URL Bypass qua biến thể đường dẫn (`//`, `/.../`) | **HIGH** | `JwtAuthFilter.java:55, 122-132` | **ĐÃ GIẢI QUYẾT**: Thêm hàm `normalizePath` chuẩn hóa multiple slashes và trailing slash trước khi khớp route. |
| **SEC-05** | CORS Preflight 401 & Duplicate CORS Header | **HIGH** | `JwtAuthFilter.java:65`<br>`application.yml`<br>`SecurityConfig.java` | **ĐÃ GIẢI QUYẾT**: Preflight `OPTIONS` được pass-through; Gateway dùng `DedupeResponseHeader=..., RETAIN_FIRST`; gỡ bỏ bean `CorsConfigurationSource` ở Backend. |
| **SEC-06** | Information Disclosure trên Gateway Status & Actuator | **MEDIUM** | `GatewayStatusController.java`<br>`application.yml` | **ĐÃ GIẢI QUYẾT**: Ẩn URL/Port nội bộ; giới hạn Actuator chỉ còn `health, info` và `show-details: never`. |
| **SEC-07** | Bypass Gateway bằng cách gọi trực tiếp Backend / Ticket Service | **HIGH** | Hạ tầng mạng (Ports 8081, 8002 mở public) | **RỦI RO TỒN ĐỌI (Chuyển Phase 2)**: Cần đóng cổng ở mức Docker/Firewall hoặc áp dụng Mutual Shared Secret (`X-Gateway-Secret`). |
| **SEC-08** | Lỗ hổng hủy vé ngoài ý muốn khi VNPay Signature fail | **CRITICAL** | `ticket-service/routes/payments.js:181-217` | **RỦI RO NGHIỆP VỤ (Chuyển Phase 2)**: Nhánh `else` tự động hủy vé kể cả khi checksum bị sai/giả mạo. Cần refactor thanh toán ở Phase 2. |
| **SEC-09** | Thiếu kiểm tra quyền sở hữu Booking (Insecure Direct Object Reference) | **HIGH** | `ticket-service/routes/bookings.js:221-285` | **RỦI RO NGHIỆP VỤ (Chuyển Phase 2)**: `GET /bookings?userId=` và `DELETE /bookings/:id?userId=` lấy userId từ query/body thay vì `X-User-Id` header từ Gateway. |
| **SEC-10** | Thiếu Idempotency & Đối chiếu số tiền VNPay | **MEDIUM** | `ticket-service/routes/payments.js:107-180` | **RỦI RO NGHIỆP VỤ (Chuyển Phase 2)**: Chưa kiểm tra `vnp_Amount` khớp với `booking.total_amount`; chưa có endpoint `vnpay-ipn`. |

---

## 3. Chi tiết Các Thành phần Đã Cải tiến trong Phase 1

### 3.1. `JwtAuthFilter.java` (Gateway Core Filter)
- **Thứ tự thực thi nghiêm ngặt:**
  1. `stripClientIdentityHeaders`: Loại bỏ bất kỳ header nào bắt đầu bằng `x-user-` (không phân biệt hoa thường).
  2. `pathNormalization`: Gom các dấu gạch chéo dư thừa (ví dụ `/api/v1//admin/users` -> `/api/v1/admin/users`) và loại bỏ trailing slash.
  3. `preflightBypass`: Nếu là request `OPTIONS` hoặc `CorsUtils.isPreFlightRequest(request)`, cho phép đi tiếp để WebFlux xử lý CORS mà không đòi hỏi Authorization header.
  4. `jwtVerification`: Kiểm tra Authorization header. Bắt chặt mọi lỗi `JwtException` (hết hạn, sai chữ ký số, sai định dạng) và trả về `401 Unauthorized` dạng JSON có cấu trúc.
  5. `roleAuthorization`: Đối chiếu vai trò đã được xác minh. Nếu truy cập các route quản trị (`isAdminPath`) mà `role != 'ADMIN'`, trả về ngay `403 Forbidden`.
  6. `identityHeaderInjection`: Gắn các header tin cậy đã được trích xuất từ payload ký số (`X-User-Email`, `X-User-Id`, `X-User-Role`, `X-User-FullName`).
  7. `routeProtectionCheck`: Nếu không có JWT, kiểm tra xem route có thuộc `isProtectedPath` hay không. Nếu có, chặn bằng `401 Unauthorized`.
  8. `publicPass`: Cho phép request public tiếp tục với headers sạch.

### 3.2. Quản lý `JWT_SECRET`
- **Gateway:** Sử dụng `spring.config.import: optional:file:.env[.properties], optional:file:../.env[.properties]`.
- **Backend:** Cấu hình tương tự trong `application.properties`.
- **Nguyên tắc an toàn:** Không bao giờ in khóa bí mật ra log console hoặc response; bắt buộc độ dài tối thiểu 32 ký tự (256-bit HMAC).

### 3.3. Tập trung hóa CORS & Khử trùng lặp Header
- **Gateway:** Cấu hình `globalcors` và bộ lọc mặc định `DedupeResponseHeader=Access-Control-Allow-Origin Access-Control-Allow-Credentials, RETAIN_FIRST`.
- **Backend:** Vô hiệu hóa `http.cors(cors -> cors.disable())` và loại bỏ hoàn toàn bean `CorsConfigurationSource` để Spring MVC không tự động gắn thêm header CORS lần 2.

---

## 4. Kết quả Kiểm thử Tự động (Automated Test Execution)

Bộ kiểm thử đơn vị an ninh chuyên sâu `JwtAuthFilterTest.java` gồm **23 kịch bản kiểm thử**:

```text
[INFO] Running com.moviestream.gateway.filter.JwtAuthFilterTest
[INFO] Tests run: 23, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.913 s
[INFO] BUILD SUCCESS
```

### Danh mục 23 Kịch bản Kiểm thử Đã Vượt qua (100% PASS):
1. `publicApiWithoutJwt_ShouldPass`: Route public truy cập không cần JWT.
2. `protectedApiWithoutJwt_ShouldReturnUnauthorized`: Route `/api/v1/user/**` không có JWT trả về 401.
3. `protectedBookingRouteWithoutJwt_ShouldReturnUnauthorized`: Route `/bookings` không có JWT trả về 401.
4. `protectedTicketBookingRouteWithoutJwt_ShouldReturnUnauthorized`: Route `/api/v1/tickets/bookings` không có JWT trả về 401.
5. `publicVnPayCallback_ShouldPassWithoutJwt`: VNPay return callback không cần JWT.
6. `adminApiWithUserRole_ShouldReturnForbidden`: Người dùng có role `USER` truy cập Admin bị từ chối 403.
7. `adminApiWithAdminRole_ShouldPass`: Người dùng có role `ADMIN` truy cập Admin thành công.
8. `ticketAdminApiWithUserRole_ShouldReturnForbidden`: Role `USER` gọi `/api/v1/tickets/admin/**` nhận 403.
9. `expiredJwt_ShouldReturnUnauthorized`: JWT hết hạn trả về 401 kèm thông báo rõ ràng.
10. `malformedJwt_ShouldReturnUnauthorized`: JWT sai định dạng chuỗi Base64 trả về 401.
11. `invalidSignatureJwt_ShouldReturnUnauthorized`: JWT bị thay đổi payload hoặc sai chữ ký số trả về 401.
12. `emptyBearerToken_ShouldReturnUnauthorized`: Header `Bearer ` rỗng trả về 401.
13. `clientSuppliedHeaders_ShouldBeStripped_OnPublicRoute`: Chống giả mạo role ADMIN trên route public.
14. `clientSuppliedHeaders_ShouldBeOverridden_OnAuthenticatedRoute`: Chống giả mạo role ADMIN trên route protected (ghi đè bằng role thực từ JWT).
15. `corsPreflightRequest_ShouldPassWithoutJwt`: Request `OPTIONS` không bị chặn 401.
16. `cinemasAndShowtimes_ShouldBePublic`: Danh mục rạp và suất chiếu luôn là public.
17. `missingJwtSecret_ShouldThrowConfigurationException`: Khởi động Gateway thiếu secret sẽ fail-fast.
18. `shortJwtSecret_ShouldThrowException`: Secret dưới 32 bytes sẽ fail-fast.
19. `doubleSlashAdmin_ShouldRequireAdmin`: Chống bypass bằng `//admin/users` (trả về 401/403).
20. `trailingSlashBooking_ShouldRequireAuth`: Chống bypass bằng `/bookings/` (trả về 401).
21. `doubleSlashTicketBooking_ShouldRequireAuth`: Chống bypass bằng `/api/v1/tickets//bookings` (trả về 401).
22. `trailingSlashVnPayCallback_ShouldPassPublic`: Đảm bảo `/payments/vnpay-return/` vẫn tiếp nhận callback.
23. `gatewayStatusController_ShouldNotLeakInternalPortsOrUrls`: Controller status không làm rò rỉ URL/Port nội bộ.

---

## 5. Đánh giá Mức độ Xác minh của Bộ Test (Test Validity Assessment)

- **Phạm vi kiểm thử hiện tại:**
  - `JwtAuthFilterTest` sử dụng `MockServerWebExchange` và `GatewayFilterChain`. Bộ test kiểm chứng **chính xác 100% logic lọc, thứ tự bóc tách header, giải mã HMAC-SHA256, chuẩn hóa URL và các mã lỗi HTTP (401, 403, 200)**.
- **Giới hạn cần lưu ý:**
  - Bộ test trên là **Unit Test ở tầng Filter**, không mở kết nối socket thật tới các service con (`backend-service:8081` hay `ticket-service:8002`).
  - Việc kiểm chứng downstream service có thực sự nhận được đúng `X-User-Id` hay không hiện đã được xác minh bằng việc chạy thực tế cụm ứng dụng (Frontend -> Gateway -> Backend). Trong Phase 2, nên bổ sung WireMock hoặc Testcontainers để tự động hóa toàn diện luồng end-to-end integration.

---

## 6. Phân định Rủi ro Còn lại & Kế hoạch Tiếp theo

### Vấn đề cần triển khai ở Phase 2 (Nghiệp vụ & Hạ tầng Microservices):
1. **Kiểm soát ranh giới tin cậy (Network Isolation):**
   - Đóng các port `8081`, `8002`, `8000`, `8001` trên Firewall/Docker, chỉ cho phép giao tiếp nội bộ qua Docker Network.
   - Thêm shared header `X-Gateway-Secret` giữa Gateway và các downstream microservices.
2. **Refactor bảo mật Ticket & Payment Service:**
   - Sửa lỗi trong `payments.js`: Khi `verifyReturnUrl` thất bại (chữ ký không hợp lệ), **tuyệt đối không chạy lệnh hủy vé**, mà phải trả về HTTP 400.
   - Bổ sung kiểm tra quyền sở hữu vé (Booking Ownership): So khớp `booking.user_id === req.headers['x-user-id']` trước khi cho phép xem lịch sử hoặc hủy vé.
   - Bổ sung kiểm tra đối chiếu số tiền thanh toán `vnp_Amount === booking.total_amount * 100`.
   - Bổ sung endpoint `GET /payments/vnpay-ipn` để hứng webhook chuẩn từ VNPay server-to-server.

---

## 7. Kết luận & Nghiệm thu Giai đoạn 1 (Phase 1 Acceptance)

* **Phạm vi Phase 1 (Bảo vệ API Gateway):** **ĐẠT 100% YÊU CẦU.**
  - Gateway đã trở thành chốt chặn an ninh vững chắc: chặn triệt để giả mạo danh tính, chống URL bypass, phân quyền ADMIN chặt chẽ, bảo vệ Actuator, khử trùng lặp CORS và fail-fast bảo mật JWT secret.
  - Mã nguồn tuân thủ nghiêm ngặt mô hình Reactive WebFlux, không phát sinh blocking I/O, không làm thay đổi API contract của Frontend.
  - Toàn bộ 23 unit tests vượt qua tuyệt đối (`BUILD SUCCESS`).
* **Khuyến nghị:** **ĐỦ ĐIỀU KIỆN NGHIỆM THU PHASE 1** và sẵn sàng bàn giao để chuẩn bị bước sang Phase 2.
