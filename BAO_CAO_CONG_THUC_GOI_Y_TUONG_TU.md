# 📑 TÀI LIỆU THUYẾT MINH THUẬT TOÁN & CÔNG THỨC TÍNH TOÁN
# TÍNH NĂNG: GỢI Ý PHIM TƯƠNG TỰ (ITEM-TO-ITEM RECOMMENDATION)
**Đồ án Tốt nghiệp: Hệ thống Nền tảng Điện ảnh MovieStream / MovieLoom**

---

## I. MỤC TIÊU CỦA TÍNH NĂNG
Trong trang chi tiết phim (`MovieDetailPage`), khi người dùng đang theo dõi một tác phẩm điện ảnh cụ thể, hệ thống sẽ tự động phân tích các đặc trưng ngữ nghĩa và chất lượng của tác phẩm đó để đề xuất danh sách các **bộ phim tương đồng nhất (More Like This)**. 

Thay vì sử dụng các câu truy vấn SQL thông thường hoặc lấy danh sách Top thịnh hành ngẫu nhiên, hệ thống triển khai pipeline **tìm kiếm vector tương đồng (Vector Similarity Search)** với chỉ mục **FAISS** kết hợp **hàm xếp hạng thích ứng đa yếu tố (Adaptive Multi-factor Ranking)**.

---

## II. CÔNG THỨC TOÁN HỌC & CÁCH TÍNH TOÁN CHI TIẾT

Quy trình tính toán được chia làm 4 bước tuần tự:

### 1. Trích xuất đặc trưng và tạo chuỗi tổng hợp (Metadata Soup)
Để mô hình ngôn ngữ hiểu được toàn diện một bộ phim, hệ thống không chỉ nhúng riêng phần tóm tắt nội dung mà ghép nối các thuộc tính quan trọng nhất của bộ phim thành một chuỗi văn bản mô tả (Metadata Soup) $S_i$:

```
S_i = Title + " Genres: " + GenresText + " Director: " + Director + " Cast: " + TopCast + " Overview: " + Overview
```

**Ví dụ thực tế với phim *Avatar*:**
> `"Avatar Genres: Action Adventure Fantasy Science Fiction Director: James Cameron Cast: Sam Worthington Zoe Saldana Sigourney Weaver Overview: In the 22nd century, a paraplegic Marine is dispatched to the moon Pandora on a unique mission..."`

---

### 2. Nhúng ngữ nghĩa đa ngôn ngữ (Dense Vector Embeddings)
Chuỗi văn bản $S_i$ được đưa qua mô hình Transformer tiền huấn luyện **`paraphrase-multilingual-MiniLM-L12-v2`** để ánh xạ sang một vector ngữ nghĩa không gian thực 384 chiều:

```
u_i = SentenceTransformer(S_i)
```
- Không gian vector: Vector $u_i$ có đúng **384 chiều** số thực (float32).
- Khả năng đa ngôn ngữ: Mô hình hỗ trợ đối sánh tương đồng ngữ nghĩa giữa cả tiếng Anh và tiếng Việt.

---

### 3. Chuẩn hóa L2 (L2 Normalization)
Để tối ưu hóa tốc độ tính toán ma trận trên bộ xử lý và FAISS, vector $u_i$ được chuẩn hóa theo độ dài Euclid (L2 norm) về độ dài đơn vị bằng 1:

```
v_i = u_i / ||u_i||_2
```
Với $||u_i||_2 = \sqrt{\sum_{k=1}^{384} (u_{i,k})^2}$.

**Ý nghĩa:** Khi các vector đều có độ dài bằng 1, khoảng cách góc giữa hai vector (Cosine Similarity) bằng đúng tích vô hướng (Inner Product) của chúng:
```
Cosine_Similarity(v_target, v_j) = v_target · v_j = sum_{k=1}^{384} (v_{target,k} * v_{j,k})
```
Điều này cho phép hệ thống sử dụng chỉ mục **`faiss.IndexFlatIP`** (Inner Product) tính toán trực tiếp trên phần cứng C++ với tốc độ cực nhanh (dưới 2 mili-giây cho toàn bộ kho phim).

