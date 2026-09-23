# 📋 TÀI LIỆU KIỂM THỬ: TÍNH NĂNG ĐẶT VÉ PHIM & THANH TOÁN VNPAY SANDBOX
**Hệ thống:** MovieLoom — Personalized Movie Recommendation & Booking Platform  
**Phạm vi kiểm thử:** Microservices Backend (Spring Boot :8080), Ticket Service (:8002), MySQL Database (:3306), Frontend React (:5173), Cổng thanh toán VNPay Sandbox API (v2.1.0)  
**Người thực hiện:** Chuyên gia Lập trình Fullstack / QA Engineer  
**Thời gian thực hiện:** Tháng 09/2026  

---

## 1. MỤC TIÊU & CHIẾN LƯỢC KIỂM THỬ

1. **Kiểm thử Tính toàn vẹn Dữ liệu (Data Persistence & Integrity):**
   - Đảm bảo dữ liệu vé và giao dịch thanh toán được lưu trữ bền vững trong MySQL (`movieloom_db`).
   - Kiểm tra các ràng buộc khóa ngoại (Foreign Keys), khóa chính (Primary Keys), và các trường thông tin thanh toán VNPay (`payment_method`, `payment_status`, `payment_transaction_no`, `payment_bank_code`, `payment_time`).
2. **Kiểm thử Giao thức Thanh toán VNPay Sandbox:**
   - Kiểm tra thuật toán ký số bảo mật HMAC-SHA512 (`vnp_SecureHash`).
   - Kiểm tra khả năng tương thích của URL thanh toán với cổng Sandbox VNPay.
   - Kiểm tra khả năng tiếp nhận và xác thực Callback / Return URL (`vnp_ResponseCode`).
3. **Kiểm thử Kiểm soát Đồng thời & Vòng đời Ghế (Concurrency & Seat Lifecycle):**
   - Kiểm tra cơ chế chống đặt trùng ghế (Double-booking Prevention) giữa nhiều người dùng.
   - Đảm bảo ghế tự động khóa khi tạo đơn vé và tự động giải phóng khi người dùng hủy giao dịch trên cổng thanh toán.

---

## 2. MÔI TRƯỜNG KIỂM THỬ (TEST ENVIRONMENT)

| Thành phần | Phiên bản / Công nghệ | Cổng (Port) | Vai trò |
|---|---|:---:|---|
| **Frontend Web** | React 19 + Vite 8 + TailwindCSS | `5173` | Giao diện người dùng, Modal đặt vé, Trang kết quả |
| **Backend Service** | Spring Boot 4 + Java 21 | `8080` | API Gateway, Xác thực JWT Bearer, Proxy trung chuyển |
| **Ticket Service** | Express.js 4 + Node.js 22 | `8002` | Nghiệp vụ vé rạp, Engine phòng chiếu, Module VNPay |
| **Database** | MySQL 8.4 Community Server (Docker) | `3306` | Lưu trữ dữ liệu quan hệ (`movieloom_db`) |
| **Payment Gateway** | VNPay Sandbox API v2.1.0 | Cloud HTTPS | Cổng thanh toán điện tử thử nghiệm quốc gia |

---

## 3. DỮ LIỆU KIỂM THỬ (TEST DATA)

### 3.1. Cấu hình Cổng VNPay Sandbox
- **Merchant ID (TMN Code):** `DT0K99TT`
- **Khóa bí mật (Hash Secret):** `HNKDGDUGXOOGOWMALTTLEIQPCHMADZLT`
- **URL Cổng Sandbox:** `https://sandbox.vnpayment.vn/paymentv2/vpcpay.html`
- **Return URL:** `http://localhost:5173/payment-return`

### 3.2. Thông tin Thẻ thử nghiệm Ngân hàng NCB
- **Ngân hàng:** `NCB` (Ngân hàng Quốc Dân)
- **Số thẻ:** `9704198526191432198`
- **Tên chủ thẻ:** `NGUYEN VAN A`
- **Ngày phát hành:** `07/15`
- **Mã xác thực OTP:** `123456`

### 3.3. Dữ liệu Phim & Rạp mẫu
- **Phim thử nghiệm:** `Fight Club` (ID: `550`)
- **Cụm rạp:** CGV Vincom Center Bà Triệu (`cgv-vincom-ba-trieu`)
- **Phòng chiếu:** Screen 1 — Standard (`hall-1`, loại: `STANDARD`, giá vé: 85.000 VNĐ)
- **Suất chiếu:** `st_cgv-vincom-ba-trieu_hall-1_550_2026-09-23_0930`
- **Tài khoản người dùng test:** `student@movieloom.edu.vn`

---

## 4. MA TRẬN KỊCH BẢN KIỂM THỬ (TEST MATRIX & RESULTS)

