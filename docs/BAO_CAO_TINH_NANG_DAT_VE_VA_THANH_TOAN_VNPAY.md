# 🎟️ BÁO CÁO KỸ THUẬT: TÍNH NĂNG ĐẶT VÉ XEM PHIM & TÍCH HỢP THANH TOÁN VNPAY SANDBOX
**Đồ án Tốt nghiệp:** Hệ thống Gợi ý Cá nhân hóa cho Nền tảng Khám phá Phim (MovieLoom)  
**Vai trò:** Chuyên gia Lập trình Fullstack  
**Công nghệ:** React + Vite, Spring Boot (Java 21), Express.js (Node.js), MySQL 8.4, VNPay Sandbox API (v2.1.0)  
**Thời gian cập nhật:** Tháng 09/2026  

---

## 1. TỔNG QUAN & BỐI CẢNH ĐỒ ÁN

### 1.1. Mục tiêu và Ý nghĩa của Tính năng
Trong đồ án **MovieLoom** (Nền tảng khám phá phim và gợi ý phim cá nhân hóa), chức năng **Đặt Vé Xem Phim & Thanh Toán Trực Tuyến** mang hai ý nghĩa trọng tâm:
1. **Hoàn thiện vòng lặp trải nghiệm người dùng (End-to-End User Journey):** Từ việc xem thông tin phim, trailer, đánh giá, nhận gợi ý cá nhân hóa từ AI đến việc trực tiếp chọn rạp, chọn suất chiếu, chọn ghế trên sơ đồ trực quan và thanh toán vé điện tử qua cổng thanh toán quốc gia **VNPay**.
2. **Nguồn dữ liệu phản hồi ngầm định (Implicit Feedback) chất lượng cao nhất cho AI Recommendation:** Trong các hệ thống gợi ý hiện đại (như Netflix, Spotify hay IMDb), hành vi giao dịch thực tế (bỏ tiền thanh toán vé) thể hiện mức độ quan tâm vượt trội (**Highest Preference Weight**) so với việc chỉ click xem thông tin, thêm vào danh sách yêu thích hay xếp hạng sao. Dữ liệu này giúp mô hình **Collaborative Filtering** và **Content-Based** của đồ án đạt độ chính xác tối ưu.

### 1.2. Tiến trình Nâng cấp Hệ thống
- **Giai đoạn 1 (Nguyên mẫu ban đầu):** Lưu trữ vé tạm thời bằng bộ nhớ RAM (In-memory Cache/Map).
  - *Nhược điểm:* Dữ liệu biến mất khi restart, không thể xử lý tranh chấp ghế, sơ đồ ghế không khớp thực tế.
- **Giai đoạn 2 (Chuẩn hóa cơ sở dữ liệu quan hệ MySQL):** Di chuyển toàn bộ dữ liệu vé sang MySQL (`movieloom_db`) với 2 bảng `bookings` và `booking_seats`, áp dụng Database Transaction để chống double-booking.
- **Giai đoạn 3 (Tích hợp Cổng thanh toán VNPay Sandbox):** Kết nối chuẩn giao thức thanh toán bảo mật **VNPay v2.1.0**, hỗ trợ thanh toán thẻ ATM nội địa (NCB), QR Pay, xác thực chữ ký điện tử HMAC-SHA512, tự động giữ và giải phóng ghế theo vòng đời thanh toán.

---

## 2. KIẾN TRÚC HỆ THỐNG FULLSTACK MICROSERVICES & BFF

Hệ thống được thiết kế theo mô hình Microservices hiện đại, kết hợp mẫu kiến trúc **Backend For Frontend (BFF)** để tối ưu bảo mật và tách biệt nghiệp vụ:

```
┌────────────────────────────────────────────────────────────────────────┐
│                   React Frontend (Vite :5173)                          │
│   ├── MovieDetailPage: Nút "🎟 Đặt vé ngay"                           │
│   ├── BookingModal: Modal 4 bước (Rạp → Suất → Ghế → Thanh toán)      │
│   ├── PaymentReturnPage: Xử lý Callback URL từ VNPay & Hiển thị hóa đơn│
│   └── MyTicketsPage: Quản lý lịch sử vé cá nhân & Hủy vé               │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ HTTP REST (JWT Bearer Token)
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   Spring Boot Backend (:8080)                          │
│   ├── API Gateway / BFF (BookingProxyController)                       │
│   ├── Xác thực & Phân quyền bảo mật (JwtAuthenticationFilter)          │
│   ├── Quản lý User Session, Watchlist, Ratings & History               │
│   └── TicketServiceClient: Proxy trung chuyển yêu cầu nội bộ          │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ HTTP REST nội bộ (Proxy)
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   Ticket Service (Node.js Express :8002)               │
│   ├── Quản lý 8 cụm rạp đối tác & Suất chiếu động 7 ngày               │
│   ├── Layout engine: Ghế Standard, VIP, IMAX, 4DX, Sweetbox            │
│   ├── Quản lý giao dịch MySQL Transaction (Lock ghế & Giải phóng ghế)   │
│   └── VNPay Integration Module: Tạo URL & Xác thực Checksum SHA512     │
└───────────────────┬────────────────────────────────┬───────────────────┘
                    │ TCP :3306                      │ HTTPS Redirect
                    ▼                                ▼
┌────────────────────────────────────┐ ┌─────────────────────────────────┐
│     MySQL 8.4 (movieloom_db)       │ │     Cổng VNPay Sandbox          │
│  - bookings (Đơn vé & Thanh toán)  │ │  (https://sandbox.vnpayment.vn) │
│  - booking_seats (Ghế & Status)    │ │  - Thẻ test NCB, OTP 123456     │
└────────────────────────────────────┘ └─────────────────────────────────┘
```

---

## 3. THIẾT KẾ CƠ SỞ DỮ LIỆU (DATABASE SCHEMA)

Dữ liệu được lưu trữ trực tiếp vào cơ sở dữ liệu chính của đồ án `movieloom_db` trên MySQL 8.4, liên kết logic chặt chẽ với các bảng `users` và `movies`.