---

### 4. Công thức xếp hạng tổng hợp (Adaptive Final Ranking Score)

Nếu chỉ sử dụng thuần túy `Cosine_Similarity`, hệ thống rất dễ gặp lỗi gợi ý phải các tác phẩm có chủ đề tương tự nhưng chất lượng nội dung quá tệ (điểm rating 2-3 sao hoặc phim "rác"). 

Do đó, điểm xếp hạng cuối cùng của từng phim ứng viên $j$ được xác định theo công thức:

```
Score_final(j) = 0.70 * Sim_Cosine(j) + 0.20 * Bayesian_Rating(j) + 0.10 * Popularity_Score(j)
```

#### Chi tiết 3 thành phần trọng số:

#### Thành phần 1: Độ tương đồng ngữ nghĩa nội dung (`Sim_Cosine`) — Trọng số 70%
- Là giá trị tích vô hướng giữa vector phim đang xem và phim ứng viên:
  ```
  Sim_Cosine(j) = clamp(v_target · v_j, 0.0, 1.0)
  ```
- Đây là trọng số chi phối lớn nhất (70%), đảm bảo phim gợi ý phải đúng thể loại, chủ đề và cảm xúc tương đương.

#### Thành phần 2: Điểm đánh giá Bayesian (`Bayesian_Rating`) — Trọng số 20%
- Áp dụng công thức tính điểm danh tiếng chuẩn của **IMDb (Weighted Rating)** nhằm tránh hiện tượng một bộ phim chỉ có 1-2 lượt bình chọn 10/10 lại xếp trên phim kinh điển có hàng chục nghìn lượt vote 8.5/10:
  ```
  WR = (v / (v + m)) * R + (m / (v + m)) * C
  ```
  Trong đó:
  - `v`: Số lượt bình chọn của phim ứng viên (`vote_count`).
  - `m`: Ngưỡng bình chọn tối thiểu để được xét (chọn phân vị 70% trong tập dữ liệu, thường khoảng 50-100 votes).
  - `R`: Điểm vote trung bình của phim ứng viên (`vote_average`, thang điểm 10).
  - `C`: Điểm vote trung bình của toàn bộ các bộ phim trong cơ sở dữ liệu (`mean(vote_average)`).
- Chuẩn hóa về đoạn `[0, 1]`:
  ```
  Bayesian_Rating(j) = clamp(WR / 10.0, 0.0, 1.0)
  ```

#### Thành phần 3: Độ phổ biến co giãn Logarit (`Popularity_Score`) — Trọng số 10%
- Điểm phổ biến thô (`popularity`) từ TMDB biến thiên rất lớn (từ 1 đến hàng ngàn). Nếu giữ nguyên sẽ làm sai lệch điểm số. Hệ thống áp dụng biến đổi Logarit cơ số tự nhiên:
  ```
  Popularity_Score(j) = ln(1 + Popularity_j) / ln(1 + Global_Max_Popularity)
  ```
- Chuẩn hóa về thang đo `[0, 1]`, đóng vai trò là yếu tố cộng thêm (10%) để ưu tiên các phim đang được công chúng quan tâm hơn khi hai phim có độ tương đồng tương đương nhau.

---

### 5. Phần trăm tương thích hiển thị trên Thẻ phim (UI Match Badge)
Để người dùng dễ nắm bắt mức độ phù hợp, hệ thống chuyển đổi điểm tương đồng ngữ nghĩa sang tỷ lệ phần trăm trực quan hiển thị trên góc thẻ phim:

```
Match_Percentage = round(Sim_Cosine * 100)%
```
*(Ví dụ: `89% tương đồng`, `94% tương đồng`)*

---

## III. KIẾN TRÚC TRIỂN KHAI & TỐI ƯU HIỆU NĂNG