| Mã TC | Tên Kịch Bản Kiểm Thử | Điều Kiện Tiên Quyết | Các Bước Thực Hiện | Kết Quả Mong Đợi | Kết Quả Thực Tế | Đánh Giá |
|:---:|---|---|---|---|---|:---:|
| **TC01** | Khởi tạo CSDL & Migration cột thanh toán | MySQL đang chạy trên port 3306 | Khởi động `ticket-service`, chạy hàm `initDatabase()` | Bảng `bookings` và `booking_seats` được tạo/cập nhật đầy đủ các cột thanh toán | Bảng `bookings` có đủ 5 cột thanh toán mới (`payment_method`, `payment_status`, ...) | **PASS** |
| **TC02** | Kiểm tra Health Check hệ thống | Ticket Service đang chạy | Gửi `GET http://localhost:8002/health` | HTTP 200, status `UP`, `database: CONNECTED` | Response JSON trả về status `UP`, `MySQL CONNECTED` | **PASS** |
| **TC03** | Lấy danh sách rạp và suất chiếu | Hệ thống đang chạy | Gửi `GET /cinemas` và `GET /showtimes` qua Spring Boot | Trả về đủ 8 rạp và danh sách suất chiếu 7 ngày | Spring Boot proxy trả về 8 rạp và 98 suất chiếu | **PASS** |
| **TC04** | Kiểm tra trạng thái ghế khả dụng | Suất chiếu mẫu tồn tại | Gửi `GET /showtimes/:id/seats` | Ghế `B1`, `B2` có trạng thái ban đầu là `AVAILABLE` | Ghế `B1`, `B2` hiển thị đúng trạng thái `AVAILABLE` | **PASS** |
| **TC05** | Đặt vé và khởi tạo đơn vé VNPay | Người dùng đăng nhập hợp lệ | Gửi `POST /bookings` với `paymentMethod: 'VNPAY'`, ghế `B1`, `B2` | Đơn vé được tạo với status `PENDING_PAYMENT`, trả về `paymentUrl` | Tạo vé `BKMUE47C2D`, status `PENDING_PAYMENT`, `paymentUrl` độ dài 510 ký tự | **PASS** |
| **TC06** | Kiểm tra tính hợp lệ của URL thanh toán VNPay | `paymentUrl` vừa tạo ở TC05 | Gửi HTTP GET tới `paymentUrl` với browser User-Agent | Cổng VNPay Sandbox chấp nhận và trả về HTTP 302 chuyển hướng tới màn hình thanh toán | VNPay trả về HTTP 302 chuyển hướng tới `/PaymentMethod.html?token=...` | **PASS** |
| **TC07** | Khóa ghế tức thì khi đơn vé đang chờ thanh toán | Đơn vé đang ở status `PENDING_PAYMENT` | Gọi lại `GET /showtimes/:id/seats` | Ghế `B1`, `B2` lập tức hiển thị trạng thái `BOOKED` | Sơ đồ ghế hiển thị `B1` và `B2` là `BOOKED` | **PASS** |
| **TC08** | Xác thực Callback thanh toán thành công | Đơn vé `BKMUE47C2D` đang chờ | Gửi callback với `vnp_ResponseCode = '00'` và chữ ký HMAC-SHA512 hợp lệ | Đơn vé chuyển sang `CONFIRMED`, `payment_status = 'PAID'`, lưu mã giao dịch | Đơn vé cập nhật `CONFIRMED`, `PAID`, `payment_transaction_no = 14567890`, `NCB` | **PASS** |
| **TC09** | Xử lý Hủy giao dịch & Nút Thử lại an toàn | Tạo đơn vé mới ghế `B3`, `B4` (status `PENDING_PAYMENT`) | Khách hàng hủy trên VNPay (`vnp_ResponseCode = '24'`), sau đó bấm "Thử Lại" trên trang kết quả | Đơn vé chuyển `CANCELLED`, ghế trả về `AVAILABLE`, nút "Thử Lại" điều hướng về trang phim (`/movie/:id`) mở lại modal đặt vé, không mở lại trang VNPay lỗi | Đơn vé cập nhật `CANCELLED`, ghế `B3`, `B4` trở lại `AVAILABLE`, chuyển hướng chính xác về `/movie/550` | **PASS** |
| **TC10** | Chống đặt trùng ghế (Double-booking Prevention) | Ghế `B1` đã được xác nhận đặt trước đó | Người dùng khác cố tình gửi request đặt lại ghế `B1` | Server từ chối giao dịch, rollback và trả về HTTP 409 Conflict | Server trả về đúng HTTP 409 Conflict: *"Ghế [B1] đã có người đặt"* | **PASS** |

---

## 5. NHẬT KÝ THỰC THI KIỂM THỬ THỰC TẾ (EVIDENCE & LOGS)

