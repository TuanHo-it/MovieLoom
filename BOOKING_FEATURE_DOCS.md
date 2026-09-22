# 📋 MOVIELOOM — TÀI LIỆU KỸ THUẬT: TÍNH NĂNG ĐẶT VÉ XEM PHIM

> Tài liệu này ghi lại toàn bộ những thay đổi đã thực hiện để tích hợp tính năng **Đặt Vé Xem Phim** vào hệ thống MovieLoom.

---

## 🏗️ Kiến trúc hệ thống

```
[React Frontend :5173]
    │
    ├── /api/v1/movies/**        ──────────────────┐
    ├── /api/v1/user/**          ──────────────────┤
    ├── /api/v1/ratings/**       ──────────────────┤
    ├── /api/v1/recommendation/**──────────────────┤
    └── /api/v1/booking/**  (MỚI)─────────────────┤
                                                    ▼
                            [Spring Boot Backend :8080]
                                    │  HTTP proxy (nội bộ)
                                    ▼
    [Ticket Service :8002]      [AI Service :8000/8001]
      Express.js Node              Python FastAPI
    (MỚI — vendor API mock)
                ↕
           [MySQL :3306]
```

### Vai trò từng service

| Service | Port | Công nghệ | Chức năng |
|---|---|---|---|
| Frontend | 5173 | React + Vite | Giao diện người dùng |
| Backend (BFF) | 8080 | Spring Boot 4 + Java 21 | API chính, auth JWT, proxy |
| **Ticket Service** (MỚI) | **8002** | **Express.js Node.js** | **Rạp, suất chiếu, đặt vé** |
| AI Service | 8000 | Python FastAPI | Gợi ý phim FAISS |
| CF Service | 8001 | Python | Collaborative Filtering |
| MySQL | 3306 | MySQL 8 | Database chính |

---

## 🚀 HƯỚNG DẪN CHẠY TẤT CẢ SERVICES

> Mở 4 terminal riêng biệt, chạy theo thứ tự sau:

### Terminal 1 — MySQL
Đảm bảo MySQL đang chạy:
```
net start MySQL80
```

### Terminal 2 — Ticket Service (chạy TRƯỚC backend)
```powershell
cd "d:\College stuff\Doantotnghiep\ticket-service"
npm start
```
Kết quả mong đợi: Server running on http://localhost:8002

Kiểm tra nhanh: http://localhost:8002/health

### Terminal 3 — Spring Boot Backend
```powershell
cd "d:\College stuff\Doantotnghiep\backend-service"
.\mvnw spring-boot:run
```
Hoặc chạy từ IntelliJ IDEA.

Kiểm tra nhanh: http://localhost:8080/api/v1/movies/top10

### Terminal 4 — Frontend (đang chạy sẵn)
```powershell
cd "d:\College stuff\Doantotnghiep\frontend-web"
npm run dev
```
Truy cập: http://localhost:5173

### Terminal 5 — AI Service (tuỳ chọn)
```powershell
cd "d:\College stuff\Doantotnghiep"
.\.venv\Scripts\activate
python ai-service/main.py
```

---

## 🧪 HƯỚNG DẪN TEST

### Test 1 — API Ticket Service trực tiếp

```
GET  http://localhost:8002/health
GET  http://localhost:8002/cinemas
GET  http://localhost:8002/cinemas?city=Hà Nội
GET  http://localhost:8002/showtimes?cinemaId=cgv-vincom-ba-trieu&movieId=550
GET  http://localhost:8002/showtimes/{showtimeId}/seats
```

Đặt vé test:
```
POST http://localhost:8002/bookings
Content-Type: application/json

{
  "userId": "test@email.com",
  "movieId": "550",
  "movieTitle": "Fight Club",
  "showtimeId": "st_cgv-vincom-ba-trieu_hall-1_550_2026-09-15_0930",
  "cinemaId": "cgv-vincom-ba-trieu",
  "cinemaName": "CGV Vincom Center Bà Triệu",
  "hallName": "Screen 1 — Standard",
  "date": "2026-09-15",
  "startTime": "09:30",
  "seats": [{"code": "A1", "type": "STANDARD", "price": 85000}],
  "totalAmount": 85000
}
```

### Test 2 — Qua Spring Boot Proxy

Public (không cần token):
```
GET http://localhost:8080/api/v1/booking/cinemas
GET http://localhost:8080/api/v1/booking/showtimes?cinemaId=cgv-vincom-ba-trieu&movieId=550
GET http://localhost:8080/api/v1/booking/showtimes/{id}/seats
```

Cần JWT:
```
POST http://localhost:8080/api/v1/auth/login
{ "email": "your@email.com", "password": "yourpassword" }
→ lấy token

POST http://localhost:8080/api/v1/booking/bookings
Authorization: Bearer {token}

GET http://localhost:8080/api/v1/booking/bookings/my
Authorization: Bearer {token}

DELETE http://localhost:8080/api/v1/booking/bookings/{bookingId}
Authorization: Bearer {token}
```

### Test 3 — UI End-to-End

