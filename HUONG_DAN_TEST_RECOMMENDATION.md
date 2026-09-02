# 🎬 TÀI LIỆU TÓM TẮT THAY ĐỔI & HƯỚNG DẪN KIỂM THỬ
## Tính năng: Gợi ý Phim Tương Tự (Item-to-Item Vector FAISS Recommendation)

---

## I. TỔNG HỢP CÁC THAY ĐỔI ĐÃ THỰC HIỆN

### 1. Phía AI Service (`ai-service`)
- **Tập tin chỉnh sửa:** [`ai-service/main.py`](file:///d:/College%20stuff/Doantotnghiep/ai-service/main.py) (dòng 176 - 245)
- **Nội dung:**
  - Bổ sung endpoint: `GET /api/v1/recommend/similar/{movie_id}?top_k=10`.
  - **Thuật toán:**
    1. Tra cứu vector đặc trưng $\vec{v}$ của bộ phim mục tiêu từ ma trận `movie_vectors.npy` thông qua bảng băm `id_to_idx` với độ phức tạp tối ưu $O(1)$.
    2. Truy vấn chỉ mục **FAISS FlatIP Index** (Cosine Similarity) để thu hồi Top $K + 10$ phim gần nhất.
    3. Tự động loại trừ chính bộ phim mục tiêu (`cand_id == movie_id`).
    4. Áp dụng công thức xếp hạng thích ứng kết hợp độ tương đồng ngữ nghĩa, độ tin cậy Bayesian và độ hot:
       $$Score_{final} = 0.70 \cdot Sim_{Cosine} + 0.20 \cdot BayesianRating + 0.10 \cdot PopularityScore$$
    5. Trả về danh sách phim kèm điểm số `similarity_score` và `final_ranking_score`.

---

### 2. Phía Backend Gateway (`backend-service`)
- **Tập tin chỉnh sửa:**
  1. [`backend-service/src/main/resources/application.properties`](file:///d:/College%20stuff/Doantotnghiep/backend-service/src/main/resources/application.properties):
     - Thêm biến cấu hình: `ai.similar.url=${AI_SIMILAR_URL:http://localhost:8000/api/v1/recommend/similar}`.
  2. [`backend-service/src/main/java/com/moviestream/backend_service/controller/RecommendationController.java`](file:///d:/College%20stuff/Doantotnghiep/backend-service/src/main/java/com/moviestream/backend_service/controller/RecommendationController.java):
     - Thêm endpoint trung gian: `@GetMapping("/similar/{movieId}")`.
     - **Cơ chế phục hồi an toàn (Graceful Degradation Fallback):** Khi AI Service chưa khởi chạy hoặc gặp sự cố mạng, backend sẽ tự động chuyển hướng truy vấn MySQL lấy các phim cùng thể loại/đạo diễn có lượt tương tác cao nhất. Đảm bảo giao diện người dùng **không bao giờ bị gián đoạn hay phát sinh lỗi 500**.
  3. **Sửa lỗi Database MySQL (`users` table):**
     - Chuyển 2 cột cũ `username` và `password_hash` sang trạng thái cho phép giá trị `NULL`, giúp API Đăng ký tài khoản (`/api/v1/auth/register`) hoạt động ổn định.

---

### 3. Phía Frontend Web (`frontend-web`)
- **Tập tin chỉnh sửa:**
  1. [`frontend-web/src/pages/MovieDetailPage.jsx`](file:///d:/College%20stuff/Doantotnghiep/frontend-web/src/pages/MovieDetailPage.jsx):
     - **Tách bạch 2 hàng phim độc lập:**
       - **Hàng 1: "Tác phẩm tương tự (More Like This)":** Gọi API `/api/v1/recommendation/similar/${id}?topK=12` lấy danh sách phim tương đồng ngữ nghĩa từ FAISS Index.
       - **Hàng 2: "Top 10 Phim Thịnh Hành Tuần Này":** Sử dụng component `Top10Row` chuyên biệt, gọi API `/api/v1/movies/top10` hiển thị thứ hạng `#1 - #10` kèm lượng người xem/đánh giá.
  2. [`frontend-web/src/components/MovieRowCard.jsx`](file:///d:/College%20stuff/Doantotnghiep/frontend-web/src/components/MovieRowCard.jsx):
     - Tích hợp **Huy hiệu AI Match** trên góc trên bên trái của thẻ phim (ví dụ: `✨ 94% tương đồng`) khi nhận được điểm số từ thuật toán AI.

---

## II. HƯỚNG DẪN CÁC BƯỚC KIỂM THỬ (TESTING GUIDE)

### Bước 1: Khởi động toàn bộ các dịch vụ

Mở 3 cửa sổ terminal riêng biệt:

#### 🔹 Terminal 1 — AI Service (FastAPI):
```powershell
cd "d:\College stuff\Doantotnghiep\ai-service"
.\.venv\Scripts\Activate.ps1
python -m uvicorn main:app --reload --port 8000
```
> Khi khởi động thành công, terminal sẽ thông báo: `Hệ thống đã sẵn sàng với 4803 phim!` và `Uvicorn running on http://127.0.0.1:8000`.

#### 🔹 Terminal 2 — Backend Service (Spring Boot):
```powershell
cd "d:\College stuff\Doantotnghiep\backend-service"
.\mvnw.cmd spring-boot:run
```
> Khi khởi động thành công, terminal sẽ báo: `Started BackendServiceApplication in ... seconds`.

#### 🔹 Terminal 3 — Frontend Web (React + Vite):
```powershell
cd "d:\College stuff\Doantotnghiep\frontend-web"
npm run dev
```
> Web sẽ mở tại: `http://localhost:5173`.

---

### Bước 2: Kiểm thử trực tiếp bằng API (Backend & AI Service)

Bạn có thể mở một terminal PowerShell mới hoặc dùng Postman / trình duyệt để kiểm tra:

#### 1. Kiểm tra trực tiếp API AI Service (Port 8000):
Test với phim **Avatar (TMDB ID: `19995`)**:
```powershell
curl http://localhost:8000/api/v1/recommend/similar/19995?top_k=5
```
**Kết quả mong đợi:**
Trả về JSON chứa danh sách các phim khoa học viễn tưởng / phiêu lưu tương đồng (như *Aliens*, *Star Trek*, *Guardians of the Galaxy*, *Jupiter Ascending*...) kèm trường `similarity_score` từ 0.7 - 0.9+.

#### 2. Kiểm tra API trung gian Spring Boot (Port 8080):
```powershell
curl http://localhost:8080/api/v1/recommendation/similar/19995?topK=5
```
**Kết quả mong đợi:**
Spring Boot nhận dữ liệu từ AI Service và trả về JSON danh sách phim tương tự chuẩn xác.

---

### Bước 3: Kiểm thử trên Giao diện Web (Frontend)

1. Mở trình duyệt truy cập vào `http://localhost:5173`.
2. Bấm vào bất kỳ một bộ phim nào để vào trang chi tiết (ví dụ: phim **Avatar**, **Inception**, hoặc **The Dark Knight**).
3. Cuộn xuống phần đề xuất ở cuối trang chi tiết, bạn sẽ thấy **2 hàng phim riêng biệt**:
   - 🌟 **Hàng 1: "Tác phẩm tương tự (More Like This)"**:
     - Hiển thị các phim tương đồng về nội dung, thể loại và đạo diễn theo **Vector FAISS**.
     - Có huy hiệu màu xanh ngọc (emerald): `✨ XX% tương đồng` bên góc thẻ phim.
   - 🏆 **Hàng 2: "Top 10 Phim Thịnh Hành Tuần Này"**:
     - Bố cục `Top10Row` chuyên biệt với thứ hạng `#1, #2, #3...` dựa trên lượt xem/độ hot của toàn bộ hệ thống.
4. Bấm vào một bộ phim bất kỳ trong hàng phim tương tự, trang web sẽ chuyển sang phim mới và tính toán lại danh sách tương tự dành riêng cho phim đó.

---

### Bước 4: Kiểm thử cơ chế dự phòng (Graceful Degradation Fallback)

1. Thử nhấn `Ctrl + C` để **tắt terminal của `ai-service`** (cổng 8000).
2. Tải lại trang chi tiết phim trên trình duyệt:
   - ✅ Mục **"Tác phẩm tương tự"** vẫn hiển thị bình thường danh sách các phim cùng thể loại lấy từ MySQL database.
   - Không xuất hiện lỗi trắng trang (White Screen) hay lỗi sập server 500.
3. Bật lại `ai-service`, hệ thống sẽ tự động chuyển lại chế độ gợi ý bằng Vector FAISS.
