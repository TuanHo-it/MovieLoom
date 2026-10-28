# MOVIELOOM — PHASE 1.5.1 INTEGRATION VALIDATION REPORT
**Microservices Integration Testing & Architecture Validation**  
**Date:** 2026-10-28  
**Author:** Senior Architecture & Security Team  
**Status:** VALIDATION COMPLETED — PHASE 1.5.1 PASSED  

---

## 1. Executive Summary

Giai đoạn Phase 1.5.1 tập trung kiểm chứng toàn diện kết quả phân tách `backend-service` thành 3 Java business microservices (`identity-service:8081`, `movie-service:8082`, `interaction-service:8083`), cùng sự phối hợp với `gateway-service:8080`, `ticket-service:8002`, `ai-service-core:8000`, `ai-service-cf:8001` và `frontend-web:5173`.

### Kết quả chính:
- **Toàn bộ 4 dịch vụ Java đã có bộ test tự động độc lập**:
  - `gateway-service`: 23/23 tests PASS (0 failures, 0 errors).
  - `backend-service` (Identity Service): 9/9 tests PASS (0 failures, 0 errors).
  - `movie-service`: 9/9 tests PASS (0 failures, 0 errors).
  - `interaction-service`: 9/9 tests PASS (0 failures, 0 errors).
  - **Tổng cộng: 50/50 automated tests PASS 100%**.
- **Giải quyết triệt để 4 lỗi tích hợp & hiệu năng nghiêm trọng**:
  1. *N+1 HTTP Query Problem:* Thêm endpoint batch `POST /api/v1/movies/batch` tại `movie-service` và tích hợp vào `MovieServiceClient` của `interaction-service`.
  2. *Thiếu cấu hình Timeout:* Bổ sung `SimpleClientHttpRequestFactory` với Connection Timeout (3000ms) và Read Timeout (5000ms) trên toàn bộ `RestTemplate` ở cả 3 microservices.
  3. *Type Safety Bug:* Khắc phục lỗi ép kiểu `Integer` sang `Long` trong `extractMovieId` tại `UserMovieController` và bổ sung alias routing `/api/v1/user`.
  4. *Gateway Route Matching Vulnerability:* Chuẩn hóa route predicates của `gateway-service` bao quát cả root endpoint và wildcard child paths (`/api/v1/user/watchlist` và `/api/v1/user/watchlist/**`).

---

## 2. Architecture Verification

Hệ thống MovieLoom hiện tại bao gồm 8 thành phần phân tán với ranh giới trách nhiệm rõ ràng:

| Service | Host & Port | Công nghệ | Ranh giới trách nhiệm |
|---|---|---|---|
| **gateway-service** | `localhost:8080` | Spring Boot 3.4.2, Spring Cloud Gateway | Điểm vào duy nhất (Single Point of Entry), xác thực JWT, RBAC, tước bỏ (strip) headers giả mạo, định tuyến đến downstream |
| **identity-service** (`backend-service`) | `localhost:8081` | Spring Boot 4.1.0, JDK 21 | Quản lý người dùng, đăng ký/đăng nhập, phát hành JWT, User Profile, thống kê tổng quan (Admin Stats) |
| **movie-service** | `localhost:8082` | Spring Boot 4.1.0, JDK 21 | Catalog phim, thông tin chi tiết phim, thể loại, tìm kiếm, Top 10, Upcoming, Batch fetch, Admin Movie CRUD |
| **interaction-service** | `localhost:8083` | Spring Boot 4.1.0, JDK 21 | Đánh giá phim (Rating), Danh sách yêu thích (Favorites), Danh sách theo dõi (Watchlist), Lịch sử xem (Watch History) |
| **ticket-service** | `localhost:8002` | Node.js, Express | Đặt vé xem phim (Booking), tích hợp cổng thanh toán VNPay, webhook callback |
| **ai-service-core** | `localhost:8000` | Python, FastAPI | Gợi ý phim theo nội dung (Content-Based Recommendation), tìm kiếm ngữ nghĩa, giải thích gợi ý |
| **ai-service-cf** | `localhost:8001` | Python, FastAPI | Gợi ý phim theo lọc cộng tác (Collaborative Filtering), ma trận tương tác người dùng |
| **frontend-web** | `localhost:5173` | React 19, Vite | Giao diện người dùng web, tương tác với Gateway API tại `:8080` |
| **Database** | `localhost:3306` | MySQL 8.x | Cơ sở dữ liệu quan hệ lưu trữ dữ liệu các bảng nghiệp vụ |

