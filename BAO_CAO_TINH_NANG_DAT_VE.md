# 🎟️ BÁO CÁO KỸ THUẬT: CHỨC NĂNG ĐẶT VÉ PHIM (PERSISTENT DATABASE)
**Đồ án Tốt nghiệp:** Hệ thống Gợi ý Cá nhân hóa cho Nền tảng Khám phá Phim (MovieLoom)  
**Vai trò:** Chuyên gia Lập trình Fullstack  
**Thời gian cập nhật:** Tháng 09/2026  

---

## 1. TỔNG QUAN & BỐI CẢNH DỰ ÁN

### 1.1. Mục tiêu chức năng
Trong đồ án **MovieLoom** (Nền tảng khám phá và gợi ý phim cá nhân hóa), chức năng **Đặt Vé Xem Phim (Movie Ticket Booking)** đóng vai trò cầu nối quan trọng giữa việc khám phá thông tin phim và hành động thực tế của người dùng:
- Cho phép người dùng trực tiếp tìm kiếm các rạp đang chiếu, lịch chiếu, chọn ghế trực quan theo sơ đồ phòng chiếu và đặt vé xem phim ngay trên nền tảng.
- **Ý nghĩa đối với hệ thống gợi ý (Recommendation System):** Hành vi đặt vé là một tín hiệu phản hồi ngầm định (**Implicit Feedback**) có trọng số uy tín cao nhất (vượt trên việc xem trailer, thêm vào Watchlist hay xem thông tin), giúp mô hình Collaborative Filtering và Content-Based nắm bắt chuẩn xác sở thích thực tế của người dùng.

### 1.2. Vấn đề của giải pháp trước đây (In-Memory Cache)
- Trước đây, `ticket-service` sử dụng bộ nhớ đệm tạm thời (`Map<bookingId, booking>` trong bộ nhớ RAM Node.js) để lưu trữ vé.
- **Hạn chế nghiêm trọng:**
  1. Khi dịch vụ restart hoặc xảy ra sự cố, **toàn bộ dữ liệu vé của người dùng bị biến mất**.
  2. Không có tính toàn vẹn dữ liệu (ACID transactions).
  3. Sơ đồ ghế sử dụng seed ngẫu nhiên tĩnh, **không phản ánh các ghế đã có người đặt thực tế trong hệ thống**, dẫn đến việc nhiều người có thể chọn trùng cùng một ghế.

### 1.3. Giải pháp đã thực hiện
- Nâng cấp toàn diện cơ chế lưu trữ của `ticket-service` từ Cache/In-memory sang **Cơ sở dữ liệu MySQL (`movieloom_db`)**.
- Thiết kế hệ thống bảng quan hệ chuẩn hóa: `bookings` và `booking_seats`.
- Áp dụng **Database Transactions** và cơ chế khóa hàng (**Row-Level Locking**) để chống đặt trùng ghế (Double-Booking Prevention).
- Đồng bộ hóa trạng thái ghế thời gian thực giữa cơ sở dữ liệu và giao diện người dùng.

---

## 2. KIẾN TRÚC HỆ THỐNG FULLSTACK

Hệ thống được tổ chức theo kiến trúc hướng dịch vụ (Microservices kết hợp BFF - Backend For Frontend):

