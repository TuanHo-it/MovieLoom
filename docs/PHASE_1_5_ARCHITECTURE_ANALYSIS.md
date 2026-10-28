# MovieLoom — Phase 1.5 Architecture Analysis

## 1. Executive Summary & Monolith State

Hệ thống MovieLoom hiện tại bao gồm:
- **`gateway-service` (Port 8080)**: API Gateway chạy Spring Cloud Gateway, xử lý xác thực JWT tập trung (`JwtAuthFilter`), chuẩn hóa URL (`normalizePath`), strip headers giả mạo (`X-User-*`), và forward request đến các downstream services.
- **`backend-service` (Port 8081)**: Monolithic Spring Boot backend chịu trách nhiệm toàn bộ các nghiệp vụ Auth/User, Movie Catalog, Movie Ratings, Watchlist, Favorites, Watch History, Recommendations proxy và Booking proxy.
- **`ticket-service` (Port 8002)**: Microservice quản lý phòng chiếu, suất chiếu, đặt vé và thanh toán VNPay.
- **`ai-service`**: Gồm `ai-service-core` (Port 8000 - Content-based) và `ai-service-cf` (Port 8001 - Collaborative filtering).
- **`frontend-web` (Port 5173)**: Single Page Application React (Vite).
- **Database**: Single MySQL instance (`movieloom_db` trên port 3306).

Mục tiêu của **Phase 1.5** là phân rã `backend-service` thành ba microservices độc lập dựa trên Business Capabilities và Domain-Driven Design (DDD):
1. **`identity-service` (Port 8081)**
2. **`movie-service` (Port 8082)**
3. **`interaction-service` (Port 8083)**

---

## 2. Boundary Decomposition & Service Responsibilities

### 2.1. `identity-service` (Port 8081)
- **Bounded Context**: User Identity, Authentication, Authorization & User Profile.
- **Trách nhiệm chính**:
  - Đăng ký (`/api/v1/auth/register`), Đăng nhập (`/api/v1/auth/login`), Refresh / Logout.
  - JWT generation và xác thực tài khoản.
  - Thông tin người dùng hiện tại (`/api/v1/user/me`).
  - Quản trị người dùng dành cho Admin (`/api/v1/admin/users/**`, `/api/v1/admin/me`).
  - Quản trị thống kê Admin (`/api/v1/admin/stats`): Sử dụng API Composition để tổng hợp thống kê người dùng, phim, đánh giá và doanh thu vé.
  - Booking Proxy (`/api/v1/booking/**`, `/api/v1/user/bookings/**`, `/api/v1/payments/**`, `/api/v1/admin/bookings/**`) để duy trì backward compatibility.
- **Components**:
  - Controllers: `AuthController`, `UserController`, `AdminUserController`, `AdminController`, `AdminStatsController`, `BookingProxyController`, `AdminBookingController`.
  - Services: `AuthService`, `JwtService`, `TicketServiceClient`.
  - Entities & Repositories: `User`, `UserRepository`.
  - DTOs: `AuthResponseDTO`, `LoginRequestDTO`, `RegisterRequestDTO`, `UserDTO`, `AdminStatsDTO`.

### 2.2. `movie-service` (Port 8082)
- **Bounded Context**: Movie Catalog, Metadata, Search, Filter & Content Discovery.
- **Trách nhiệm chính**:
  - Danh mục phim (`/api/v1/movies/**`): Top 10, Upcoming, Now Playing, Details, Search, Filter theo Thể loại / Quốc gia / Năm phát hành.
  - Quản lý phim dành cho Admin (`/api/v1/admin/movies/**`): Thêm, Sửa, Xóa phim và đồng bộ AI features.
  - Tích hợp AI Recommendation (`/api/v1/recommendation/**`) và Collaborative Filtering proxy (`/api/v1/collaborative/**`).
- **Components**:
  - Controllers: `MovieController`, `AdminMovieController`, `RecommendationController`, `CollaborativeFilteringController`.
  - Services: `MovieService`, `MovieServiceImpl`.
  - Entities & Repositories: `Movie`, `MovieRepository`, `MovieSpecification`.
  - DTOs: `MovieDTO`, `RecommendationRequestDTO`, `CollaborativeRequestDTO`, `CollaborativeResponseDTO`, `CollaborativeRecommendationDTO`.

### 2.3. `interaction-service` (Port 8083)
- **Bounded Context**: User Movie Interactions & Behavioral Data.
- **Trách nhiệm chính**:
  - Đánh giá phim (`/api/v1/ratings/**`): User chấm điểm và nhận xét phim, lấy điểm trung bình và phân phối rating.
  - Danh sách yêu thích (`/api/v1/user/favorites/**`, `/api/v1/user-movies/favorite/**`).
  - Danh sách xem sau (`/api/v1/user/watchlist/**`, `/api/v1/user-movies/watchlist/**`).
  - Lịch sử xem phim (`/api/v1/user/watch-history/**`, `/api/v1/user-movies/history/**`).
  - Cung cấp dữ liệu hành vi người dùng phục vụ Collaborative Filtering.