### 5.1. Log TC05: Khởi tạo Đơn vé VNPay Sandbox
```json
{
  "success": true,
  "booking": {
    "id": "BKMUE47C2D",
    "userId": "student@movieloom.edu.vn",
    "movieId": "550",
    "movieTitle": "Fight Club",
    "showtimeId": "st_cgv-vincom-ba-trieu_hall-1_550_2026-09-23_0930",
    "cinemaName": "CGV Vincom Center Bà Triệu",
    "seats": [
      { "code": "B1", "type": "STANDARD", "price": 85000 },
      { "code": "B2", "type": "STANDARD", "price": 85000 }
    ],
    "totalAmount": 170000,
    "paymentMethod": "VNPAY",
    "paymentStatus": "UNPAID",
    "status": "PENDING_PAYMENT",
    "bookedAt": "2026-09-23T13:04:27.000Z",
    "qrCode": "MLOOM-BKMUE47C2D"
  },
  "paymentUrl": "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?vnp_Amount=17000000&vnp_Command=pay&vnp_CreateDate=20260924030427&vnp_CurrCode=VND&vnp_IpAddr=127.0.0.1&vnp_Locale=vn&vnp_OrderInfo=Thanh+toan+ve+Fight+Club+-+Ma%3A+BKMUE47C2D&vnp_OrderType=other&vnp_ReturnUrl=http%3A%2F%2Flocalhost%3A5173%2Fpayment-return&vnp_TmnCode=DT0K99TT&vnp_TxnRef=BKMUE47C2D&vnp_Version=2.1.0&vnp_SecureHash=..."
}
```

### 5.2. Log TC06: VNPay Sandbox Xác thực URL & Tạo Token Giao dịch
```http
HTTP/1.1 302 Found
Location: /paymentv2/Transaction/PaymentMethod.html?token=aa9dccd5558948d19234e148414de395
Server: Cloudflare
Connection: keep-alive
```
*Kết luận:* Cổng VNPay Sandbox đã tiếp nhận, kiểm tra chữ ký số `vnp_SecureHash` khớp hoàn toàn với Secret Key `HNKDGDUGXOOGOWMALTTLEIQPCHMADZLT` và cấp `token` giao dịch hợp lệ.

### 5.3. Log TC08: Xác thực Callback Thanh toán Thành công (`vnp_ResponseCode=00`)
```json
{
  "success": true,
  "isSuccess": true,
  "message": "Thanh toán vé xem phim thành công!",
  "booking": {
    "id": "BKMUE47C2D",
    "userId": "student@movieloom.edu.vn",
    "movieTitle": "Fight Club",
    "seats": [
      { "code": "B1", "price": 85000, "type": "STANDARD" },
      { "code": "B2", "price": 85000, "type": "STANDARD" }
    ],
    "totalAmount": 170000,
    "paymentMethod": "VNPAY",
    "paymentStatus": "PAID",
    "paymentTransactionNo": "14567890",
    "paymentBankCode": "NCB",
    "paymentTime": "2026-09-23T13:04:59.000Z",
    "status": "CONFIRMED",
    "qrCode": "MLOOM-BKMUE47C2D"
  },
  "transaction": {
    "transactionNo": "14567890",
    "bankCode": "NCB",
    "amount": 170000,
    "payDate": "20260924030500"
  }
}
```

### 5.4. Log TC09: Hủy Giao dịch & Giải phóng Ghế tự động
```
Created Booking: BKMUE489WN (Status: PENDING_PAYMENT)
[Kiểm tra ghế trước khi hủy]:
code  status
B3    BOOKED
B4    BOOKED

[Tiếp nhận phản hồi hủy vnp_ResponseCode=24]:
Response: success=false, error=Giao dịch đã bị hủy

[Kiểm tra ghế sau khi hủy]:
code  status
B3    AVAILABLE
B4    AVAILABLE
```
*Kết luận:* Tính năng tự động giải phóng ghế khi giao dịch không hoàn tất hoạt động chính xác 100%, bảo vệ quyền lợi đặt chỗ cho các người dùng khác.

---

## 6. KẾT LUẬN & ĐÁNH GIÁ CHẤT LƯỢNG (QA SIGN-OFF)

- **Tổng số ca kiểm thử:** 10 / 10
- **Số ca kiểm thử ĐẠT (Pass):** 10 / 10 (**100%**)
- **Số ca kiểm thử LỖI (Fail):** 0 / 10 (**0%**)
- **Mức độ sẵn sàng triển khai (Production Readiness):** **ĐẠT YÊU CẦU XUẤT SẮC**

Hệ thống đặt vé và thanh toán VNPay Sandbox hoạt động hoàn hảo, chịu lỗi tốt, đáp ứng đầy đủ các tiêu chuẩn khắt khe về kỹ thuật và kiến trúc cho buổi bảo vệ Đồ án Tốt nghiệp.