### 1. Luồng dữ liệu qua 4 tầng hệ thống

```
[ Frontend: React / Vite ]
          │  1. GET /api/v1/recommendation/similar/{id}?topK=12
          ▼
[ Backend Gateway: Spring Boot ]
          │  2. Chuyển tiếp tới AI Engine qua RestTemplate
          ▼
[ AI Service Engine: FastAPI ]
          │  3. Tra cứu O(1): target_idx = id_to_idx[id]
          │  4. Lấy target_vector = movie_vectors[target_idx]
          ▼
[ FAISS Vector Index (IndexFlatIP) ]
          │  5. Truy vấn Top (K + 10) phim gần nhất qua Cosine Distance
          ▼
[ AI Service Engine: FastAPI ]
          │  6. Lọc bỏ chính id phim đang xem
          │  7. Tính Score_final = 0.70*Sim + 0.20*Bayesian + 0.10*Pop
          │  8. Sắp xếp giảm dần và lấy Top 12 ứng viên tốt nhất
          ▼
[ Backend Gateway: Spring Boot ]
          │  9. Nhận kết quả và chuyển về DTO cho Frontend
          ▼
[ Frontend: MovieDetailPage ]
             10. Render danh sách thẻ phim với điểm phần trăm tương đồng
```

---

### 2. Các điểm tối ưu kỹ thuật cốt lõi

1. **Tra cứu $O(1)$ thay vì lặp quét ma trận:**
   - Hệ thống khởi tạo sẵn cấu trúc từ điển `id_to_idx` ánh xạ ID phim sang chỉ số dòng trong ma trận NumPy ngay khi server khởi động.
   - Thời gian xác định vị trí vector của phim mục tiêu là $O(1)$.

2. **Cơ chế chịu lỗi tự phục hồi (Graceful Degradation Fallback):**
   - Trong `RecommendationController.java`, lời gọi AI Service được bọc trong khối `try-catch`.
   - Nếu `ai-service` chưa bật, đang cập nhật hoặc quá tải, Spring Boot tự động kích hoạt chế độ dự phòng: truy vấn MySQL tìm các bộ phim có cùng thể loại chính (`genres_text`) và sắp xếp theo độ hot (`popularity`).
   - Đảm bảo trang web **100% không bao giờ gặp lỗi trắng màn hình hay HTTP 500**.

3. **Giải quyết bài toán Cold-Start cho phim mới:**
   - Vì là thuật toán dựa trên nội dung (Content-Based), ngay khi một phim mới được nạp vào hệ thống qua endpoint `/api/v1/movies/sync`, vector nhúng được tạo tức thì và nạp vào FAISS.
   - Phim mới có thể được gợi ý ngay lập tức mà không cần chờ bất kỳ lượt click hay đánh giá nào từ người dùng.

---

## IV. BỐ CỤC BẢN TRÌNH CHIẾU / BẢO VỆ TRƯỚC HỘI ĐỒNG (SLIDE OUTLINE)

Khi chuẩn bị slide thuyết trình, bạn có thể chia làm 3 slide ngắn gọn:

### 🔹 Slide 1: Đặt vấn đề & Phương pháp tiếp cận
- **Vấn đề:** Các hệ thống xem phim thông thường chỉ lọc phim cùng thể loại đơn thuần bằng SQL (`WHERE genre = 'Action'`), dẫn đến gợi ý nghèo nàn, thiếu chiều sâu ngữ nghĩa.
- **Giải pháp của nhóm:** Triển khai **Vector Semantic Search** kết hợp mô hình Transformer đa ngôn ngữ (`MiniLM-L12`) và thư viện **Facebook AI Similarity Search (FAISS)**.

### 🔹 Slide 2: Mô hình biểu diễn & Công thức xếp hạng
- Trình bày sơ đồ chuỗi đặc trưng `Metadata Soup` (Tiêu đề + Thể loại + Đạo diễn + Diễn viên + Tóm tắt).
- Trình chiếu công thức:
  ```
  Score_final = 0.70 * Cosine_Similarity + 0.20 * Bayesian_Rating + 0.10 * Popularity
  ```
