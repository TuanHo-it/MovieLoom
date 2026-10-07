# TÍNH NĂNG: HỆ THỐNG GỢI Ý LAI (HYBRID RECOMMENDATION SYSTEM)

**Đồ án Tốt nghiệp: MovieLoom - Hệ thống gợi ý phim cá nhân hóa dựa trên hội thoại cho nền tảng khám phá phim**  
**Mã nguồn triển khai:** 
- AI Engine: [`ai-service/hybrid_service.py`](file:///e:/2627-HK1/DATN/ai-service/hybrid_service.py), [`ai-service/main.py`](file:///e:/2627-HK1/DATN/ai-service/main.py)
- Gateway Backend: [`RecommendationController.java`](file:///e:/2627-HK1/DATN/backend-service/src/main/java/com/moviestream/backend_service/controller/RecommendationController.java)
- Frontend Web: [`HybridRecommendationRow.jsx`](file:///e:/2627-HK1/DATN/frontend-web/src/components/HybridRecommendationRow.jsx)

---

## I. MỤC TIÊU & ĐỘNG LỰC CỦA TÍNH NĂNG

Hệ thống **MovieLoom** triển khai mô hình **Hệ thống Gợi ý Lai (Hybrid Recommendation System)** áp dụng **Cơ chế Trọng số Thích ứng Động (Dynamic Adaptive Weighted Mechanism)** kết hợp giữa **Lọc dựa trên Nội dung (Content-Based Filtering)** và **Lọc Cộng tác (Collaborative Filtering)**.

Trong các hệ thống đề xuất phim thực tế, không có thuật toán đơn lẻ nào là hoàn hảo. Mỗi phương pháp đều có ưu điểm và nhược điểm cố hữu:

```
┌──────────────────────────────────────────────┐ ┌──────────────────────────────────────────────┐
│        Content-Based Filtering (CB)          │ │       Collaborative Filtering (CF)           │
├──────────────────────────────────────────────┤ ├──────────────────────────────────────────────┤
│ ✅ Hiểu sâu thể loại, cốt truyện, đạo diễn    │ │ ✅ Khai thác trí tuệ cộng đồng               │
│ ✅ Giải quyết xuất sắc phim mới (Item Cold)  │ │ ✅ Gợi ý tác phẩm bất ngờ, ngoài gu cũ       │
│ ❌ Dễ quanh quẩn một gu (Over-specialization)│ │ ❌ Bất lực khi gặp người dùng mới (User Cold) │
│ ❌ Không đo lường được cảm nhận người xem    │ │ ❌ "Mù nội dung" (Genre Blindness)            │
└──────────────────────────────────────────────┘ └──────────────────────────────────────────────┘
                                       ▲                 ▲
                                       │                 │
                                       └───┬─────────────┘
                                           │ Kết hợp bổ trợ
                                           ▼
                    ┌──────────────────────────────────────────────┐
                    │      Adaptive Weighted Hybrid Engine         │
                    │   - Trọng số động theo số lượng rating      │
                    │   - Kiểm soát ngữ nghĩa tránh gợi ý lệch gu  │
                    │   - Tăng cường từ vé xem phim đã thanh toán  │
                    └──────────────────────────────────────────────┘
```

- **Khắc phục hiện tượng "Mù nội dung" ($FP = 91$) của Collaborative Filtering:**  
  Trong báo cáo thực nghiệm CF trước đây, hệ thống ghi nhận $91$ trường hợp *False Positive* (báo động nhầm) — ví dụ người dùng mê phim Hành động/Khoa học viễn tưởng lại bị gợi ý phim Hoạt hình chỉ vì cộng đồng chấm điểm cao. Content-Based trong mô hình Hybrid sẽ đóng vai trò "mỏ neo ngữ nghĩa", kéo điểm những phim lệch gu xuống để loại bỏ gợi ý rác.
- **Giải quyết triệt để vấn đề Khởi động lạnh (Cold-Start):**  
  Khi người dùng mới đăng ký chưa có bất kỳ đánh giá nào, Collaborative Filtering hoàn toàn bất lực. Hệ thống Hybrid tự động chuyển mạch ($100\%$ Content-Based) kết hợp độ phổ biến (Popularity), giúp giao diện luôn có phim hay để hiển thị mà không bao giờ bị lỗi trắng trang.
- **Tận dụng dữ liệu Giao dịch Đặt vé (Implicit Feedback):**  
  Lần đầu tiên khai phá lịch sử mua vé xem phim từ cổng thanh toán VNPay làm tín hiệu sở thích có trọng số cao nhất để tăng cường chất lượng đề xuất.

---

## II. DỮ LIỆU ĐẦU VÀO & MÔ HÌNH HÓA ĐẶC TRƯNG

Dữ liệu đầu vào của hệ thống Hybrid được trích xuất từ 3 nguồn độc lập:

### 1. Lịch sử Đánh giá Tường minh (Explicit Ratings)
Lưu trữ trong bảng `movie_ratings` của MySQL:
- $R_{u, i} \in [1.0, 10.0]$: Điểm người dùng $u$ chấm cho phim $i$.
- Điểm đánh giá cao ($R_{u, i} \ge 6.0$) đại diện cho sở thích tích cực của người dùng.

### 2. Lịch sử Giao dịch Đặt vé (Implicit Booking Transactions)
Lưu trữ trong bảng `bookings` và `booking_seats` của MySQL:
- Các đơn hàng có trạng thái `status = 'CONFIRMED'` (đã thanh toán thành công qua VNPay).
- Hành vi bỏ tiền mua vé đại diện cho **Mức độ cam kết sở thích cao nhất (Highest Preference Commitment)** của khán giả đối với đạo diễn và thể loại phim đó.

### 3. Không gian Vector Ngữ nghĩa Đa ngôn ngữ (Content Vectors)
- Trích xuất từ mô hình Transformer tiền huấn luyện `paraphrase-multilingual-MiniLM-L12-v2`.
- Mỗi bộ phim được biểu diễn bằng vector số thực 384 chiều $\vec{v}_i \in \mathbb{R}^{384}$, đã được chuẩn hóa Euclid ($L_2$-normalized: $\|\vec{v}_i\|_2 = 1.0$), lập chỉ mục tìm kiếm nhanh qua thư viện **FAISS FlatIP Index**.

---

## III. KIẾN TRÚC TOÀN HỆ THỐNG (SYSTEM ARCHITECTURE)

Hệ thống được tổ chức theo kiến trúc phân tầng Microservices hiện đại:

```
┌────────────────────────────────────────────────────────────────────────┐
│                   React Frontend (Vite :5173)                          │
│   ├── HomePage.jsx: Render {isLoggedIn && <HybridRecommendationRow />} │
│   ├── HybridRecommendationRow.jsx: Quản lý nạp API & Render MovieRow   │
│   └── MovieRowCard.jsx: Quản lý hover phóng to thẻ phim độc lập        │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ HTTP GET /api/v1/recommendation/hybrid (Bearer JWT)
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   Spring Boot Gateway (:8080)                          │
│   ├── RecommendationController.java: Proxy trung gian bảo mật          │
│   ├── Xác thực JWT & Tự động bóc tách userId từ Authentication         │
│   └── Circuit Breaker Fallback: Tự động truy vấn MySQL nếu AI bận      │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ HTTP GET /api/v1/recommend/hybrid/{userId}
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   FastAPI AI Service (:8000)                           │
│   ├── main.py: Quản lý FAISS FlatIP (384-d), Metadata kho phim        │
│   ├── hybrid_service.py:                                               │
│   │   ├── Bóc tách Rating & Booking từ MySQL (movieloom_db)            │
│   │   ├── Tính trọng số thích ứng động: αu = f(|Ru|)                   │
│   │   ├── Chuẩn hóa Min-Max CF: S_CF_norm = (score - 1) / 9            │
│   │   ├── Tổng hợp Vector hồ sơ sở thích người dùng: p_u               │
│   │   ├── Phối hợp trọng số: S_Hybrid = α*S_CB + (1-α)*S_CF            │
│   │   └── Nhân hệ số thưởng đặt vé: S_Final = S_Hybrid * 1.20          │
│   └── collaborative_service.py: Tính toán ma trận Adjusted Cosine      │
└────────────────────────────────────────────────────────────────────────┘
```

---

## IV. CÔNG THỨC TOÁN HỌC & NGUYÊN LÝ THUẬT TOÁN CHI TIẾT

Quy trình tính toán điểm số được chuẩn hóa thành 5 bước toán học chặt chẽ:

```
[Dữ liệu Ratings & Bookings từ MySQL]
                 │
                 ▼
 1. Chuẩn hóa Min-Max điểm Collaborative Filtering về [0.0, 1.0]
                 │
                 ▼
 2. Xây dựng Vector Hồ sơ Sở thích p_u & Tính điểm Content-Based S_CB
                 │
                 ▼
 3. Xác định Trọng số Thích ứng Động α_u theo độ giàu dữ liệu người dùng
                 │
                 ▼
 4. Phối hợp Trọng số Tuyến tính: S_Hybrid = α*S_CB + (1-α)*S_CF_norm
                 │
                 ▼
 5. Tăng cường Tín hiệu Đặt vé (Booking Boosting +20%): S_Final
                 │
                 ▼
       [Sắp xếp & Cắt lấy Top-K]
```

---

### 1. Bước 1: Chuẩn hóa Thang đo Điểm số (Score Normalization via Min-Max)

- Điểm tương đồng nội dung $S_{\text{CB}} \in [0.0, 1.0]$.
- Điểm đánh giá dự đoán của cộng đồng $\hat{r}_{u, i} \in [1.0, 10.0]$.

Để triệt tiêu hiện tượng lệch thang đo (Scale Discrepancy), ngăn không cho điểm $\hat{r}_{u, i}$ áp đảo điểm nội dung, hệ thống chuẩn hóa $\hat{r}_{u, i}$ về đoạn $[0.0, 1.0]$ bằng phép biến đổi Min-Max:

$$S_{\text{CF\_norm}}(u, i) = \frac{\hat{r}_{u, i} - r_{\min}}{r_{\max} - r_{\min}} = \frac{\hat{r}_{u, i} - 1.0}{10.0 - 1.0} = \frac{\hat{r}_{u, i} - 1.0}{9.0}$$

*Ý nghĩa ánh xạ:*
- $\hat{r}_{u, i} = 10.0$ (Kiệt tác) $\implies S_{\text{CF\_norm}} = \frac{10.0 - 1}{9} = \mathbf{1.000}$
- $\hat{r}_{u, i} = 8.5$ (Phim xuất sắc) $\implies S_{\text{CF\_norm}} = \frac{8.5 - 1}{9} = \mathbf{0.833}$
- $\hat{r}_{u, i} = 7.0$ (Phim khá) $\implies S_{\text{CF\_norm}} = \frac{7.0 - 1}{9} = \mathbf{0.667}$
- $\hat{r}_{u, i} = 5.5$ (Phim trung bình) $\implies S_{\text{CF\_norm}} = \frac{5.5 - 1}{9} = \mathbf{0.500}$

---

### 2. Bước 2: Xây dựng Vector Hồ sơ Người dùng ($\vec{p}_u$) & Tính điểm Content-Based ($S_{\text{CB}}$)

Hệ thống xây dựng một **Vector Hồ sơ Sở thích (User Preference Vector) $\vec{p}_u \in \mathbb{R}^{384}$** bằng cách tổng hợp có trọng số vector của các phim người dùng từng đánh giá cao và các phim đã mua vé:

$$\vec{p}_u = \sum_{m \in M_{\text{liked}}} w_m \cdot \vec{v}_m + \sum_{b \in B_{\text{confirmed}}} 1.25 \cdot \vec{v}_b$$

*Trong đó:*
- $M_{\text{liked}}$: Tập hợp phim người dùng đánh giá $s_m \ge 6.0$ sao. Trọng số:
  $$w_m = \frac{s_m - 5.0}{5.0} \in [0.2, 1.0]$$
- $B_{\text{confirmed}}$: Tập hợp phim người dùng đã thanh toán vé thành công. Được gán trọng số cam kết cao nhất: $w_b = 1.25$.
- $\vec{v}_m, \vec{v}_b$: Vector 384 chiều của phim trích xuất từ mô hình Transformer.

Sau khi chuẩn hóa Euclid: $\vec{p}_u = \frac{\vec{p}_u}{\|\vec{p}_u\|_2}$, điểm Content-Based của phim ứng viên $i$ được tính bằng tích vô hướng Cosine kết hợp điểm Bayesian và độ hot:

$$S_{\text{CB}}(u, i) = 0.70 \cdot \max(0.0, \vec{p}_u \cdot \vec{v}_i) + 0.20 \cdot \text{BayesianRating}_i + 0.10 \cdot \frac{\ln(1 + \text{Popularity}_i)}{\ln(1 + \text{MaxPop})}$$

---

### 3. Bước 3: Xác định Trọng số Thích ứng Động ($\alpha_u$)

Trọng số $\alpha_u$ không cố định mà tự động điều chỉnh theo mức độ thưa thớt hồ sơ (kích thước tập đánh giá $|R_u|$) của từng người dùng:

$$\alpha_u = \begin{cases} 
1.00 & \text{khi } |R_u| = 0 \quad \text{(Cold-Start: Chưa có rating, dùng 100\% Content-Based)} \\
0.70 & \text{khi } 1 \le |R_u| \le 4 \quad \text{(User mới: 70\% Content-Based + 30\% Collaborative)} \\
0.50 & \text{khi } 5 \le |R_u| \le 14 \quad \text{(User tích cực: Cân bằng 50\% CB + 50\% CF)} \\
0.35 & \text{khi } |R_u| \ge 15 \quad \text{(User thâm niên: 35\% CB + 65\% CF - ưu tiên cộng đồng)}
\end{cases}$$

- Khi $|R_u| = 0$: Mô hình tự động chuyển mạch (Switching), triệt tiêu lỗi thiếu dữ liệu của CF.
- Khi $|R_u| \ge 15$: Dữ liệu cộng đồng đã đủ tin cậy, tăng trọng số CF lên $65\%$ để kích hoạt khả năng gợi ý các tác phẩm bất ngờ, mới mẻ.

---

### 4. Bước 4: Công thức Lai Trọng số Cốt lõi (Linear Weighted Score)

$$S_{\text{Hybrid}}(u, i) = \alpha_u \cdot S_{\text{CB}}(u, i) + (1 - \alpha_u) \cdot S_{\text{CF\_norm}}(u, i)$$

*Trong đó:*
- $S_{\text{CB}}(u, i) \in [0.0, 1.0]$: Điểm phù hợp nội dung.
- $S_{\text{CF\_norm}}(u, i) \in [0.0, 1.0]$: Điểm dự đoán sở thích cộng đồng đã chuẩn hóa.
- $S_{\text{Hybrid}}(u, i) \in [0.0, 1.0]$: Điểm lai tổng hợp.

---

### 5. Bước 5: Tăng cường Phản hồi Ngầm định Đặt vé (Implicit Booking Boosting)

Nếu phim ứng viên $i$ có cùng đạo diễn hoặc thể loại với bất kỳ bộ phim nào người dùng đã **đặt vé xem phim thành công qua VNPay**, điểm số được cộng thưởng thêm $20\%$ ($\beta = 0.20$):

$$S_{\text{Final}}(u, i) = S_{\text{Hybrid}}(u, i) \times (1 + \beta \cdot \text{BookingAffinity}(u, i))$$

$$\text{với } \text{BookingAffinity}(u, i) = \begin{cases} 
1 & \text{nếu đạo diễn phim } i \in D_u \text{ hoặc thể loại phim } i \cap G_u \neq \emptyset \\
0 & \text{ngược lại}
\end{cases}$$

- $D_u$: Tập hợp các đạo diễn của các bộ phim người dùng $u$ đã đặt vé.
- $G_u$: Tập hợp các thể loại của các bộ phim người dùng $u$ đã đặt vé.

Cuối cùng, hệ thống tính tỷ lệ phần trăm hiển thị trực quan trên giao diện:
$$\text{Match\_Percentage} = \text{round}(\min(S_{\text{Final}}, 1.0) \times 100)\%$$

---

## V. VÍ DỤ TÍNH TOÁN BẰNG SỐ CỤ THỂ (STEP-BY-STEP NUMERICAL WALKTHROUGH)

Giả sử người dùng **Hồ Sỹ Tuấn** có lịch sử tài khoản như sau:
- Đã đánh giá $26$ bộ phim ($|R_{\text{Tuấn}}| = 26 \ge 15 \implies \alpha_u = 0.35$, trọng số CF chiếm $65\%$).
- Toàn bộ các phim Tuấn vote cao đều thuộc thể loại **Hành động / Khoa học viễn tưởng**.
- Đã từng đặt vé xem phim của vũ trụ Marvel qua VNPay ($G_u = \{\text{Action, Adventure, Sci-Fi}\}$).

Hệ thống tiến hành chấm điểm cho 2 bộ phim ứng viên:

---

### 🎬 Trường hợp 1: Phim *Guardians of the Galaxy* (Hành động / Khoa học viễn tưởng)
1. **Tính điểm nội dung ($S_{\text{CB}}$):**  
   Phim có cốt truyện viễn tưởng, không gian vũ trụ khớp với vector $\vec{p}_u \implies S_{\text{CB}} = \mathbf{0.802}$.
2. **Tính điểm cộng đồng chuẩn hóa ($S_{\text{CF\_norm}}$):**  
   Mô hình CF dự đoán Tuấn sẽ chấm $\hat{r} = 6.50$ sao:
   $$S_{\text{CF\_norm}} = \frac{6.50 - 1.0}{9.0} = \mathbf{0.611}$$
3. **Phối hợp trọng số ($S_{\text{Hybrid}}$):**
   $$S_{\text{Hybrid}} = (0.35 \times 0.802) + (0.65 \times 0.611) = 0.2807 + 0.3972 = \mathbf{0.6779}$$
4. **Tăng cường đặt vé (Booking Boosting):**  
   Phim thuộc thể loại Hành động/Sci-Fi trùng với thể loại vé đã mua $\implies \text{BookingAffinity} = 1$:
   $$S_{\text{Final}} = 0.6779 \times (1 + 0.20) = \mathbf{0.814} \implies \mathbf{81\% \text{ Tương đồng}} \quad \text{\textbf{(Xếp Hạng 1)}}$$

---

### 🎬 Trường hợp 2: Phim *Zootopia* (Hoạt hình)
*(Bộ phim gây ra lỗi $FP = 91$ nếu dùng Collaborative Filtering đơn lẻ)*
1. **Tính điểm nội dung ($S_{\text{CB}}$):**  
   Tuấn không bao giờ xem hoạt hình $\implies$ Độ tương đồng vector rất thấp: $S_{\text{CB}} = \mathbf{0.200}$.
2. **Tính điểm cộng đồng chuẩn hóa ($S_{\text{CF\_norm}}$):**  
   Cộng đồng khán giả chấm phim này cực cao: $\hat{r} = 9.20$ sao:
   $$S_{\text{CF\_norm}} = \frac{9.20 - 1.0}{9.0} = \mathbf{0.911}$$
3. **Phối hợp trọng số ($S_{\text{Hybrid}}$):**
   $$S_{\text{Hybrid}} = (0.35 \times 0.200) + (0.65 \times 0.911) = 0.0700 + 0.5922 = \mathbf{0.6622}$$
4. **Tăng cường đặt vé:**  
   Không trùng thể loại vé đã mua $\implies S_{\text{Final}} = \mathbf{0.6622} \implies \mathbf{66\% \text{ Tương đồng}}$.

$\implies$ **Kết luận:** Điểm $66\%$ thấp hơn hẳn ngưỡng Top 5 ứng viên ($> 80\%$), do đó bộ phim hoạt hình *Zootopia* bị loại bỏ hoàn toàn khỏi danh sách đề xuất. **Hệ thống đã triệt tiêu thành công hiện tượng gợi ý lệch thể loại mà người dùng không mong muốn.**

---

## VI. BẢNG ĐỐI SOÁT CÔNG THỨC TOÁN HỌC & MÃ NGUỒN PYTHON

Toàn bộ các bước toán học trên được hiện thực hóa trực tiếp trong tập tin [`ai-service/hybrid_service.py`](file:///e:/2627-HK1/DATN/ai-service/hybrid_service.py):

| Bước toán học | Công thức toán học | Đoạn mã nguồn Python trong `hybrid_service.py` |
|---|---|---|
| **Chuẩn hóa Min-Max** | $S_{\text{CF\_norm}} = \frac{\hat{r} - 1}{9}$ | `cf_norm = max(0.0, min(1.0, (cf_pred - 1.0) / 9.0))` |
| **Trọng số động $\alpha_u$** | $\alpha_u = f(\|R_u\|)$ | `compute_dynamic_alpha(ratings_count, custom_alpha)` |
| **User Profile Vector** | $\vec{p}_u = \sum w_m \vec{v}_m + \sum 1.25 \vec{v}_b$ | `profile_vector += weight * _movie_vectors[idx]` |
| **Cosine Similarity** | $sim = \vec{p}_u \cdot \vec{v}_i$ | `cosine_sims = np.dot(_movie_vectors, profile_vector)` |
| **Điểm Content-Based** | $0.7 sim + 0.2 bayes + 0.1 pop$ | `s_cb = 0.70 * sim + 0.20 * bayesian + 0.10 * pop` |
| **Lai trọng số** | $S = \alpha S_{\text{CB}} + (1 - \alpha) S_{\text{CF}}$ | `s_hybrid = (alpha_cb * s_cb) + (alpha_cf * cf_norm)` |
| **Booking Boosting** | $S_{\text{Final}} = S_{\text{Hybrid}} \times 1.20$ | `if booking_boosted: s_final = s_hybrid * 1.20` |
| **Match Percentage** | $\text{round}(S_{\text{Final}} \times 100)\%$ | `match_pct = int(round(min(s_final, 1.0) * 100))` |

---

## VII. THIẾT KẾ GIAO DIỆN & TỐI ƯU TRẢI NGHIỆM NGƯỜI DÙNG

### 1. Đồng bộ Hoàn toàn với Hệ thống Component Có Sẵn
Giao diện của hàng phim Hybrid được kế thừa trực tiếp từ các component cốt lõi của dự án:
- **[`MovieRow.jsx`](file:///e:/2627-HK1/DATN/frontend-web/src/components/MovieRow.jsx):** Tái sử dụng layout lưới 6 cột cố định Desktop, nút bấm phân trang trái/phải (`ITEMS_PER_PAGE = 6`) và đếm số lượng phim.
- **[`MovieRowCard.jsx`](file:///e:/2627-HK1/DATN/frontend-web/src/components/MovieRowCard.jsx):** Hiển thị đầy đủ poster, điểm vote rating, thể loại, nút Watchlist và Watched.
- **Hỗ trợ Ánh xạ Song song (Dual-Naming):** Cung cấp đồng thời cả thuộc tính camelCase (`posterPath`, `voteAverage`, `releaseDate`) và snake_case (`poster_path`, `vote_average`), tương thích $100\%$ khi mở xem nhanh trên [`MovieModal.jsx`](file:///e:/2627-HK1/DATN/frontend-web/src/components/MovieModal.jsx) hay dạng danh sách [`MovieCard.jsx`](file:///e:/2627-HK1/DATN/frontend-web/src/components/MovieCard.jsx).

### 2. Xử lý Triệt để Lỗi Hover Toàn Hàng Phim (Row-wide Hover Bug)
- **Vấn đề phát hiện:** Ban đầu, khi rê chuột vào một thẻ phim bất kỳ, toàn bộ tất cả thẻ phim trong hàng Hybrid đồng loạt bị phóng to poster và hiện nút Play cùng lúc.
- **Nguyên nhân kỹ thuật:** Thẻ div bao bọc hàng phim mang class `<div className="relative group">`. Do `MovieRowCard` sử dụng selector `group-hover:...`, sự kiện hover lên bất kỳ phần tử nào bên trong thẻ cha `group` sẽ kích hoạt hiệu ứng hover cho tất cả các thẻ con.
- **Giải pháp:** Gỡ bỏ hoàn toàn class `group` ở thẻ bao bọc ngoài, trả về trực tiếp component `<MovieRow />` giống cấu trúc của `CollaborativeRecommendationRow`. Mỗi thẻ phim giờ đây tự quản lý hiệu ứng hover độc lập của riêng mình.

---

## VIII. KỊCH BẢN THUYẾT TRÌNH & DEMO TÍNH NĂNG (PRESENTATION WALKTHROUGH)

Khi thuyết trình đồ án trước Hội đồng / Giảng viên hướng dẫn, nhóm có thể dẫn dắt bài thuyết trình theo kịch bản 5 slide sau:

```
┌────────────────────────────────────────────────────────────────────────┐
│ SLIDE 1: ĐẶT VẤN ĐỀ & BÀI TOÁN                                         │
│ • Nhắc lại hạn chế: CF bị "mù nội dung" (FP=91) & Cold-Start.          │
│ • CB bị quanh quẩn gu cũ (Over-specialization).                        │
│ • Giải pháp: Xây dựng Hệ thống Gợi ý Lai (Hybrid RecSys).              │
├────────────────────────────────────────────────────────────────────────┤
│ SLIDE 2: CƠ CHẾ LAI THEO TRỌNG SỐ THÍCH ỨNG (DYNAMIC WEIGHTED)         │
│ • Thách thức lệch thang đo: Chuẩn hóa Min-Max (s - 1)/9.               │
│ • Công thức: S_Hybrid = α*S_CB + (1-α)*S_CF_norm.                      │
│ • Trọng số động: User mới (α=1.0) ──► User thâm niên (α=0.35).         │
├────────────────────────────────────────────────────────────────────────┤
│ SLIDE 3: KHAI PHÁ DỮ LIỆU ĐẶT VÉ (BOOKING BOOSTING)                    │
│ • Giá trị của dữ liệu vé qua VNPay: Cam kết sở thích cao nhất.         │
│ • Hệ số thưởng ưu tiên +20% (Booking Affinity Boosting).               │
├────────────────────────────────────────────────────────────────────────┤
│ SLIDE 4: VÍ DỤ MINH HỌA BẰNG SỐ (GUARDIANS VS ZOOTOPIA)                │
│ • Chứng minh số học: Phim viễn tưởng đạt 81%, Hoạt hình bị loại (66%).  │
│ • Giải thích tính minh bạch và độ tin cậy của thuật toán.              │
├────────────────────────────────────────────────────────────────────────┤
│ SLIDE 5: LIVE DEMO TRÊN GIAO DIỆN MOVIELOOM                            │
│ • Đăng nhập tài khoản User 3 trên Web.                                 │
│ • Trình chiếu hàng phim "Gợi ý kết hợp dành cho bạn" trên Home.        │
│ • Demo rê chuột xem hiệu ứng hover độc lập từng thẻ phim.              │
└────────────────────────────────────────────────────────────────────────┘
```

---

## IX. KẾT LUẬN & ĐÓNG GÓP CỦA HỆ THỐNG LAI

Việc triển khai thành công **Hệ thống Gợi ý Lai** mang lại 3 giá trị đóng góp to lớn cho Đồ án Tốt nghiệp **MovieLoom**:

1. **Về mặt Học thuật (Academic Contribution):**
   - Giải quyết triệt để bài toán Khởi động lạnh (Cold-Start) và hiện tượng "Mù nội dung" của Collaborative Filtering.
   - Ứng dụng thành công mô hình chuẩn hóa Min-Max và hàm trọng số động thích ứng theo độ giàu dữ liệu người dùng.
2. **Về mặt Ứng dụng Thực tiễn (Practical Engineering):**
   - Tận dụng vòng lặp dữ liệu khép kín: Người dùng xem gợi ý $\to$ Đặt vé qua VNPay $\to$ Dữ liệu vé quay lại làm giàu tín hiệu gợi ý AI.
   - Kiến trúc Microservices phân tầng đảm bảo khả năng mở rộng, độ trễ thấp và khả năng chịu lỗi cao (Fault-Tolerant Fallback).
3. **Về mặt Trải nghiệm Người dùng (User Experience):**
   - Giao diện trực quan, đồng bộ 100% với hệ thống, hiển thị minh bạch lý do gợi ý và tỷ lệ phần trăm tương đồng trên từng tác phẩm điện ảnh.