### 3.1. Bảng `bookings` (Quản lý Đơn vé & Giao dịch Thanh toán)
```sql
CREATE TABLE IF NOT EXISTS bookings (
    id VARCHAR(50) PRIMARY KEY COMMENT 'Mã đặt vé duy nhất (ví dụ: BKMUE47C2D)',
    user_id VARCHAR(191) NOT NULL COMMENT 'Email hoặc userId của người đặt',
    movie_id VARCHAR(50) NOT NULL COMMENT 'ID phim từ bảng movies',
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
    payment_method VARCHAR(30) DEFAULT 'VNPAY' COMMENT 'VNPAY hoặc DIRECT',
    payment_status VARCHAR(30) DEFAULT 'UNPAID' COMMENT 'UNPAID, PAID, FAILED',
    payment_transaction_no VARCHAR(100) DEFAULT NULL COMMENT 'Mã giao dịch từ VNPay',
    payment_bank_code VARCHAR(50) DEFAULT NULL COMMENT 'Mã ngân hàng (NCB, VCB...)',
    payment_time DATETIME DEFAULT NULL COMMENT 'Thời điểm thanh toán hoàn tất',
    status VARCHAR(20) NOT NULL DEFAULT 'CONFIRMED' COMMENT 'PENDING_PAYMENT, CONFIRMED, CANCELLED',
    booked_at DATETIME NOT NULL,
    cancelled_at DATETIME DEFAULT NULL,
    qr_code VARCHAR(100) COMMENT 'Mã QR hiển thị trên vé điện tử',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_user_id (user_id),
    INDEX idx_showtime_id (showtime_id),
    INDEX idx_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### 3.2. Bảng `booking_seats` (Quản lý Ghế ngồi & Chống Đặt trùng)
```sql
CREATE TABLE IF NOT EXISTS booking_seats (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    booking_id VARCHAR(50) NOT NULL,
    showtime_id VARCHAR(191) NOT NULL,
    seat_code VARCHAR(10) NOT NULL COMMENT 'Mã ghế: A1, B2, J10...',
    seat_type VARCHAR(30) DEFAULT 'STANDARD',
    price DECIMAL(12, 2) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'CONFIRMED' COMMENT 'PENDING_PAYMENT, CONFIRMED, CANCELLED',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_showtime_status (showtime_id, status),
    INDEX idx_booking_id (booking_id),
    CONSTRAINT fk_booking_seats_booking FOREIGN KEY (booking_id) 
        REFERENCES bookings(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

---

## 4. CHI TIẾT TÍCH HỢP CỔNG THANH TOÁN VNPAY SANDBOX

### 4.1. Thông số Cấu hình Kết nối
Các tham số được cấu hình an toàn thông qua biến môi trường (`.env`):
- `VNPAY_TMN_CODE=DT0K99TT` (Terminal ID định danh Merchant trên VNPay Sandbox)
- `VPNAY_HASH_SECRET=HNKDGDUGXOOGOWMALTTLEIQPCHMADZLT` (Secret Key bí mật tạo mã băm SHA512)
- `VNPAY_API_URL=https://sandbox.vnpayment.vn/paymentv2/vpcpay.html` (URL cổng thanh toán)
- `VNPAY_RETURN_URL=http://localhost:5173/payment-return` (URL callback trả về cho Frontend)

### 4.2. Thuật toán Ký Số Bảo Mật HMAC-SHA512
Để đảm bảo toàn vẹn dữ liệu, các tham số gửi sang VNPay phải được chuẩn hóa theo quy tắc:
1. Sắp xếp các khóa (keys) theo thứ tự bảng chữ cái (Alphabetical Sorting).
2. Chuẩn hóa mã hóa URL (`encodeURIComponent` và thay khoảng trắng bằng dấu `+`).
3. Tạo chuỗi ký `signData` bằng hàm nối query string không mã hóa thêm.
4. Băm HMAC với thuật toán SHA512 bằng khóa `HASH_SECRET` và gán vào tham số `vnp_SecureHash`.

```javascript
// Trích xuất từ ticket-service/utils/vnpay.js
function buildPaymentUrl({ bookingId, totalAmount, movieTitle, returnUrl, ipAddr }) {
    const createDate = formatVNPayDate(new Date());
    let vnp_Params = {
        vnp_Version: '2.1.0',
        vnp_Command: 'pay',
        vnp_TmnCode: TMN_CODE,
        vnp_Locale: 'vn',
        vnp_CurrCode: 'VND',
        vnp_TxnRef: bookingId,
        vnp_OrderInfo: `Thanh toan ve ${movieTitle} - Ma: ${bookingId}`,
        vnp_OrderType: 'other',
        vnp_Amount: Math.round(Number(totalAmount) * 100), // VNPay tính theo đơn vị Đồng * 100
        vnp_ReturnUrl: returnUrl,
        vnp_IpAddr: ipAddr || '127.0.0.1',
        vnp_CreateDate: createDate,
    };

    vnp_Params = sortObject(vnp_Params);
    const signData = qs.stringify(vnp_Params, { encode: false });
    const hmac = crypto.createHmac('sha512', HASH_SECRET);
    const signed = hmac.update(Buffer.from(signData, 'utf-8')).digest('hex');
    vnp_Params['vnp_SecureHash'] = signed;

    return `${VNP_URL}?${qs.stringify(vnp_Params, { encode: false })}`;
}
```

### 4.3. Vòng đời Trạng thái Ghế và Đơn vé (Seat Lifecycle Management)
1. **Khởi tạo đơn vé:** Khi người dùng nhấn nút "Thanh toán qua VNPay":
   - Đơn vé được lưu vào bảng `bookings` với `status = 'PENDING_PAYMENT'`, `payment_status = 'UNPAID'`.
   - Các ghế được ghi vào `booking_seats` với `status = 'PENDING_PAYMENT'`.
   - Ghế ngay lập tức hiển thị `status: 'BOOKED'` trên sơ đồ phòng chiếu, ngăn chặn các người dùng khác đặt trùng.
2. **Thanh toán thành công (`vnp_ResponseCode == '00'`):**
   - Đơn vé chuyển sang `status = 'CONFIRMED'`, `payment_status = 'PAID'`.
   - Ghế chuyển sang `status = 'CONFIRMED'`.
   - Lưu trữ `payment_transaction_no` và `payment_bank_code`.
3. **Thanh toán thất bại hoặc người dùng hủy giao dịch (`vnp_ResponseCode != '00'`):**
   - Đơn vé chuyển sang `status = 'CANCELLED'`, `payment_status = 'FAILED'`.
   - Ghế trong `booking_seats` chuyển sang `status = 'CANCELLED'` -> **Lập tức giải phóng ghế về trạng thái AVAILABLE** trên sơ đồ phòng chiếu.

---

## 5. ĐẶC TẢ API CHI TIẾT (API SPECIFICATION)

### 5.1. Nhóm API Quản lý Rạp, Suất chiếu & Ghế
| Method | Endpoint | Quyền | Mô tả |
|---|---|---|---|
| `GET` | `/api/v1/booking/cinemas` | Public | Lấy danh sách 8 cụm rạp đối tác (CGV, Galaxy, Lotte, Beta) |
| `GET` | `/api/v1/booking/showtimes` | Public | Lấy danh sách suất chiếu theo `cinemaId`, `movieId`, `date` |
| `GET` | `/api/v1/booking/showtimes/:id/seats` | Public | Lấy sơ đồ ghế và kiểm tra trạng thái ghế khả dụng từ MySQL |

### 5.2. Nhóm API Đặt vé & Thanh toán VNPay
| Method | Endpoint | Quyền | Mô tả |
|---|---|---|---|
| `POST` | `/api/v1/booking/bookings` | JWT Auth | Đặt vé, lưu đơn vào MySQL, trả về `paymentUrl` của VNPay |
| `POST` | `/api/v1/booking/payments/create-url` | JWT Auth | Tạo lại liên kết thanh toán VNPay Sandbox cho đơn vé |
| `GET` | `/api/v1/booking/payments/vnpay-return` | Public | Tiếp nhận kết quả thanh toán từ VNPay, kiểm tra chữ ký & cập nhật DB |
| `GET` | `/api/v1/booking/bookings/my` | JWT Auth | Lấy danh sách lịch sử vé của người dùng đang đăng nhập |
| `DELETE` | `/api/v1/booking/bookings/:id` | JWT Auth | Hủy vé đã đặt (chỉ cho phép chủ sở hữu vé) |

---

## 6. HƯỚNG DẪN TEST VNPAY SANDBOX DÀNH CHO HỘI ĐỒNG BẢO VỆ

Khi chạy thử nghiệm hoặc trình chiếu trước Hội đồng Đồ án, sử dụng thông tin thẻ thử nghiệm chính thức do VNPay cấp:

- **Ngân hàng:** Chọn **NCB** (Ngân hàng Quốc Dân)
- **Số thẻ:** `9704198526191432198`
- **Tên chủ thẻ:** `NGUYEN VAN A`
- **Ngày phát hành:** `07/15`
- **Mật khẩu OTP:** `123456`

---

## 7. KẾT LUẬN

Hệ sinh thái chức năng **Đặt vé xem phim & Thanh toán trực tuyến VNPay Sandbox** đã được tích hợp hoàn chỉnh và hoạt động ổn định trên toàn bộ hệ thống MovieLoom:
- Giao diện người dùng hiện đại, trực quan, hỗ trợ đầy đủ các bước từ chọn ghế đến thanh toán và nhận vé điện tử.
- Cơ chế bảo mật và giao dịch chuẩn công nghiệp (ACID Transactions, Row-Level Locking, HMAC-SHA512).
- Khép kín hành trình trải nghiệm người dùng trên nền tảng và cung cấp dữ liệu tương tác cốt lõi cho hệ thống gợi ý phim cá nhân hóa.