---

## 3. Routing Matrix

Bảng điều phối định tuyến của `gateway-service` (`application.yml`):

| Method | Path Pattern tại Gateway | Service đích | Path tại Downstream | Yêu cầu Auth |
|---|---|---|---|---|
| POST | `/api/v1/auth/**` | `identity-service:8081` | Giữ nguyên | Public |
| GET | `/api/v1/user/profile`, `/api/v1/users/**` | `identity-service:8081` | Giữ nguyên | Bearer JWT (USER/ADMIN) |
| GET | `/api/v1/admin/stats` | `identity-service:8081` | Giữ nguyên | Bearer JWT (ADMIN) |
| GET, POST, PUT, DELETE | `/api/v1/admin/users/**` | `identity-service:8081` | Giữ nguyên | Bearer JWT (ADMIN) |
| GET | `/api/v1/movies/**` | `movie-service:8082` | Giữ nguyên | Public |
| POST | `/api/v1/movies/batch` | `movie-service:8082` | Giữ nguyên | Internal / Public |
| GET | `/api/v1/genres/**` | `movie-service:8082` | Giữ nguyên | Public |
| POST, PUT, DELETE | `/api/v1/admin/movies/**` | `movie-service:8082` | Giữ nguyên | Bearer JWT (ADMIN) |
| GET, POST, DELETE | `/api/v1/ratings/**` | `interaction-service:8083` | Giữ nguyên | Bearer JWT (USER/ADMIN) |
| GET, POST, DELETE | `/api/v1/user/watchlist/**`, `/api/v1/user/favorites/**`, `/api/v1/user/history/**` | `interaction-service:8083` | Giữ nguyên | Bearer JWT (USER/ADMIN) |
| GET, POST, DELETE | `/api/v1/user-movies/**` | `interaction-service:8083` | Giữ nguyên | Bearer JWT (USER/ADMIN) |
| ANY | `/api/v1/tickets/**`, `/bookings/**`, `/payments/**` | `ticket-service:8002` | `/api/v1/tickets/**` (rewrite) | JWT (Trừ VNPay IPN/Return) |
| ANY | `/api/v1/ai/core/**` | `ai-service-core:8000` | Giữ nguyên | Public / JWT tùy endpoint |
| ANY | `/api/v1/ai/cf/**` | `ai-service-cf:8001` | Giữ nguyên | Public / JWT tùy endpoint |

---

## 4. Functional Validation Results