```
┌────────────────────────────────────────────────────────────────────────┐
│                   React Frontend (Vite :5173)                          │
│   - MovieDetailPage: Nút "Đặt vé ngay" (khi status = "Released")       │
│   - BookingModal: Quy trình 4 bước (Rạp → Suất → Ghế → Xác nhận)       │
│   - MyTicketsPage: Quản lý vé cá nhân & Hủy vé                         │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ HTTP (REST + JWT Bearer)
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   Spring Boot Backend (:8080)                          │
│   - API Gateway / BFF (BookingProxyController)                         │
│   - Xác thực & Phân quyền (JwtAuthenticationFilter)                    │
│   - Trích xuất định danh người dùng (userId / email) từ Token          │
│   - Chuyển tiếp (Proxy) tới TicketServiceClient                        │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ HTTP REST nội bộ
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   Ticket Service (Node.js Express :8002)               │
│   - Quản lý rạp (8 rạp) & Suất chiếu động (7 ngày)                     │
│   - Engine sinh sơ đồ ghế theo chuẩn rạp (Standard, VIP, IMAX, 4DX)    │
│   - Điều phối giao dịch đặt vé & giải phóng ghế khi hủy vé             │
│   - Connection Pool (mysql2/promise)                                   │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ TCP :3306
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   MySQL Database 8.4 (movieloom_db)                    │
│   ├── movies, users, watch_history, watchlist, movie_ratings           │
│   ├── [MỚI] bookings (Lưu thông tin giao dịch & mã vé QR)              │
│   └── [MỚI] booking_seats (Lưu trạng thái ghế & chống đặt trùng)       │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 3. THIẾT KẾ CƠ SỞ DỮ LIỆU (DATABASE SCHEMA)

Cơ sở dữ liệu được tích hợp trực tiếp vào schema `movieloom_db` để đảm bảo tính nhất quán với toàn bộ đồ án.

### 3.1. Bảng `bookings`
Lưu trữ thông tin chi tiết từng vé của người dùng.

```sql
CREATE TABLE IF NOT EXISTS bookings (
    id VARCHAR(50) PRIMARY KEY COMMENT 'Mã đặt vé duy nhất (ví dụ: BKMUCUYLVT)',
    user_id VARCHAR(191) NOT NULL COMMENT 'Email hoặc định danh người dùng',
    movie_id VARCHAR(50) NOT NULL COMMENT 'ID của phim từ bảng movies',
    movie_title VARCHAR(255) NOT NULL,
    movie_poster TEXT,
    showtime_id VARCHAR(191) NOT NULL COMMENT 'ID suất chiếu duy nhất',
    cinema_id VARCHAR(100) NOT NULL,
    cinema_name VARCHAR(255) NOT NULL,
    hall_name VARCHAR(100),
    hall_type VARCHAR(50),
    booking_date VARCHAR(20) NOT NULL COMMENT 'Ngày chiếu YYYY-MM-DD',
    start_time VARCHAR(20) NOT NULL,
    end_time VARCHAR(20),
    seats JSON NOT NULL COMMENT 'Danh sách ghế đã đặt [{code, type, price}]',
    total_amount DECIMAL(12, 2) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'CONFIRMED' COMMENT 'CONFIRMED hoặc CANCELLED',
    booked_at DATETIME NOT NULL,
    cancelled_at DATETIME DEFAULT NULL,
    qr_code VARCHAR(100) COMMENT 'Mã QR hiển thị trên vé (MLOOM-BK...)',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_user_id (user_id),
    INDEX idx_showtime_id (showtime_id),
    INDEX idx_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### 3.2. Bảng `booking_seats`
Lưu trữ chi tiết từng ghế của suất chiếu, phục vụ tra cứu nhanh và ràng buộc tranh chấp.

```sql
CREATE TABLE IF NOT EXISTS booking_seats (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    booking_id VARCHAR(50) NOT NULL,
    showtime_id VARCHAR(191) NOT NULL,
    seat_code VARCHAR(10) NOT NULL COMMENT 'Mã ghế: A1, B5, J12...',
    seat_type VARCHAR(30) DEFAULT 'STANDARD',
    price DECIMAL(12, 2) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'CONFIRMED' COMMENT 'CONFIRMED hoặc CANCELLED',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_showtime_status (showtime_id, status),
    INDEX idx_booking_id (booking_id),
    CONSTRAINT fk_booking_seats_booking FOREIGN KEY (booking_id) 
        REFERENCES bookings(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

---

## 4. CƠ CHẾ XỬ LÝ ĐỒNG THỜI & CHỐNG DOUBLE-BOOKING

Một trong những bài toán phức tạp nhất của hệ thống đặt vé là **kiểm soát tương tranh (Concurrency Control)** khi nhiều người dùng cùng lúc đặt cùng một ghế trên một suất chiếu.

### 4.1. Thuật toán Transaction an toàn
```javascript
// Trích xuất logic xử lý trong ticket-service/routes/bookings.js
const conn = await pool.getConnection();
try {
    await conn.beginTransaction();

    // 1. Kiểm tra với Row-Level Lock (FOR UPDATE)
    const seatCodes = seats.map(s => s.code);
    const [conflictRows] = await conn.query(
        `SELECT seat_code FROM booking_seats 
         WHERE showtime_id = ? AND seat_code IN (?) AND status = 'CONFIRMED' 
         FOR UPDATE`,
        [showtimeId, seatCodes]
    );

    // 2. Nếu phát hiện ghế đã có người đặt, Rollback ngay lập tức
    if (conflictRows.length > 0) {
        await conn.rollback();
        return res.status(409).json({
            error: `Ghế [${conflictRows.map(r => r.seat_code).join(', ')}] đã có người đặt trước đó. Vui lòng chọn ghế khác!`,
            occupiedSeats: conflictRows.map(r => r.seat_code),
        });
    }

    // 3. Nếu ghế còn trống, ghi nhận vào bảng bookings và booking_seats
    await conn.query(`INSERT INTO bookings (...) VALUES (...)`, [...]);
    for (const seat of seats) {
        await conn.query(`INSERT INTO booking_seats (...) VALUES (...)`, [...]);
    }

    // 4. Cam kết giao dịch
    await conn.commit();
} catch (err) {
    await conn.rollback();
    throw err;
} finally {
    conn.release();
}
```

### 4.2. Đồng bộ trạng thái ghế thời gian thực (`showtimes.js`)
Khi người dùng mở sơ đồ phòng chiếu:
1. Hệ thống tính toán layout tiêu chuẩn theo phòng chiếu (hàng ghế, số cột, loại ghế).
2. Đồng thời thực hiện câu lệnh SQL:
   ```sql
   SELECT seat_code FROM booking_seats WHERE showtime_id = ? AND status = 'CONFIRMED';
   ```
3. Ghế đã được đặt trong database sẽ được gán cờ `status = 'BOOKED'` ngay lập tức.
4. Khi người dùng thực hiện **Hủy vé (Cancel)**, trạng thái trong cả 2 bảng chuyển thành `CANCELLED`, ghế tự động quay về trạng thái `AVAILABLE` cho những người dùng khác đặt.

---

## 5. ĐẶC TẢ API CHI TIẾT (API SPECIFICATION)

### 5.1. Nhóm API Quản lý Rạp & Suất chiếu
| Method | Endpoint | Quyền | Mô tả |
|---|---|---|---|
| `GET` | `/cinemas` | Public | Lấy danh sách 8 cụm rạp đối tác (CGV, Galaxy, Lotte, Beta) |
| `GET` | `/cinemas/:id` | Public | Xem thông tin chi tiết một rạp và các phòng chiếu |
| `GET` | `/showtimes` | Public | Lấy danh sách suất chiếu theo `cinemaId`, `movieId`, `date` |
| `GET` | `/showtimes/:id/seats` | Public | Lấy sơ đồ ghế và trạng thái khả dụng thực tế từ DB |

### 5.2. Nhóm API Giao dịch Đặt vé
| Method | Endpoint | Quyền | Mô tả |
|---|---|---|---|
| `POST` | `/bookings` | JWT Auth | Tạo đơn đặt vé mới (lưu MySQL, kiểm tra tranh chấp) |
| `GET` | `/bookings?userId=...` | JWT Auth | Lấy toàn bộ lịch sử vé của người dùng từ MySQL |
| `GET` | `/bookings/:id` | JWT Auth | Xem chi tiết 1 vé theo mã đặt chỗ |
| `DELETE` | `/bookings/:id?userId=...`| JWT Auth | Hủy vé đã đặt (giải phóng ghế về trạng thái trống) |

#### Mẫu Request Đặt vé (`POST /bookings`):
```json
{
  "userId": "student@movieloom.edu.vn",
  "movieId": "550",
  "movieTitle": "Fight Club",
  "moviePoster": "/pB8BM7pdSp6B6Ih7QZ4DrQ3PmJK.jpg",
  "showtimeId": "st_cgv-vincom-ba-trieu_hall-1_550_2026-09-22_0930",
  "cinemaId": "cgv-vincom-ba-trieu",
  "cinemaName": "CGV Vincom Center Bà Triệu",
  "hallName": "Screen 1 — Standard",
  "hallType": "STANDARD",
  "date": "2026-09-22",
  "startTime": "09:30",
  "endTime": "11:30",
  "seats": [
    { "code": "A1", "type": "STANDARD", "price": 85000 },
    { "code": "A2", "type": "STANDARD", "price": 85000 }
  ],
  "totalAmount": 170000
}
```

#### Mẫu Response Thành công (HTTP 201):
```json
{
  "success": true,
  "booking": {
    "id": "BKMUCUYLVT",
    "userId": "student@movieloom.edu.vn",
    "movieId": "550",
    "movieTitle": "Fight Club",
    "moviePoster": "/pB8BM7pdSp6B6Ih7QZ4DrQ3PmJK.jpg",
    "showtimeId": "st_cgv-vincom-ba-trieu_hall-1_550_2026-09-22_0930",
    "cinemaId": "cgv-vincom-ba-trieu",
    "cinemaName": "CGV Vincom Center Bà Triệu",
    "hallName": "Screen 1 — Standard",
    "hallType": "STANDARD",
    "date": "2026-09-22",
    "startTime": "09:30",
    "endTime": "11:30",
    "seats": [
      { "code": "A1", "type": "STANDARD", "price": 85000 },
      { "code": "A2", "type": "STANDARD", "price": 85000 }
    ],
    "totalAmount": 170000,
    "status": "CONFIRMED",
    "bookedAt": "2026-09-22T15:57:57.449Z",
    "qrCode": "MLOOM-BKMUCUYLVT"
  }
}
```

---

## 6. KẾT QUẢ KIỂM THỬ THỰC TẾ (VERIFICATION RESULTS)

Đã thực hiện chuỗi kịch bản kiểm thử toàn diện trên môi trường thực tế:

| STT | Kịch bản kiểm thử | Kết quả mong đợi | Kết quả thực tế | Trạng thái |
|---|---|---|---|:---:|
| 1 | Khởi tạo bảng tự động (`initDatabase`) | Bảng `bookings` & `booking_seats` được tạo trong `movieloom_db` | Đã kiểm tra và tạo thành công | **PASS** |
| 2 | Kiểm tra kết nối Health Check (`GET /health`) | Trả về status `UP`, `database: CONNECTED` | `{ status: "UP", database: { status: "CONNECTED" } }` | **PASS** |
| 3 | Đặt vé mới (`POST /bookings`) với ghế A1, A2 | Dữ liệu lưu vào 2 bảng trong MySQL, trả về HTTP 201 | Trả về mã vé `BKMUCUYLVT`, đã ghi nhận vào DB | **PASS** |
| 4 | Chống đặt trùng ghế (Double-booking) | Thử đặt lại ghế A1 cho cùng suất chiếu | Server rollback transaction và trả về **HTTP 409 Conflict** | **PASS** |
| 5 | Đồng bộ sơ đồ ghế (`GET /showtimes/:id/seats`)| Ghế A1, A2 hiển thị trạng thái `BOOKED` | Sơ đồ ghế hiển thị chính xác A1, A2 là `BOOKED` | **PASS** |
| 6 | Lấy lịch sử vé của người dùng | Truy vấn MySQL trả về danh sách vé sắp xếp giảm dần | Lấy chính xác 1 vé `BKMUCUYLVT` với đủ thông tin ghế | **PASS** |
| 7 | Phân quyền khi hủy vé | User khác hủy vé bị từ chối với HTTP 403 | Trả về đúng **HTTP 403 Forbidden** | **PASS** |
| 8 | Hủy vé chính chủ (`DELETE /bookings/:id`)| Cập nhật trạng thái `CANCELLED` và giải phóng ghế | Vé chuyển `CANCELLED`, ghế A1 và A2 trở lại `AVAILABLE` | **PASS** |
| 9 | Tích hợp Spring Boot Proxy | Gọi qua cổng 8080 chuyển tiếp mượt mà tới Ticket Service | Spring Boot proxy trả về 8 rạp và sơ đồ 140 ghế chính xác | **PASS** |
| 10| Kiểm tra tính bền vững (Persistence) | Dữ liệu vé và trạng thái ghế không bị mất khi restart server | Khởi động lại service, dữ liệu từ MySQL vẫn toàn vẹn 100% | **PASS** |

---

## 7. HƯỚNG DẪN VẬN HÀNH & TRIỂN KHAI

### 7.1. Cấu hình môi trường (`ticket-service`)
Dịch vụ tự động sử dụng các biến môi trường sau (có giá trị mặc định tương thích với `backend-service`):
```env
PORT=8002
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=01238780545
DB_NAME=movieloom_db
```

### 7.2. Lệnh khởi chạy
```bash
# 1. Đảm bảo MySQL container đang chạy
docker start movieloom-mysql

# 2. Khởi chạy Ticket Service
cd ticket-service
npm start
# Hoặc với nodemon: npm run dev

# 3. Khởi chạy Spring Boot Backend
cd backend-service
./mvnw spring-boot:run

# 4. Khởi chạy Frontend
cd frontend-web
npm run dev
```

---

## 8. KẾT LUẬN

Việc chuyển đổi cơ chế lưu trữ của chức năng Đặt Vé Phim từ **Cache/In-memory** sang **Cơ sở dữ liệu MySQL (`movieloom_db`)** đã hoàn thiện toàn diện kiến trúc kỹ thuật của đồ án tốt nghiệp **MovieLoom**:
1. Đảm bảo tính **bền vững** và **toàn vẹn dữ liệu** chuẩn công nghiệp.
2. Giải quyết triệt để bài toán **tranh chấp ghế (concurrency/double-booking)**.
3. Đồng bộ dữ liệu mượt mà giữa các tầng ứng dụng (React Frontend ↔ Spring Boot Backend ↔ Ticket Service ↔ MySQL Database).
4. Cung cấp tín hiệu dữ liệu tương tác người dùng quý giá làm đầu vào cho hệ sinh thái **gợi ý phim cá nhân hóa**.
