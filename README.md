# MovieLoom - Microservices Ecosystem Startup Guide

Hệ thống MovieLoom được triển khai theo kiến trúc Microservices với API Gateway đóng vai trò làm điểm truy cập duy nhất

---

## Danh Sách Các Services & Ports

| Tên Dịch Vụ | Port | Công Nghệ | Trách Nhiệm Chính |
|---|---|---|---|
| **MySQL Database** | `3306` | Docker MySQL 8.0 | Cơ sở dữ liệu chính (`movieloom_db`) |
| **API Gateway** | `8080` | Spring Cloud Gateway | Điểm truy cập duy nhất, bảo mật JWT, strip headers, dedupe CORS |
| **Identity Service** | `8081` | Spring Boot 4 / Java 21 | Xác thực, Đăng ký/Đăng nhập, User Profile, Admin Users, Admin Stats, Booking Proxy |
| **Movie Service** | `8082` | Spring Boot 4 / Java 21 | Danh mục phim, Chi tiết, Thể loại, Tìm kiếm, Admin Movie CRUD, Đồng bộ AI |
| **Interaction Service**| `8083` | Spring Boot 4 / Java 21 | Đánh giá (Ratings), Watchlist, Phim yêu thích, Lịch sử xem, Kích hoạt làm mới AI Cache |
| **Ticket Service** | `8002` | Node.js / Express | Rạp chiếu, Suất chiếu, Ghế ngồi, Đặt vé, Thanh toán VNPay |
| **AI Core Service** | `8000` | Python / FastAPI | Gợi ý theo nội dung (Content-based), Phim tương tự, Chatbot RecSys |
| **AI CF Service** | `8001` | Python / FastAPI | Gợi ý lọc cộng tác (Item-based Collaborative Filtering) |
| **Frontend Web** | `5173` | React 19 / Vite | Giao diện người dùng Web SPA |

---

## Hướng Dẫn Khởi Chạy Chi Tiết

Mở các cửa sổ Terminal/PowerShell riêng biệt và khởi chạy theo các bước dưới đây:

### 1. Cơ sở dữ liệu (MySQL Database - Port 3306)
Nếu container đã tạo:
```powershell
docker start movieloom-mysql
```
Nếu tạo mới lần đầu:
```powershell
docker run --name movieloom-mysql -e MYSQL_ROOT_PASSWORD=123456 -e MYSQL_DATABASE=movieloom_db -p 3306:3306 -d mysql:8.0
```

---

### 2. Dịch vụ AI Recommendation (Python FastAPI)
Kích hoạt môi trường ảo và chạy 2 terminal:

**Terminal 1 — AI Core Service (Port 8000):**
```powershell
cd ai-service
.\venv\Scripts\Activate.ps1
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

**Terminal 2 — Collaborative Filtering Service (Port 8001):**
```powershell
cd ai-service
.\venv\Scripts\Activate.ps1
uvicorn collaborative_service:app --host 0.0.0.0 --port 8001 --reload
```

---

### 3. Ticket Service (Port 8002 - Node.js Cinema & VNPay)
```powershell
cd ticket-service
npm install
npm start
```

---

### 4. Backend Microservices (Spring Boot / Java 21)

**Terminal 3 — Identity Service (Port 8081):**
```powershell
cd backend-service
.\run.ps1
# hoặc: .\mvnw.cmd spring-boot:run
```

**Terminal 4 — Movie Service (Port 8082):**
```powershell
cd movie-service
.\run.ps1
# hoặc: .\mvnw.cmd spring-boot:run
```

**Terminal 5 — Interaction Service (Port 8083):**
```powershell
cd interaction-service
.\run.ps1
# hoặc: .\mvnw.cmd spring-boot:run
```

---

### 5. API Gateway (Port 8080 - Điểm Vào Duy Nhất)
Khởi động sau khi các microservices backend đã sẵn sàng:
```powershell
cd gateway-service
.\run.ps1
# hoặc: .\mvnw.cmd spring-boot:run
```

---

### 6. Frontend Web (Port 5173 - React Vite)
```powershell
cd frontend-web
npm install
npm run dev
```

Truy cập ứng dụng tại: [http://localhost:5173](http://localhost:5173)

---

## Ghi Chú Kiến Trúc & Định Tuyến (Routing)

1. **Frontend kết nối tập trung:**
   - Client Frontend chỉ gọi trực tiếp tới Gateway tại `http://localhost:8080`.
   - Gateway tự động xác thực token JWT, chuẩn hóa URL, gán định danh an toàn (`X-User-Id`, `X-User-Email`) và forward tới microservice tương ứng.
2. **Quy tắc điều phối của API Gateway:**
   - `/api/v1/auth/**`, `/api/v1/user/me`, `/api/v1/admin/**` (trừ movies), `/api/v1/booking/**` $\rightarrow$ **`identity-service:8081`**
   - `/api/v1/admin/movies/**`, `/api/v1/movies/**`, `/api/v1/recommendation/**`, `/api/v1/collaborative/**` $\rightarrow$ **`movie-service:8082`**
   - `/api/v1/ratings/**`, `/api/v1/user/watchlist/**`, `/api/v1/user/favorites/**`, `/api/v1/user/watch-history/**` $\rightarrow$ **`interaction-service:8083`**
   - `/api/v1/tickets/**`, `/cinemas/**`, `/showtimes/**`, `/bookings/**`, `/payments/**` $\rightarrow$ **`ticket-service:8002`**
   - `/api/v1/ai/core/**` $\rightarrow$ **`ai-service-core:8000`**
   - `/api/v1/ai/cf/**` $\rightarrow$ **`ai-service-cf:8001`**
3. **Kiểm tra hệ thống (Health Check):**
   - Gateway Health: `GET http://localhost:8080/actuator/health`