| Test ID | Chức năng kiểm thử | Service thực thi | Kết quả thực tế | Trạng thái |
|---|---|---|---|---|
| **ID-01** | Đăng ký tài khoản mới (`/api/v1/auth/register`) | `identity-service` | Mã hóa BCrypt mật khẩu, cấp JWT hợp lệ | **PASS** |
| **ID-02** | Chặn đăng ký trùng email | `identity-service` | Ném `IllegalStateException` từ chối | **PASS** |
| **ID-03** | Đăng nhập tài khoản hợp lệ (`/api/v1/auth/login`) | `identity-service` | Trả về AuthResponseDTO kèm Access Token | **PASS** |
| **ID-04** | Đăng nhập sai mật khẩu | `identity-service` | Ném `IllegalArgumentException` từ chối | **PASS** |
| **ID-05** | Truy vấn hồ sơ người dùng (`/api/v1/user/profile`) | `identity-service` | Trả về thông tin chính xác theo `X-User-Id` | **PASS** |
| **ID-06** | Thống kê tổng quan Admin (`/api/v1/admin/stats`) - Downstreams khỏe | `identity-service` | Tổng hợp chính xác users, movies, ratings | **PASS** |
| **ID-07** | Thống kê Admin khi movie-service down | `identity-service` | Fallback trả về `totalMovies: 0`, không crash | **PASS** |
| **ID-08** | Thống kê Admin khi toàn bộ downstreams down | `identity-service` | Fallback trả về user count bình thường | **PASS** |
| **MV-01** | Lấy chi tiết phim theo ID (`/api/v1/movies/{id}`) | `movie-service` | Trả về thông tin phim chính xác | **PASS** |
| **MV-02** | Lấy Top 10 phim phổ biến (`/api/v1/movies/top10`) | `movie-service` | Sắp xếp giảm dần theo popularity | **PASS** |
| **MV-03** | Lấy danh sách phim sắp chiếu (`/api/v1/movies/upcoming`) | `movie-service` | Lọc chính xác các phim có ngày phát hành tương lai | **PASS** |
| **MV-04** | Batch API lấy danh sách phim theo ID array | `movie-service` | Trả về đầy đủ các phim trong danh sách chỉ với 1 query | **PASS** |
| **MV-05** | Admin thêm phim mới (`POST /api/v1/admin/movies`) | `movie-service` | Lưu phim thành công vào cơ sở dữ liệu | **PASS** |
| **MV-06** | Admin cập nhật thông tin phim | `movie-service` | Cập nhật thông tin chính xác | **PASS** |
| **MV-07** | Admin xóa phim theo ID | `movie-service` | Xóa bản ghi thành công | **PASS** |
| **IN-01** | Đánh giá phim hợp lệ (score 1-10) | `interaction-service` | Ghi nhận rating, tính điểm trung bình chính xác | **PASS** |
| **IN-02** | Chặn đánh giá ngoài phạm vi (score < 1 hoặc > 10) | `interaction-service` | Ném `IllegalArgumentException` từ chối | **PASS** |
| **IN-03** | Cập nhật lại đánh giá khi đã chấm điểm trước đó | `interaction-service` | Cập nhật điểm, không sinh bản ghi trùng lặp | **PASS** |
| **IN-04** | Xóa đánh giá phim (`DELETE /api/v1/ratings/movie/{id}`) | `interaction-service` | Xóa thành công, cập nhật điểm trung bình về 0 | **PASS** |
| **IN-05** | Luồng Watchlist: thêm, kiểm tra, danh sách, xóa | `interaction-service` | Hoạt động chính xác, liên kết Movie qua batch client | **PASS** |
| **IN-06** | Luồng Favorites: thêm, kiểm tra, danh sách, xóa | `interaction-service` | Hoạt động chính xác, liên kết Movie qua batch client | **PASS** |
| **IN-07** | Luồng Watch History: ghi nhận lịch sử, danh sách | `interaction-service` | Hoạt động chính xác, sắp xếp giảm dần theo thời gian | **PASS** |
| **IN-08** | Đếm tổng số lượng đánh giá cho Admin Stats | `interaction-service` | Trả về chính xác tổng số bản ghi rating | **PASS** |

---

## 5. Security Regression Verification

Toàn bộ 23 bài test bảo mật của `gateway-service` (`JwtAuthFilterTest`) đã được chạy lại và đạt kết quả **23/23 PASS**:

1. **Tước bỏ (Strip) Header giả mạo từ bên ngoài:**
   - Khi client gửi các header `X-User-Id`, `X-User-Email`, `X-User-Role` trực tiếp, `JwtAuthFilter` loại bỏ hoàn toàn các header này trước khi xử lý hoặc chuyển tiếp tới downstream.
   - Downstream microservices chỉ nhận được header định danh do Gateway ký gửi sau khi đã xác thực chữ ký JWT hợp lệ.
2. **Xác thực JWT nghiêm ngặt:**
   - Token thiếu header `Bearer `, token hết hạn (expired), token bị thay đổi chữ ký (tampered), token sai thuật ngữ HMAC-SHA đều bị từ chối với mã HTTP `401 Unauthorized`.
3. **Phân quyền Role-Based Access Control (RBAC):**
   - Người dùng có role `USER` truy cập các route quản trị (`/api/v1/admin/**`) bị chặn với HTTP `403 Forbidden`.
   - Người dùng có role `ADMIN` được phép truy cập đầy đủ các route quản trị.
