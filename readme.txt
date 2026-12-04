HƯỚNG DẪN CÀI ĐẶT VÀ CHẠY DỰ ÁN MOVIELOOM

1. Thông tin dự án
Tên đề tài: Xây dựng Hệ thống gợi ý phim cá nhân hóa cho nền tảng khám phá phim (MovieLoom)

Danh sách các dịch vụ và cổng mặc định:
- Frontend Web: cổng 5173 (ReactJS, Vite, TailwindCSS)
- API Gateway: cổng 8080 (Spring Cloud Gateway, Java 21)
- Identity Service (backend-service): cổng 8081 (Spring Boot, quản lý tài khoản và phân quyền)
- Movie Service: cổng 8082 (Spring Boot, quản lý danh mục phim)
- Interaction Service: cổng 8083 (Spring Boot, đánh giá phim, danh sách yêu thích, lịch sử xem)
- Ticket Service: cổng 8002 (Node.js Express, quản lý rạp, suất chiếu, giữ ghế và đặt vé)
- Payment Service: cổng 8004 (Node.js Express, tích hợp thanh toán VNPay Sandbox)
- Recommendation Service: cổng 8001 (Python FastAPI, gợi ý phim Content-Based, Collaborative Filtering, Hybrid)
- AI Core Service: cổng 8000 (Python FastAPI, tìm kiếm vector FAISS và Chatbot tư vấn phim)
- MySQL Database: cổng 3307 trên máy host ánh xạ vào cổng 3306 trong Docker (MySQL 8.4)


2. Yêu cầu môi trường
- Chạy bằng Docker: Cài đặt Docker Desktop (Windows/macOS) hoặc Docker Engine kèm Docker Compose, RAM trống khoảng 6GB - 8GB.
- Chạy thủ công từng service: Cần cài Java JDK 21, Node.js 20+, Python 3.11+ và MySQL 8.4.


3. Hướng dẫn chạy dự án bằng Docker Compose
Bước 1: Mở Terminal hoặc PowerShell, di chuyển vào thư mục chứa mã nguồn dự án (thư mục có file docker-compose.yml).

Bước 2: Kiểm tra file .env tại thư mục gốc:
Trong mã nguồn đã có sẵn file .env cấu hình cho môi trường local. Nếu cần tạo lại từ file mẫu thì chạy lệnh:
  Copy-Item .env.example .env   (trên Windows PowerShell)
  cp .env.example .env          (trên Linux / macOS)

Bước 3: Khởi chạy toàn bộ hệ thống:
  docker compose up -d --build

Lần đầu chạy sẽ mất vài phút để tải image, build các service và để container db-init tự động tạo 5 database riêng cùng dữ liệu mẫu từ file data.sql.

Bước 4: Kiểm tra trạng thái các container:
  docker compose ps

Bước 5: Mở trình duyệt truy cập:
- Trang web người dùng: http://localhost:5173
- Tài liệu API (Swagger UI): http://localhost:8080/swagger-ui.html

Khi muốn dừng hệ thống:
  docker compose down


4. Hướng dẫn chạy thủ công từng dịch vụ
Nếu muốn chạy trực tiếp từng service trên máy để kiểm tra code:

Bước 1: Chạy MySQL và khởi tạo database mẫu qua Docker:
  docker compose up -d mysql db-init

Bước 2: Chạy AI Core Service (cổng 8000) và Recommendation Service (cổng 8001):
  cd ai-service
  python -m venv .venv
  .\.venv\Scripts\Activate.ps1
  pip install -r requirements.txt
  uvicorn main:app --host 0.0.0.0 --port 8000 --reload

  Mở một cửa sổ terminal khác để chạy Recommendation Service:
  cd recommend-service
  ..\ai-service\.venv\Scripts\Activate.ps1
  pip install -r requirements.txt
  uvicorn main:app --host 0.0.0.0 --port 8001 --reload

Bước 3: Chạy Ticket Service (cổng 8002) và Payment Service (cổng 8004):
  cd ticket-service
  npm install
  npm start

  Mở cửa sổ terminal khác cho Payment Service:
  cd payment-service
  npm install
  npm start

Bước 4: Chạy các dịch vụ Spring Boot và API Gateway (mỗi lệnh mở ở một terminal riêng):
  cd backend-service     ; .\mvnw.cmd spring-boot:run
  cd movie-service       ; .\mvnw.cmd spring-boot:run
  cd interaction-service ; .\mvnw.cmd spring-boot:run
  cd gateway-service     ; .\mvnw.cmd spring-boot:run

Bước 5: Chạy giao diện Frontend Web (cổng 5173):
  cd frontend-web
  npm install
  npm run dev


5. Các thông tin liên quan khác
- Dữ liệu mẫu và vector gợi ý: File data.sql (dữ liệu phim, rạp, suất chiếu) và thư mục movie-data-prep/embeddings (vector FAISS đã trích xuất sẵn) đã đi kèm trong dự án, khi chạy hệ thống sẽ tự nạp nên không cần chạy lại các script tiền xử lý dữ liệu trong movie-data-prep.
- Thẻ thanh toán thử nghiệm VNPay Sandbox khi test chức năng đặt vé:
  + Ngân hàng: NCB
  + Số thẻ: 9704198526191432198
  + Tên chủ thẻ: NGUYEN VAN A
  + Ngày phát hành: 07/15
  + Mật khẩu OTP: 123456
