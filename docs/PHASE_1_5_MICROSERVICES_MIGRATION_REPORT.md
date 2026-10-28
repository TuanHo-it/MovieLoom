# BÁO CÁO NGHIỆM THU PHASE 1.5: BACKEND MICROSERVICES DECOMPOSITION

## 1. Kiến trúc trước và sau khi tách

### Trước khi tách (Monolithic Backend):
- `gateway-service` (Port 8080) làm nhiệm vụ reverse proxy và xác thực JWT.
- Toàn bộ nghiệp vụ MovieLoom Core nằm dồn trong một khối monolith `backend-service` (Port 8081):
  - User Authentication & Authorization.
  - Movie Catalog, Search, Filtering, Metadata & Admin Movie CRUD.
  - Movie Ratings, Watchlist, Favorites, Watch History.
  - AI Content-based Recommendation & Collaborative Filtering proxy.
  - Ticket Booking Proxy & Admin Stats aggregation.
- Dẫn đến việc coupling cao, mã nguồn cồng kềnh, khó scale độc lập từng miền nghiệp vụ.

### Sau khi tách (Microservices Architecture DDD):
Hệ thống được tổ chức thành 3 microservices độc lập theo nguyên tắc Domain-Driven Design và Business Capabilities:
1. **`identity-service` (Port 8081)**: Quản lý định danh, xác thực, thông tin cá nhân, phân quyền (USER/ADMIN), điều phối API Composition cho báo cáo thống kê Admin và proxy đặt vé.
2. **`movie-service` (Port 8082)**: Quản lý toàn bộ danh mục phim, thể loại, tìm kiếm/lọc phim, CRUD phim của Admin và tích hợp AI Recommendation/Collaborative Filtering.
3. **`interaction-service` (Port 8083)**: Quản lý toàn bộ tương tác người dùng gồm chấm điểm & nhận xét phim (`ratings`), danh sách xem sau (`watchlist`), phim yêu thích (`favorites`), lịch sử xem (`watch-history`) và kích hoạt làm mới cache mô hình gợi ý AI.

Tất cả các service được điều phối thống nhất thông qua **`gateway-service` (Port 8080)**.

---

## 2. Danh sách Microservices & Ports

| Tên Service | Port | Công nghệ | Vai trò nghiệp vụ | Trạng thái |
|---|---|---|---|---|
| `gateway-service` | **8080** | Spring Boot 3.4.2 / Spring Cloud Gateway | API Gateway, JWT Verification, Stripping Spoofed Headers, Dedupe CORS | **Sẵn sàng** |
| `identity-service` | **8081** | Spring Boot 4.1.0 / Java 21 | Auth, Users, Admin Users, Admin Stats Composition, Booking Proxy | **Sẵn sàng** |
| `movie-service` | **8082** | Spring Boot 4.1.0 / Java 21 | Movie Catalog, Top 10, Upcoming, Search, Admin Movie CRUD, AI Sync | **Sẵn sàng** |
| `interaction-service` | **8083** | Spring Boot 4.1.0 / Java 21 | Movie Ratings, Watchlist, Favorites, Watch History, AI Cache Trigger | **Sẵn sàng** |
| `ticket-service` | **8002** | Node.js / Express / MySQL | Cinema, Showtimes, Seats, Bookings, VNPay Payment | **Giữ nguyên** |
| `ai-service-core` | **8000** | Python / FastAPI / Scikit-learn | Content-based Filtering, Similar Movies, Chatbot RecSys | **Giữ nguyên** |
| `ai-service-cf` | **8001** | Python / FastAPI / Scikit-learn | Item-based Collaborative Filtering RecSys | **Giữ nguyên** |
| `frontend-web` | **5173** | React 19 / Vite / TailwindCSS | Giao diện người dùng Web SPA | **Giữ nguyên** |

---

## 3. Danh mục Files & Packages đã di chuyển

### 3.1. Trích xuất sang `movie-service` (`com.moviestream.movie_service.*`):
- **Controllers**:
  - `MovieController.java` (`/api/v1/movies/**`, `/api/v1/movies/stats/summary`)
  - `AdminMovieController.java` (`/api/v1/admin/movies/**`)
  - `RecommendationController.java` (`/api/v1/recommendation/**`)
  - `CollaborativeFilteringController.java` (`/api/v1/collaborative/**`)