- Nhấn mạnh: Tỷ lệ 70% đảm bảo độ tương đồng nội dung; 20% Bayesian lọc bỏ phim dở; 10% Popularity ưu tiên phim thịnh hành.

### 🔹 Slide 3: Kết quả thực nghiệm & Kiến trúc chịu lỗi
- **Thời gian phản hồi:** Truy vấn vector chỉ mất $< 2\text{ms}$ trên kho dữ liệu 4.800+ phim.
- **Khả năng chịu lỗi:** Tích hợp cơ chế Fallback tự động về MySQL khi AI Engine offline.
- **Giao diện trực quan:** Hiển thị huy hiệu `XX% tương đồng` giúp tăng tính minh bạch và độ tin cậy của thuật toán với người xem.

---

## V. CÂU HỎI THƯỜNG GẶP CỦA HỘI ĐỒNG & CÁCH TRẢ LỜI XUẤT SẮC

### ❓ Câu hỏi 1: "Tại sao em lại chọn tỷ lệ phân bổ trọng số là 70% - 20% - 10%?"
> **Trả lời:** *"Dạ thưa quý Thầy/Cô, mục tiêu cao nhất của tính năng 'Phim tương tự' là độ liên quan (Relevance) với tác phẩm mà người dùng vừa chọn, vì vậy yếu tố ngữ nghĩa nội dung phải giữ vai trò chi phối tuyệt đối (70%). Tuy nhiên, nếu chỉ dựa vào 70% này, hệ thống sẽ dễ rơi vào bẫy gợi ý những phim nội dung giống nhưng bị đánh giá tệ hại. Do đó, 20% điểm Bayesian Rating (chuẩn IMDb) được đưa vào để đóng vai trò 'màng lọc chất lượng'. Còn 10% độ phổ biến giúp ưu tiên những phim được khán giả đón nhận nhiều hơn khi hai phim có độ tương đồng ngang nhau. Bộ trọng số này đã được em tinh chỉnh qua thực nghiệm để cho ra danh sách gợi ý hài hòa nhất."*

### ❓ Câu hỏi 2: "Tại sao dùng `IndexFlatIP` mà không dùng `IndexIVFFlat` hoặc `HNSW`?"
> **Trả lời:** *"Dạ thưa Thầy/Cô, chỉ mục `IndexFlatIP` là phương pháp tìm kiếm chính xác 100% (Exact Search). Với quy mô tập dữ liệu hiện tại khoảng gần 5.000 phim, `IndexFlatIP` chỉ tiêu tốn chưa đến 10MB RAM và thời gian tìm kiếm chỉ mất dưới 2 mili-giây. Các cấu trúc xấp xỉ như `IVFFlat` hay đồ thị `HNSW` thường chỉ bắt buộc sử dụng khi cơ sở dữ liệu đạt quy mô hàng triệu đến hàng tỷ vector để đánh đổi một phần độ chính xác lấy tốc độ."*

### ❓ Câu hỏi 3: "Việc chuẩn hóa L2 (L2 Normalization) có vai trò gì trong tính toán?"
> **Trả lời:** *"Dạ, công thức khoảng cách Cosine chuẩn đòi hỏi chia cho tích độ dài của 2 vector: $\frac{u \cdot v}{||u|| \cdot ||v||}$. Bằng cách chuẩn hóa trước tất cả các vector về độ dài đơn vị ($||v|| = 1$) ngay khi nạp vào chỉ mục, mẫu số luôn luôn bằng 1. Lúc này khoảng cách Cosine được rút gọn thành tích vô hướng thông thường ($u \cdot v$), giúp FAISS tận dụng được các tập lệnh song song SIMD và BLAS trên CPU để tính toán với tốc độ phần cứng tối đa."*