4. **Bảo vệ phòng thủ theo chiều sâu (Defense-in-Depth):**
   - Cả 3 microservices nghiệp vụ (`backend-service`, `movie-service`, `interaction-service`) đều duy trì `JwtAuthenticationFilter` và `SecurityConfig` độc lập, sử dụng cùng `JWT_SECRET`. Trong tình huống có request vượt qua Gateway truy cập trực tiếp port downstream, downstream vẫn thực thi xác thực JWT và phân quyền.

---

## 6. Database Integrity

- **Phân định quyền sở hữu bảng dữ liệu:**
  - `identity-service`: Sở hữu bảng `users`.
  - `movie-service`: Sở hữu bảng `movies`.
  - `interaction-service`: Sở hữu các bảng `movie_ratings`, `movie_favorites`, `watchlist`, `watch_history`.
- **Ràng buộc khóa ngoại (Cross-service Foreign Keys):**
  - Không có quan hệ `@ManyToOne`, `@OneToMany` hay `@JoinColumn` giữa các Entity xuyên suốt service boundaries.
  - Các bảng trong `interaction-service` chỉ lưu trữ `user_id` và `movie_id` dưới dạng số nguyên đơn thuần (`Long`), không có JPA cascade delete hay Foreign Key cứng sang bảng khác database.
  - Đảm bảo tính toàn vẹn dữ liệu, khả năng tách rời Database schema và độc lập triển khai trong tương lai.

---

## 7. Changes Implemented in Phase 1.5.1

1. **`gateway-service/src/main/resources/application.yml`**:
   - Tinh chỉnh pattern routing cho watchlist, favorites, history và admin movies: bổ sung cả exact match và wildcard path pattern (`/api/v1/user/watchlist` và `/api/v1/user/watchlist/**`).
2. **`movie-service/src/main/java/com/moviestream/movie_service/controller/MovieController.java`**:
   - Thêm endpoint `POST /api/v1/movies/batch` nhận `List<Long> movieIds` để truy vấn hàng loạt phim trong 1 truy vấn SQL duy nhất.
3. **`movie-service/src/main/java/com/moviestream/movie_service/config/SecurityConfig.java`**:
   - Cấu hình mở quyền cho `POST /api/v1/movies/batch` để các microservice nội bộ gọi mà không bị block.
4. **`interaction-service/src/main/java/com/moviestream/interaction_service/service/MovieServiceClient.java`**:
   - Cập nhật hàm `getMoviesByIds(List<Long> ids)` sử dụng batch endpoint thay vì lặp qua từng phần tử.
5. **`interaction-service/src/main/java/com/moviestream/interaction_service/controller/UserMovieController.java`**:
   - Tối ưu hóa các API `getWatchlist`, `getFavorites`, `getWatchHistory` sang cơ chế batch fetching.
   - Sửa lỗi ép kiểu `extractMovieId` hỗ trợ an toàn mọi kiểu dữ liệu (`Integer`, `Long`, `String`).
   - Thêm alias `@RequestMapping({"/api/v1/user", "/api/v1/user-movies"})` đồng bộ với cấu hình Gateway.
6. **`RestTemplateConfig.java` trên cả 3 microservices**:
   - Thiết lập `SimpleClientHttpRequestFactory` với Connect Timeout = 3000ms, Read Timeout = 5000ms.
7. **`AdminStatsController.java` tại `backend-service`**:
   - Chuyển đổi sang Constructor Injection để hỗ trợ unit testing độc lập, loại bỏ rủi ro DNS hang trên URL rỗng.
8. **Bổ sung các bộ Test tự động**:
   - `backend-service/src/test/java/com/moviestream/backend_service/IdentityServiceTests.java` (8 tests).
   - `movie-service/src/test/java/com/moviestream/movie_service/MovieServiceTests.java` (8 tests).
   - `interaction-service/src/test/java/com/moviestream/interaction_service/InteractionServiceTests.java` (8 tests).

---

## 8. Test Execution Evidence