- **Services**:
  - `MovieService.java`, `MovieServiceImpl.java`
  - `JwtService.java`
- **Entities & Repositories**:
  - `Movie.java`
  - `MovieRepository.java`, `MovieSpecification.java`
- **DTOs**:
  - `MovieDTO.java`, `RecommendationRequestDTO.java`, `CollaborativeRequestDTO.java`, `CollaborativeResponseDTO.java`, `CollaborativeRecommendationDTO.java`, `UserHistoryItemDTO.java`
- **Configs**:
  - `SecurityConfig.java`, `JwtAuthenticationFilter.java`, `RestTemplateConfig.java`

### 3.2. Trích xuất sang `interaction-service` (`com.moviestream.interaction_service.*`):
- **Controllers**:
  - `MovieRatingController.java` (`/api/v1/ratings/**`, `/api/v1/ratings/stats/count`)
  - `UserMovieController.java` (`/api/v1/user/watchlist/**`, `/api/v1/user/favorites/**`, `/api/v1/user/watch-history/**`)
- **Services**:
  - `MovieRatingService.java`
  - `UserMovieService.java`
  - `MovieServiceClient.java` (gọi REST nội bộ sang `movie-service:8082` để enrich `MovieDTO`)
  - `JwtService.java`
- **Entities & Repositories**:
  - `MovieRating.java`, `MovieRatingRepository.java`
  - `MovieFavorite.java`, `MovieFavoriteRepository.java`
  - `WatchList.java`, `WatchlistRepository.java`
  - `WatchHistory.java`, `WatchHistoryRepository.java`
- **DTOs**:
  - `RatingRequestDTO.java`, `RatingResponseDTO.java`, `UserMovieActionDTO.java`, `UserHistoryItemDTO.java`, `MovieDTO.java`
- **Configs**:
  - `SecurityConfig.java`, `JwtAuthenticationFilter.java`, `RestTemplateConfig.java`

### 3.3. Tinh gọn trong `backend-service` (`identity-service`):
- Đã loại bỏ toàn bộ 34 files không thuộc phạm vi Identity (Movie entities, Interaction entities, Movie/Rating services và controllers).
- Cập nhật `AdminStatsController.java` theo mô hình **API Composition Pattern**:
  - Đếm Users trực tiếp từ `userRepository.count()`.
  - Lấy Movie stats từ `movie-service` (`http://localhost:8082/api/v1/movies/stats/summary`).
  - Lấy Rating stats từ `interaction-service` (`http://localhost:8083/api/v1/ratings/stats/count`).
  - Lấy Booking stats từ `ticket-service` (`ticketServiceClient.getAdminBookingStats()`).
  - Đảm bảo 100% khả năng tương thích ngược cho giao diện `AdminPage.jsx`.

---

## 4. Phân định Table Ownership trong Database `movieloom_db`

Tất cả các microservices sử dụng chung cơ sở dữ liệu `movieloom_db` (Single Database / Shared Schema) nhưng tuân thủ nghiêm ngặt ranh giới sở hữu:

| Tên Bảng MySQL | Microservice Duy Nhất Sở Hữu & Ghi Dữ Liệu | Quyền của Microservice Khác |
|---|---|---|
| `users` | **`identity-service`** | Không truy cập trực tiếp. ID và thông tin định danh được Gateway truyền tải qua JWT claim và Header `X-User-Id`. |
| `movies` | **`movie-service`** | Không truy cập trực tiếp. `interaction-service` và `identity-service` truy vấn thông tin phim qua REST API (`/api/v1/movies/{id}`). |
| `movie_ratings` | **`interaction-service`** | `movie-service` và `ai-service` chỉ đọc dữ liệu training hoặc gọi API. |
| `movie_favorites` | **`interaction-service`** | Độc quyền quản lý bởi `interaction-service`. |
| `watchlist` | **`interaction-service`** | Độc quyền quản lý bởi `interaction-service`. |
| `watch_history` | **`interaction-service`** | Độc quyền quản lý bởi `interaction-service`. |

*Đặc biệt: Không có bất kỳ foreign key constraint dạng cascade nào bị phá vỡ vì các bảng tương tác (`movie_ratings`, `movie_favorites`, `watchlist`, `watch_history`) vốn dĩ đã được thiết kế sử dụng scalar foreign keys (`user_id`, `movie_id`), không dùng quan hệ đối tượng JPA `@ManyToOne`.*

