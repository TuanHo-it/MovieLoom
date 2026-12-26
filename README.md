# MovieLoom

Hệ thống đặt vé xem phim và gợi ý phim được xây dựng theo kiến trúc Microservices với API Gateway đóng vai trò làm điểm truy cập tập trung.


## 1. Bảng Cổng Dịch Vụ & Công Nghệ

| Thành Phần | Port | Công Nghệ | Mô Tả Ngắn Gọn |
|---|---|---|---|
| **Frontend Web** | `5173` | React 19, Vite, TailwindCSS | Giao diện người dùng Web SPA |
| **API Gateway** | `8080` | Spring Cloud Gateway, WebFlux | Điểm truy cập duy nhất, định tuyến, bảo mật JWT |
| **Identity Service** | `8081` | Spring Boot 3.4, Java 21 | Xác thực JWT, tài khoản người dùng, quản trị admin |
| **Movie Service** | `8082` | Spring Boot 3.4, Java 21 | Danh mục phim, tìm kiếm, lọc thể loại, quản trị phim |
| **Interaction Service** | `8083` | Spring Boot 3.4, Java 21 | Đánh giá sao, Watchlist, Phim yêu thích, Lịch sử xem |
| **Ticket Service** | `8002` | Node.js Express, MySQL | Rạp, phòng chiếu, suất chiếu, sơ đồ ghế, đặt vé (Named Lock) |
| **Payment Service** | `8004` | Node.js Express, MySQL | Thanh toán VNPay Sandbox (HMAC-SHA512), xử lý IPN/Return |
| **Recommendation Service** | `8001` | Python FastAPI, FAISS | Gợi ý phim: Content-Based, Item-Based CF, Hybrid động |
| **AI Core Service** | `8000` | Python FastAPI, Gemini AI | Chatbot tư vấn phim, tìm kiếm ngữ nghĩa, trích xuất thực thể |
| **MySQL Database** | `3307` | MySQL 8.4 Docker | Cơ sở dữ liệu chính (`movieloom_db`) |


## 2. Khởi Chạy Nhanh (Docker Compose — Khuyên Dùng)

Trong mã nguồn đã có sẵn file `.env` cấu hình cho môi trường local. Khởi chạy toàn bộ hệ thống với Docker Compose:

```powershell
# Chỉ chạy lệnh Copy-Item bên dưới nếu chưa có file .env:
# Copy-Item .env.example .env
docker compose up -d --build
```

Kiểm tra trạng thái các container:
```powershell
docker compose ps
```

Dừng toàn bộ hệ thống:
```powershell
docker compose down
```

### Các Địa Chỉ Truy Cập Chính:
- **Giao diện Web:** [http://localhost:5173](http://localhost:5173)
- **Tài liệu API tập trung (Swagger UI):** [http://localhost:8080/swagger-ui.html](http://localhost:8080/swagger-ui.html)
- **Gateway Health Check:** [http://localhost:8080/actuator/health](http://localhost:8080/actuator/health)

### Triển Khai Môi Trường Production / Microsoft Azure:
```bash
cp .env.azure.example .env && chmod 600 .env
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```


## 3. Khởi Chạy Thủ Công Từng Dịch Vụ (Development Mode)

Nếu muốn chạy từng service riêng biệt để debug hoặc phát triển:

### Bước 1: Khởi động CSDL MySQL (Port 3307) và khởi tạo 5 database
```powershell
docker compose up -d mysql db-init
```

### Bước 2: Python Services (AI Core & Recommendation)
```powershell
# Terminal 1: AI Core Service (Port 8000)
cd ai-service
.\.venv\Scripts\Activate.ps1
uvicorn main:app --host 0.0.0.0 --port 8000 --reload

# Terminal 2: Recommendation Service (Port 8001)
cd recommend-service
.\.venv\Scripts\Activate.ps1
uvicorn main:app --host 0.0.0.0 --port 8001 --reload
```

### Bước 3: Node.js Services (Ticket & Payment)
```powershell
# Terminal 3: Ticket Service (Port 8002)
cd ticket-service
npm install
npm start

# Terminal 4: Payment Service (Port 8004)
cd payment-service
npm install
npm start
```

### Bước 4: Java Spring Boot Services
```powershell
# Terminal 5: Identity Service (Port 8081)
cd backend-service
.\mvnw.cmd spring-boot:run

# Terminal 6: Movie Service (Port 8082)
cd movie-service
.\mvnw.cmd spring-boot:run

# Terminal 7: Interaction Service (Port 8083)
cd interaction-service
.\mvnw.cmd spring-boot:run
```

### Bước 5: API Gateway (Port 8080)
```powershell
# Terminal 8: Gateway Service
cd gateway-service
.\mvnw.cmd spring-boot:run
```

### Bước 6: Frontend Web (Port 5173)
```powershell
# Terminal 9: Frontend Web
cd frontend-web
npm install
npm run dev
```


## 4. Tài Liệu API & Kiểm Thử Trực Tiếp (Swagger UI)

Hệ thống tích hợp cổng tài liệu API tập trung (Centralized Portal):

- **URL:** [http://localhost:8080/swagger-ui.html](http://localhost:8080/swagger-ui.html)
- **Chọn dịch vụ:** Sử dụng dropdown ở góc trên bên phải để chuyển đổi giữa 7 microservices.
- **Xác thực JWT:**
  1. Gọi API `POST /api/v1/auth/login` để lấy `accessToken`.
  2. Bấm nút **Authorize** ở đầu trang, nhập `Bearer <token>` để kiểm thử các API bảo vệ.


## 5. Chạy Kiểm Thử Tự Động (Automated Tests)

Xem [hướng dẫn đánh giá hệ gợi ý](evaluation/README.md) để chạy lại các phép đo ở Chương 6 và Phụ lục C từ thư mục gốc.

```powershell
# 1. Ticket Service Tests (51 tests)
cd ticket-service
npm test

# 2. Payment Service Tests (74 tests)
cd payment-service
npm test

# 3. Java Unit Tests (55 tests)
cd gateway-service ; .\mvnw.cmd test
cd backend-service ; .\mvnw.cmd test
cd movie-service ; .\mvnw.cmd test
cd interaction-service ; .\mvnw.cmd test
```