1. Đăng nhập tài khoản
2. Vào trang phim có status = "Released" (ví dụ: /movie/550)
3. Kiểm tra: badge "● Đang chiếu" + nút "🎟 Đặt vé ngay" hiện ra
4. Click nút → Modal 4 bước mở
5. Bước 1: Chọn rạp (8 rạp hiện ra)
6. Bước 2: Chọn ngày/suất chiếu
7. Bước 3: Click chọn ghế (xanh → vàng)
8. Bước 4: Xác nhận → Thành công với booking code MLOOM-BK...
9. Vào /my-tickets → thấy vé với badge "Đã xác nhận"
10. Hủy vé → badge chuyển "Đã hủy"

---

## 📁 DANH SÁCH FILES ĐÃ THAY ĐỔI

### 🆕 Files mới — Ticket Service

| File | Mô tả |
|---|---|
| ticket-service/package.json | Express, cors, uuid |
| ticket-service/server.js | Entry point port 8002 |
| ticket-service/data/cinemas.js | 8 rạp mock |
| ticket-service/data/showtimes.js | Generator suất chiếu 7 ngày |
| ticket-service/routes/cinemas.js | GET /cinemas, /cinemas/:id |
| ticket-service/routes/showtimes.js | GET /showtimes, /showtimes/:id/seats |
| ticket-service/routes/bookings.js | POST/GET/DELETE /bookings |

### 🆕 Files mới — Spring Boot

| File | Mô tả |
|---|---|
| config/RestTemplateConfig.java | Bean RestTemplate |
| service/TicketServiceClient.java | HTTP client gọi ticket service |
| controller/BookingProxyController.java | /api/v1/booking/** proxy |

### 🆕 Files mới — Frontend

| File | Mô tả |
|---|---|
| src/services/bookingService.js | Service layer (getCinemas, bookTicket...) |
| src/components/BookingModal.jsx | Modal 4 bước đặt vé |
| src/pages/MyTicketsPage.jsx | Trang /my-tickets |

### 🔧 Files đã sửa

| File | Thay đổi |
|---|---|
| config/SecurityConfig.java | Thêm rules booking endpoints |
| resources/application.properties | Thêm ticket.service.url |
| pages/MovieDetailPage.jsx | Nút đặt vé + BookingModal render |
| App.jsx | Route /my-tickets |
| components/Navbar.jsx | Link Vé của tôi trong dropdown |

---

## 🔄 LUỒNG HOẠT ĐỘNG

### Luồng đặt vé (đầy đủ):

```
1. User click "Đặt vé ngay" trên MovieDetailPage (chỉ hiện nếu status=Released)
2. BookingModal mở, gọi getCinemas(movieId) → bookingService.js
3. bookingService → GET /api/v1/booking/cinemas → Spring Boot
4. Spring Boot (không cần JWT) → TicketServiceClient → GET localhost:8002/cinemas
5. Ticket Service trả về 8 rạp → ngược về Frontend → hiển thị

6. User chọn rạp → chọn ngày → getShowtimes(cinemaId, movieId, date)
7. Tương tự: Frontend → Spring Boot → Ticket Service → trả suất chiếu

8. User chọn suất → getSeats(showtimeId)
9. Ticket Service parse showtimeId → xác định layout ghế → random deterministic ~30% đã đặt
10. Render sơ đồ ghế: xanh=trống, tối=đã đặt, vàng=đang chọn

11. User chọn ghế → Xác nhận → bookTicket(payload)
12. Frontend → POST /api/v1/booking/bookings + JWT Bearer token
13. Spring Boot: JwtFilter validate token → extract username → thêm userId vào payload
14. → POST localhost:8002/bookings
15. Ticket Service: mở Transaction, kiểm tra chống đặt trùng ghế, tạo bookingId, lưu vào MySQL (bảng bookings & booking_seats)
16. Trả về { booking: { qrCode: "MLOOM-BK..." } }
17. Frontend hiển thị thành công

18. User vào /my-tickets → getMyTickets()
19. GET /api/v1/booking/bookings/my + JWT
20. Spring Boot extract username → GET localhost:8002/bookings?userId=username
21. Trả về danh sách vé đã đặt từ MySQL
```

---

## ⚠️ LƯU Ý QUAN TRỌNG

1. **Ticket Service đã lưu vào MySQL (`movieloom_db`)**:
   - Dữ liệu vé và trạng thái ghế được lưu bền vững vào bảng `bookings` và `booking_seats`.
   - Khởi động lại service không làm mất dữ liệu vé.
   - Cơ chế Database Transaction chống đặt trùng ghế (Double-booking) giữa nhiều người dùng cùng lúc.

2. **Phim đang chiếu** = `movie.status === "Released"` trong DB
   - Nếu muốn đổi điều kiện: sửa `isNowPlaying` trong MovieDetailPage.jsx

3. **Thứ tự khởi động quan trọng**:
   - Ticket Service PHẢI chạy TRƯỚC Spring Boot
   - Nếu Spring Boot start khi ticket service chưa chạy: các API booking trả 503

4. **Swap sang API thật** (CGV/Galaxy):
   - Chỉ cần sửa TicketServiceClient.java đổi URL
   - Frontend không cần thay đổi gì