---

## 5. Cấu hình Route trên `gateway-service`

Tệp cấu hình [gateway-service/src/main/resources/application.yml](file:///e:/2627-HK1/DATN/gateway-service/src/main/resources/application.yml) đã được cập nhật định tuyến phân luồng chính xác:

```yaml
services:
  identity:
    url: ${IDENTITY_SERVICE_URL:${BACKEND_SERVICE_URL:http://localhost:8081}}
  movie:
    url: ${MOVIE_SERVICE_URL:http://localhost:8082}
  interaction:
    url: ${INTERACTION_SERVICE_URL:http://localhost:8083}
  ticket:
    url: ${TICKET_SERVICE_URL:http://localhost:8002}
  ai-core:
    url: ${AI_CORE_URL:http://localhost:8000}
  ai-cf:
    url: ${AI_CF_URL:http://localhost:8001}
```

Thứ tự ưu tiên routes trên Gateway:
1. `ticket-service-direct`: `/api/v1/tickets/**`, `/cinemas/**`, `/showtimes/**`, `/bookings/**`, `/payments/**` $\rightarrow$ `http://localhost:8002`
2. `ai-service-core` & `ai-service-cf`: `/api/v1/ai/core/**`, `/api/v1/ai/cf/**` $\rightarrow$ Ports 8000 / 8001
3. `movie-service-admin-movies`: `/api/v1/admin/movies/**` $\rightarrow$ `http://localhost:8082`
4. `movie-service-catalog`: `/api/v1/movies/**` $\rightarrow$ `http://localhost:8082`
5. `movie-service-recommendations`: `/api/v1/recommendation/**`, `/api/v1/collaborative/**` $\rightarrow$ `http://localhost:8082`
6. `interaction-service-ratings`: `/api/v1/ratings/**` $\rightarrow$ `http://localhost:8083`
7. `interaction-service-user-lists`: `/api/v1/user/watchlist/**`, `/api/v1/user/favorites/**`, `/api/v1/user/watch-history/**`, `/api/v1/user-movies/**` $\rightarrow$ `http://localhost:8083`
8. `identity-service-auth`: `/api/v1/auth/**` $\rightarrow$ `http://localhost:8081`
9. `identity-service-admin`: `/api/v1/admin/**` (users, stats, profile, bookings) $\rightarrow$ `http://localhost:8081`
10. `identity-service-user-profile`: `/api/v1/user/**`, `/api/v1/users/**` $\rightarrow$ `http://localhost:8081`
11. `identity-service-booking-proxy`: `/api/v1/booking/**` $\rightarrow$ `http://localhost:8081`

---

## 6. Kết quả Kiểm thử Toàn bộ Hệ thống

Toàn bộ các unit test và compilation check đã được thực thi thực tế trong workspace:

| Service | Lệnh thực thi | Kết quả kiểm thử | Trạng thái |
|---|---|---|---|
| `gateway-service` | `.\mvnw.cmd test` | **23/23 Tests PASS** (0 failures, 0 errors, time: 0.889s) | **PASS** |
| `movie-service` | `.\mvnw.cmd test` | **1/1 Tests PASS** (0 failures, 0 errors, 20 source files compiled) | **PASS** |
| `interaction-service` | `.\mvnw.cmd test` | **1/1 Tests PASS** (0 failures, 0 errors, 23 source files compiled) | **PASS** |
| `identity-service` (backend) | `.\mvnw.cmd test` | **1/1 Tests PASS** (0 failures, 0 errors, 22 source files compiled) | **PASS** |
| Git Whitespace Check | `git diff --check` | Không phát hiện lỗi định dạng, conflict marker hoặc whitespace | **PASS** |

---

## 7. Các vấn đề còn tồn tại & Giải pháp khuyến nghị

1. **Service Discovery / Load Balancing**:
   - Hiện tại các microservices đang được cấu hình URL cố định qua port (`8081`, `8082`, `8083`).
   - Khuyến nghị trong tương lai: Sử dụng Docker Compose network DNS alias hoặc Kubernetes Services khi deploy production.
2. **Resilience & Circuit Breaker**:
   - Trong `AdminStatsController` và `MovieServiceClient`, các lệnh gọi REST đã có khối `try-catch` fallback an toàn. Khi sang Phase 2 hoặc production có thể bổ sung Resilience4j CircuitBreaker.
3. **Database Separation (Phân tách vật lý Database)**:
   - Hiện tại cả 3 microservices đang chia sẻ chung một instance database `movieloom_db` để đảm bảo zero-downtime và không gây mất dữ liệu. Khi có yêu cầu cách ly vật lý hoàn toàn, mỗi microservice có thể sở hữu database riêng (`movieloom_identity_db`, `movieloom_movie_db`, `movieloom_interaction_db`).

---

## 8. Hướng dẫn Khởi chạy Toàn Hệ Thống

Để khởi chạy toàn bộ MovieLoom sau khi phân rã Microservices, mở các tab PowerShell tương ứng và chạy theo thứ tự:

### Bước 1: Khởi động MySQL Docker
```powershell
docker start movieloom-mysql
```

### Bước 2: Khởi động AI Services
```powershell
# Tab 1: AI Core Service (Port 8000)
cd e:\2627-HK1\DATN\ai-service
.\venv\Scripts\Activate.ps1
uvicorn main:app --port 8000 --reload

# Tab 2: AI Collaborative Filtering Service (Port 8001)
cd e:\2627-HK1\DATN\ai-service
.\venv\Scripts\Activate.ps1
uvicorn collaborative_service:app --port 8001 --reload
```

### Bước 3: Khởi động Ticket Service (Port 8002)
```powershell
# Tab 3: Ticket Service (Port 8002)
cd e:\2627-HK1\DATN\ticket-service
node server.js
```

### Bước 4: Khởi động 3 Backend Microservices
```powershell
# Tab 4: identity-service (Port 8081)
cd e:\2627-HK1\DATN\backend-service
.\run.ps1
# hoặc: .\mvnw.cmd spring-boot:run

# Tab 5: movie-service (Port 8082)
cd e:\2627-HK1\DATN\movie-service
.\run.ps1
# hoặc: .\mvnw.cmd spring-boot:run

# Tab 6: interaction-service (Port 8083)
cd e:\2627-HK1\DATN\interaction-service
.\run.ps1
# hoặc: .\mvnw.cmd spring-boot:run
```

### Bước 5: Khởi động API Gateway (Port 8080)
```powershell
# Tab 7: gateway-service (Port 8080)
cd e:\2627-HK1\DATN\gateway-service
.\run.ps1
# hoặc: .\mvnw.cmd spring-boot:run
```

### Bước 6: Khởi động Frontend Web (Port 5173)
```powershell
# Tab 8: frontend-web (Port 5173)
cd e:\2627-HK1\DATN\frontend-web
npm run dev
```

---

## 9. Đánh giá Khả năng Rollback

- **Mức độ rủi ro**: Rất thấp (Near-Zero Risk).
- **Lý do**:
  1. Không có bảng MySQL nào bị drop, alter hay truncate trong suốt quá trình phân rã.
  2. Bất kỳ lúc nào cần quay trở lại trạng thái monolith cũ, chỉ cần checkout lại thư mục `backend-service` từ git và revert `application.yml` của Gateway về trỏ tất cả sang port 8081.
  3. Cả `movie-service` và `interaction-service` là các thư mục độc lập hoàn toàn, có thể bật/tắt hoặc xóa bỏ mà không làm xáo trộn các file source gốc.

---

## 10. Đánh giá Mức độ Sẵn sàng Bước vào Phase 2

- **Trạng thái**: **100% SẴN SÀNG (READY FOR PHASE 2)**.
- **Tiêu chí hoàn thành**:
  - Không thay đổi hợp đồng API Frontend (API contracts, HTTP methods, JSON schema).
  - Không thay đổi thuật toán AI hay cơ chế đặt vé/VNPay.
  - Phân tách rõ ràng 3 domains: Identity (8081), Movie (8082), Interaction (8083).
  - Gateway định tuyến chuẩn xác, 23/23 security unit tests PASS.
  - Tuân thủ quy tắc an ninh Phase 1: Fail-fast JWT Secret, header stripping `X-User-*`, CORS deduplication.
  - Không tự ý commit git hay chuyển sang Phase 2.