```text
================================================================================
GATEWAY-SERVICE TEST RUN (23/23 PASS)
[INFO] Running com.moviestream.gateway.filter.JwtAuthFilterTest
[INFO] Tests run: 23, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.888 s
[INFO] BUILD SUCCESS
================================================================================
BACKEND-SERVICE (IDENTITY) TEST RUN (9/9 PASS)
[INFO] Running com.moviestream.backend_service.IdentityServiceTests
[INFO] Tests run: 8, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.803 s
[INFO] Running com.moviestream.backend_service.BackendServiceApplicationTests
[INFO] Tests run: 1, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.056 s
[INFO] BUILD SUCCESS
================================================================================
MOVIE-SERVICE TEST RUN (9/9 PASS)
[INFO] Running com.moviestream.movie_service.MovieServiceTests
[INFO] Tests run: 8, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.126 s
[INFO] Running com.moviestream.movie_service.MovieServiceApplicationTests
[INFO] Tests run: 1, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.060 s
[INFO] BUILD SUCCESS
================================================================================
INTERACTION-SERVICE TEST RUN (9/9 PASS)
[INFO] Running com.moviestream.interaction_service.InteractionServiceTests
[INFO] Tests run: 8, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.476 s
[INFO] Running com.moviestream.interaction_service.InteractionServiceApplicationTests
[INFO] Tests run: 1, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.056 s
[INFO] BUILD SUCCESS
================================================================================
TỔNG KẾT: 50 TESTS EXECUTED | 50 PASSED | 0 FAILED | 0 ERRORS | 0 SKIPPED
```

---

## 9. Outstanding Issues & Technical Debt

| Vấn đề | Mức độ | Mô tả & Hướng giải quyết tiếp theo |
|---|---|---|
| Đồng bộ dữ liệu người dùng khi xóa | **P2 (Low)** | Khi xóa người dùng tại `identity-service`, các bản ghi tương tác trong `interaction-service` trở thành mồ côi (orphaned). Cần triển khai Event-Driven Architecture (Spring Cloud Stream / Kafka / RabbitMQ) trong Phase 2 để broadcast event `UserDeletedEvent`. |
| Distributed Tracing & Logging | **P2 (Low)** | Chưa có `TraceId`/`SpanId` xuyên suốt từ Gateway qua 3 microservices để trace request khi gặp lỗi. Sẽ bổ sung Micrometer Tracing trong giai đoạn nâng cao. |
| Service Discovery & Centralized Config | **P2 (Low)** | Các URL microservice hiện cấu hình tĩnh trong file `application.yml`. Sẽ nâng cấp sang Eureka / Consul / Kubernetes DNS khi deploy containerized. |

---

## 10. Rollback Readiness & Operational Runbook

Trong trường hợp cần hoàn nguyên:
1. Bản refactor của Phase 1.5.1 không làm thay đổi cấu trúc bảng cơ sở dữ liệu `movieloom_db`.
2. Không thêm bớt bất kỳ cột hay ràng buộc FK nào trên MySQL.
3. Code changes hoàn toàn tương thích ngược với API contracts của Frontend và Ticket Service.
4. Hoàn nguyên mã nguồn bằng cách discard working tree trên Git:
   `git restore backend-service/ gateway-service/ interaction-service/ movie-service/`

---

## 11. Phase 2 Readiness Evaluation

### ĐÁNH GIÁ CHUNG: **ĐỦ ĐIỀU KIỆN (READY FOR PHASE 2)**

- **Kiến trúc phân rã (Microservices Decomposition):** Hoàn thành chuẩn mực theo domain DDD. 3 microservices độc lập, tự chủ nghiệp vụ và dữ liệu.
- **Tích hợp & Khả năng chịu lỗi (Resilience & Integration):** Đã xử lý triệt để N+1 HTTP query, cấu hình timeout chặt chẽ và fallback an toàn khi service phụ thuộc gặp sự cố.
- **Bảo mật (Security):** Tước bỏ identity header giả mạo tại Gateway, kiểm soát RBAC tuyệt đối, duy trì Defense-in-Depth ở downstream.
- **Độ tin cậy kiểm thử (Test Automation):** 50 bài kiểm thử tự động trên toàn hệ thống chạy thành công 100%, không sử dụng mock rỗng.