- **Components**:
  - Controllers: `MovieRatingController`, `UserMovieController`.
  - Services: `MovieRatingService`, `UserMovieService`.
  - Entities & Repositories:
    - `MovieRating`, `MovieRatingRepository`
    - `MovieFavorite`, `MovieFavoriteRepository`
    - `WatchList`, `WatchlistRepository`
    - `WatchHistory`, `WatchHistoryRepository`
  - DTOs: `RatingRequestDTO`, `RatingResponseDTO`, `UserMovieActionDTO`, `UserHistoryItemDTO`.

---

## 3. Database Ownership & Schema Decoupling Analysis

Mô hình dữ liệu hiện tại trong cơ sở dữ liệu `movieloom_db`:

| Bảng Cơ Sở Dữ Liệu | Service Sở Hữu Chính | Ghi Chú Liên Kết |
|---|---|---|
| `users` | `identity-service` | Chứa thông tin tài khoản, mật khẩu băm, role |
| `movies` | `movie-service` | Chứa metadata phim, thể loại, đạo diễn, poster |
| `movie_ratings` | `interaction-service` | Lưu `user_id`, `movie_id`, `rating`, `review` |
| `movie_favorites` | `interaction-service` | Lưu `user_id`, `movie_id`, `created_at` |
| `watchlist` | `interaction-service` | Lưu `user_id`, `movie_id`, `added_at` |
| `watch_history` | `interaction-service` | Lưu `user_id`, `movie_id`, `watched_at` |

### Phân tích quan hệ JPA (Entity Decoupling):
- **Phát hiện quan trọng**: Trong mã nguồn gốc của `backend-service`, các thực thể `MovieRating`, `MovieFavorite`, `WatchList`, `WatchHistory` **hoàn toàn không sử dụng quan hệ đối tượng JPA** (`@ManyToOne User user`, `@ManyToOne Movie movie`). Chúng chỉ lưu trữ các trường định danh vô hướng `Long userId` và `Long movieId`.
- **Lợi ích**: Không xảy ra xung đột JPA cross-context. Mỗi service chỉ load thực thể thuộc quyền quản lý của mình.
- **Enrichment dữ liệu**: Khi `interaction-service` cần trả về chi tiết phim cho danh sách Watchlist/Favorites/History, `UserMovieController` gọi REST API sang `movie-service` (`http://localhost:8082/api/v1/movies/{id}`) hoặc trả về danh sách ID kèm metadata cần thiết mà không vi phạm tính độc lập domain.

---

## 4. API Gateway Routing & Integration Topology

```
                  [ Frontend Client (Port 5173) ]
                                 │
                                 ▼
                 [ API Gateway - Port 8080 ]
                                 │
       ┌─────────────────────────┼─────────────────────────┐
       ▼                         ▼                         ▼
[identity-service]        [movie-service]         [interaction-service]
   (Port 8081)               (Port 8082)               (Port 8083)
  - /api/v1/auth/**         - /api/v1/movies/**       - /api/v1/ratings/**
  - /api/v1/user/me         - /api/v1/admin/movies/** - /api/v1/user/watchlist/**
  - /api/v1/admin/users/**  - /api/v1/recommendation/** - /api/v1/user/favorites/**
  - /api/v1/admin/stats     - /api/v1/collaborative/**- /api/v1/user/watch-history/**
  - /api/v1/booking/**                                - /api/v1/user-movies/**
       │                         │
       ▼                         ▼
[ticket-service (8002)]   [ai-service (8000/8001)]
```

---

## 5. Step-by-Step Migration Strategy

1. **Step 1**: Hoàn thiện báo cáo phân tích kiến trúc (`docs/PHASE_1_5_ARCHITECTURE_ANALYSIS.md`).
2. **Step 2**: Thiết lập kế hoạch Database Ownership & Zero-Downtime Schema Sharing.
3. **Step 3**: Trích xuất `movie-service` (Port 8082) — độc lập, biên dịch và kiểm thử endpoint catalog.
4. **Step 4**: Trích xuất `interaction-service` (Port 8083) — độc lập, cấu hình RestTemplate sang 8082, biên dịch và kiểm thử.
5. **Step 5**: Tinh giản `backend-service` thành `identity-service` (Port 8081) — loại bỏ các class đã tách, cấu hình API composition cho `AdminStatsController`.
6. **Step 6**: Cập nhật `gateway-service/src/main/resources/application.yml` định tuyến chính xác đến 8081, 8082, 8083; chạy toàn bộ 23 gateway tests để đảm bảo zero regression.
7. **Step 7**: Kiểm tra build độc lập toàn bộ các service (`identity-service`, `movie-service`, `interaction-service`, `gateway-service`).
8. **Step 8**: Kiểm tra tính tương thích frontend và các service phụ thuộc (`ticket-service`, `ai-service`).
9. **Step 9**: Rà soát an ninh, port bindings và cấu hình bảo vệ nội bộ.
10. **Step 10**: Tạo báo cáo nghiệm thu tổng thể (`docs/PHASE_1_5_MICROSERVICES_MIGRATION_REPORT.md`).

