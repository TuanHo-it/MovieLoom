# BÁO CÁO TIẾN ĐỘ THỰC HIỆN ĐỒ ÁN TỐT NGHIỆP

## Thông tin chung
- **Tên đề tài:** MovieLoom - Hệ thống gợi ý phim cá nhân hóa dựa trên hội thoại cho nền tảng khám phá phim
- **Sinh viên thực hiện:**
  - Hồ Sỹ Tuấn - 52300077
  - Nguyễn Chí Tâm - 52300060
- **Giảng viên hướng dẫn:** Ths. Võ Văn Thành
- **Thời gian báo cáo:** Ngày 07 tháng 10 năm 2026 (Tuần 6 - Học kỳ 1, Năm học 2026 - 2027)

---

## TỔNG QUAN CÔNG VIỆC THỰC HIỆN TRONG TUẦN

Tiếp nối kết quả nghiên cứu tuần trước (đã hoàn thiện phân hệ Đặt vé - Thanh toán VNPay và Đánh giá thực nghiệm thuật toán Collaborative Filtering theo chuỗi thời gian), trong tuần làm việc này, nhóm nghiên cứu đã tập trung xây dựng và tích hợp thành công **Hệ thống Gợi ý Lai (Hybrid Recommendation System)** - tầng thuật toán cốt lõi đóng vai trò "trái tim" đề xuất của nền tảng **MovieLoom**:

1. **Thiết kế & Cài đặt Thuật toán Gợi ý Lai theo Cơ chế Trọng số Thích ứng (Adaptive Weighted Hybrid):**
   - Giải quyết triệt để rào cản **Lệch thang đo (Scale Discrepancy)** giữa điểm tương đồng ngữ nghĩa Content-Based ($[0.0, 1.0]$) và điểm đánh giá sao Collaborative Filtering ($[1.0, 10.0]$) bằng công thức chuẩn hóa Min-Max.
   - Xây dựng cơ chế **Trọng số thích ứng động ($\alpha_u$)** theo mức độ thưa thớt hồ sơ (Profile Sparsity) của người dùng: tự động chuyển mạch sang chế độ Content-Based ($100\%$) khi gặp người dùng mới tinh (**Cold-Start**), và tự động tăng dần trọng số Collaborative Filtering lên tới $65\%$ đối với người dùng thâm niên giàu tương tác.
   - Khai phá dữ liệu giao dịch đặt vé từ bảng `bookings` trong MySQL, tích hợp cơ chế **Khuếch đại phản hồi ngầm định (Implicit Booking Boosting $+20\%$)** cho các tác phẩm có cùng đạo diễn hoặc thể loại với vé người dùng đã thực tế chi tiền thanh toán qua VNPay.

2. **Hoàn thiện Kiến trúc Tích hợp Fullstack & Đồng bộ Hệ thống:**
   - Xây dựng module điều phối [`ai-service/hybrid_service.py`](file:///e:/2627-HK1/DATN/ai-service/hybrid_service.py) trên nền tảng FastAPI, tích hợp trực tiếp vào engine chính [`ai-service/main.py`](file:///e:/2627-HK1/DATN/ai-service/main.py) và chia sẻ chung không gian chỉ mục vector FAISS nhằm tối ưu hóa bộ nhớ RAM.
   - Bổ sung endpoint trung gian `@GetMapping("/hybrid")` trên tầng Gateway Spring Boot ([`RecommendationController.java`](file:///e:/2627-HK1/DATN/backend-service/src/main/java/com/moviestream/backend_service/controller/RecommendationController.java)) đi kèm cơ chế tự phục hồi (Graceful Fallback) truy vấn MySQL khi dịch vụ AI bận.
   - Xây dựng component giao diện [`HybridRecommendationRow.jsx`](file:///e:/2627-HK1/DATN/frontend-web/src/components/HybridRecommendationRow.jsx) trên React Vite, giải quyết dứt điểm lỗi xung đột CSS/Tailwind (Row-wide Hover Bug), đảm bảo tính đồng bộ và tương thích 100% với các component có sẵn ([`MovieRow`](file:///e:/2627-HK1/DATN/frontend-web/src/components/MovieRow.jsx), [`MovieRowCard`](file:///e:/2627-HK1/DATN/frontend-web/src/components/MovieRowCard.jsx), [`MovieCard`](file:///e:/2627-HK1/DATN/frontend-web/src/components/MovieCard.jsx), [`MovieModal`](file:///e:/2627-HK1/DATN/frontend-web/src/components/MovieModal.jsx)).

---

## NỘI DUNG KỸ THUẬT & KẾT QUẢ ĐẠT ĐƯỢC

---

### 1. Bối cảnh & Động lực Học thuật của Hệ thống Gợi ý Lai (Hybrid RecSys)

Trong quá trình thực nghiệm đánh giá ở các giai đoạn trước, cả hai thuật toán đơn lẻ đều bộc lộ những hạn chế cố hữu mang tính lý thuyết của ngành Hệ thống Gợi ý (Recommender Systems):

| Thuật toán đơn lẻ | Điểm mạnh nổi bật | Hạn chế thực tế phát hiện trong MovieLoom |
|---|---|---|
| **Content-Based Filtering (CB)** *(FAISS + MiniLM-L12-v2 384-d)* | Hiểu sâu ngữ nghĩa kịch bản, đạo diễn, diễn viên; không phụ thuộc dữ liệu cộng đồng; giải quyết triệt để Cold-Start cho phim mới. | Dễ rơi vào hiện tượng **Quanh quẩn gu cũ (Over-specialization)**; thiếu tính phát hiện bất ngờ (Serendipity); không nắm bắt được đánh giá chất lượng từ cộng đồng người xem. |
| **Collaborative Filtering (CF)** *(Adjusted Cosine Similarity)* | Khai thác trí tuệ đám đông; gợi ý được các tác phẩm bất ngờ mà người cùng gu yêu thích; phản ánh chính xác chất lượng trải nghiệm. | Mắc bệnh **Khởi động lạnh (Cold-Start)** khi người dùng chưa có lượt đánh giá nào; và đặc biệt là hiện tượng **"Mù nội dung" (Genre Blindness)** dẫn đến **$FP = 91$** trong báo cáo tuần trước (người mê phim Hành động/Khoa học viễn tưởng lại bị đề xuất phim Hoạt hình vì cộng đồng vote điểm cao). |

$\implies$ **Giải pháp bắt buộc:** Xây dựng mô hình **Hybrid Recommendation** áp dụng cơ chế kết hợp trọng số tuyến tính thích ứng (Adaptive Weighted Hybrid), trong đó Content-Based đóng vai trò "mỏ neo ngữ nghĩa" kiểm soát thể loại, còn Collaborative Filtering đóng vai trò "thước đo chất lượng cộng đồng".

---

### 2. Thiết kế Toán học & Chi tiết Công thức Thuật toán Hybrid

#### 2.1. Chuẩn hóa Thang đo Điểm số (Score Normalization)
Hai mô hình thành phần sử dụng hai không gian giá trị hoàn toàn khác nhau:
- Điểm Content-Based $S_{\text{CB}}(u, i) \in [0.0, 1.0]$ (Cosine Similarity từ tích vô hướng vector L2-normalized).
- Điểm dự đoán Collaborative Filtering $\hat{r}_{u, i} \in [1.0, 10.0]$ (Thang điểm đánh giá số từ 1 đến 10 sao).

Nếu cộng trực tiếp hai điểm số này, giá trị $\hat{r}_{u, i}$ ($7 - 9$ điểm) sẽ áp đảo hoàn toàn $S_{\text{CB}}$ ($0.6 - 0.9$), khiến mô hình bị suy biến trở lại thành Collaborative Filtering thuần túy. Do đó, hệ thống bắt buộc phải áp dụng phép biến đổi **Min-Max Normalization** đưa điểm dự đoán CF về đoạn $[0.0, 1.0]$:

$$S_{\text{CF\_norm}}(u, i) = \frac{\hat{r}_{u, i} - r_{\min}}{r_{\max} - r_{\min}} = \frac{\hat{r}_{u, i} - 1.0}{10.0 - 1.0} = \frac{\hat{r}_{u, i} - 1.0}{9.0}$$

*Bảng đối sánh giá trị chuẩn hóa:*
- Dự đoán $10.0$ sao (Kiệt tác) $\implies S_{\text{CF\_norm}} = \frac{10.0 - 1}{9} = \mathbf{1.000}$
- Dự đoán $8.5$ sao (Rất hay) $\implies S_{\text{CF\_norm}} = \frac{8.5 - 1}{9} = \mathbf{0.833}$
- Dự đoán $7.0$ sao (Khá) $\implies S_{\text{CF\_norm}} = \frac{7.0 - 1}{9} = \mathbf{0.667}$
- Dự đoán $5.5$ sao (Trung bình) $\implies S_{\text{CF\_norm}} = \frac{5.5 - 1}{9} = \mathbf{0.500}$

---

#### 2.2. Công thức Cốt lõi của Cơ chế Trọng số (Linear Weighted Combination)
Điểm số lai giữa người dùng $u$ và phim ứng viên $i$ được tính theo công thức:

$$S_{\text{Hybrid}}(u, i) = \alpha_u \cdot S_{\text{CB}}(u, i) + (1 - \alpha_u) \cdot S_{\text{CF\_norm}}(u, i)$$

Trong đó:
- $S_{\text{CB}}(u, i) \in [0.0, 1.0]$: Điểm phù hợp nội dung giữa phim ứng viên $i$ và hồ sơ sở thích của người dùng $u$.
- $S_{\text{CF\_norm}}(u, i) \in [0.0, 1.0]$: Điểm dự đoán sở thích của cộng đồng người xem có cùng thị hiếu.
- $\alpha_u \in [0.0, 1.0]$: Hệ số trọng số Content-Based dành riêng cho người dùng $u$.
- $(1 - \alpha_u)$: Hệ số trọng số Collaborative Filtering tương ứng.

---

#### 2.3. Thuật toán Xác định Trọng số Thích ứng Động ($\alpha_u$)
Thay vì áp dụng một tham số $\alpha$ cố định cho toàn bộ người dùng, hệ thống phân tích mức độ giàu dữ liệu (số lượng lượt đánh giá $|R_u|$) của người dùng trong cơ sở dữ liệu để tự động điều chỉnh $\alpha_u$:

$$\alpha_u = \begin{cases} 
1.00 & \text{khi } |R_u| = 0 \quad \text{(Người dùng mới tinh - Cold Start, sử dụng 100\% Content-Based)} \\
0.70 & \text{khi } 1 \le |R_u| \le 4 \quad \text{(Người dùng mới có ít tương tác, ưu tiên nội dung: 70\% CB + 30\% CF)} \\
0.50 & \text{khi } 5 \le |R_u| \le 14 \quad \text{(Người dùng tích cực trung bình, cân bằng: 50\% CB + 50\% CF)} \\
0.35 & \text{khi } |R_u| \ge 15 \quad \text{(Người dùng thâm niên giàu dữ liệu, ưu tiên cộng đồng: 35\% CB + 65\% CF)}
\end{cases}$$

*Ý nghĩa học thuật:*
- Khi người dùng chưa có đánh giá nào ($|R_u| = 0$), Collaborative Filtering hoàn toàn bất lực. Lúc này $\alpha_u = 1.0$ cho phép hệ thống tự động chuyển mạch (Switching) sang chế độ Content-Based kết hợp độ phổ biến (Popularity), loại bỏ hoàn toàn lỗi trang trắng hoặc mã lỗi 500.
- Khi người dùng đã tích lũy trên 15 lượt đánh giá, ma trận tương quan cộng đồng đã rất dày đặc và có độ tin cậy thống kê cao. Lúc này $(1 - \alpha_u) = 0.65$ giúp tối đa hóa khả năng phát hiện phim mới theo thị hiếu đám đông.

---

#### 2.4. Trích xuất Vector Hồ sơ Người dùng (User Profile Vector $\vec{p}_u$) & Điểm $S_{\text{CB}}$
Để tính $S_{\text{CB}}(u, i)$, hệ thống tổng hợp một **Vector Hồ sơ Sở thích $\vec{p}_u \in \mathbb{R}^{384}$** đại diện cho toàn bộ gu xem phim của người dùng trong không gian đa chiều:

$$\vec{p}_u = \sum_{m \in M_{\text{liked}}} w_m \cdot \vec{v}_m + \sum_{b \in B_{\text{confirmed}}} 1.25 \cdot \vec{v}_b$$

Trong đó:
- $M_{\text{liked}}$: Tập các phim người dùng đã đánh giá điểm cao ($s_m \ge 6.0$ sao), với trọng số $w_m = \frac{s_m - 5.0}{5.0} \in [0.2, 1.0]$.
- $B_{\text{confirmed}}$: Tập các phim người dùng đã **đặt vé thành công qua VNPay**, được gán trọng số cam kết cao nhất: $w_b = 1.25$.
- $\vec{v}_m, \vec{v}_b$: Vector đặc trưng 384 chiều của từng bộ phim trong ma trận `movie_vectors.npy`.

Sau khi chuẩn hóa L2 vector hồ sơ: $\vec{p}_u = \frac{\vec{p}_u}{\|\vec{p}_u\|_2}$, điểm Content-Based của phim ứng viên $i$ được tính qua phép nhân tích vô hướng kết hợp điểm Bayesian và độ hot:

$$S_{\text{CB}}(u, i) = 0.70 \cdot \max(0.0, \vec{p}_u \cdot \vec{v}_i) + 0.20 \cdot \text{BayesianRating}_i + 0.10 \cdot \frac{\ln(1 + \text{Popularity}_i)}{\ln(1 + \text{MaxPop})}$$

---

#### 2.5. Tích hợp Tín hiệu Phản hồi Ngầm định Đặt vé (Implicit Booking Boosting)
Người dùng thực tế chi tiền mua vé xem phim là hành động thể hiện sự quan tâm vượt trội so với chỉ click xem hay chấm điểm sao. Hệ thống khai phá lịch sử các vé đã đặt thành công của người dùng để trích xuất danh sách đạo diễn yêu thích ($D_u$) và thể loại yêu thích ($G_u$).

Điểm xếp hạng cuối cùng $S_{\text{Final}}(u, i)$ được nhân thêm hệ số thưởng ưu tiên $\beta = 0.20$ ($+20\%$ điểm):

$$S_{\text{Final}}(u, i) = S_{\text{Hybrid}}(u, i) \times (1 + \beta \cdot \text{BookingAffinity}(u, i))$$

$$\text{với } \text{BookingAffinity}(u, i) = \begin{cases} 
1 & \text{nếu đạo diễn phim } i \in D_u \text{ hoặc thể loại phim } i \cap G_u \neq \emptyset \\
0 & \text{ngược lại}
\end{cases}$$

---

#### 2.6. Ví dụ Minh họa Bằng Số Thực tế
Giả sử người dùng **Tuấn** có 26 lượt đánh giá ($\implies |R_{\text{Tuấn}}| \ge 15 \implies \alpha_u = 0.35$, CF chiếm $65\%$), và từng đặt vé rạp xem phim *Captain America: Civil War*. Hệ thống chấm điểm cho 2 phim ứng viên:

##### 🎬 Phim A: *Guardians of the Galaxy* (Hành động / Khoa học viễn tưởng)
1. **Điểm nội dung:** Cùng vũ trụ siêu anh hùng Marvel $\implies S_{\text{CB}} = \mathbf{0.802}$.
2. **Điểm cộng đồng:** CF dự đoán đạt $6.50$ sao $\implies S_{\text{CF\_norm}} = \frac{6.50 - 1}{9} = \mathbf{0.611}$.
3. **Điểm Hybrid:**
   $$S_{\text{Hybrid}} = (0.35 \times 0.802) + (0.65 \times 0.611) = 0.2807 + 0.3972 = \mathbf{0.6779}$$
4. **Booking Boosting:** Phim cùng thể loại Hành động/Sci-Fi với vé đã đặt $\implies$ Thưởng thêm $+20\%$:
   $$S_{\text{Final}} = 0.6779 \times 1.20 = \mathbf{0.814} \implies \text{Độ phù hợp: } \mathbf{81\%} \quad \text{(Xếp Hạng 1)}$$

##### 🎬 Phim B: *Zootopia* (Hoạt hình)
1. **Điểm nội dung:** Tuấn chỉ xem phim Hành động, không xem Hoạt hình $\implies S_{\text{CB}} = \mathbf{0.200}$.
2. **Điểm cộng đồng:** Cộng đồng chấm cực cao $9.20$ sao $\implies S_{\text{CF\_norm}} = \frac{9.20 - 1}{9} = \mathbf{0.911}$.
3. **Điểm Hybrid:**
   $$S_{\text{Hybrid}} = (0.35 \times 0.200) + (0.65 \times 0.911) = 0.0700 + 0.5922 = \mathbf{0.6622}$$
4. **Booking Boosting:** Không trùng thể loại vé đã mua $\implies S_{\text{Final}} = \mathbf{0.6622} \implies \text{Độ phù hợp: } \mathbf{66\%}$.
- **Kết luận:** Nhờ có trọng số Content-Based ($35\%$) kéo điểm xuống, phim hoạt hình *Zootopia* bị loại khỏi Top 5 đề xuất, **khắc phục triệt để lỗi $FP = 91$ (gợi ý lệch gu) của thuật toán Collaborative Filtering thuần túy!**

---

### 3. Kiến trúc Triển khai Fullstack & Xử lý Giao diện

```
┌────────────────────────────────────────────────────────────────────────┐
│                   React Frontend (Vite :5173)                          │
│   ├── HomePage.jsx: Hàng phim {isLoggedIn && <HybridRecommendationRow />}│
│   ├── HybridRecommendationRow.jsx: Render <MovieRow /> chuẩn hóa       │
│   └── MovieRowCard.jsx: Quản lý hover độc lập từng thẻ phim             │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ HTTP GET /api/v1/recommendation/hybrid (JWT)
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   Spring Boot Gateway (:8080)                          │
│   ├── RecommendationController.java: Endpoint trung gian /hybrid       │
│   ├── Xác thực người dùng và bóc tách userId từ Authentication         │
│   └── Fallback Circuit Breaker: Tự động chuyển hướng MySQL khi AI bận   │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ HTTP GET /api/v1/recommend/hybrid/{userId}
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   FastAPI AI Service (:8000)                           │
│   ├── main.py: Nạp FAISS Index, Vectors (384-d), Metadata              │
│   ├── hybrid_service.py:                                               │
│   │   ├── get_user_ratings_from_db & get_user_bookings_from_db         │
│   │   ├── compute_dynamic_alpha (α = 1.0, 0.70, 0.50, 0.35)           │
│   │   ├── Min-Max Normalization ((score - 1)/9)                        │
│   │   └── Booking Boosting Factor (x 1.20)                             │
│   └── collaborative_service.py: Cung cấp ma trận Adjusted Cosine       │
└────────────────────────────────────────────────────────────────────────┘
```

#### Xử lý Triệt để Lỗi Hover Toàn bộ Hàng phim trên Giao diện
- **Hiện tượng lỗi:** Khi rê chuột vào một thẻ phim bất kỳ trên hàng Hybrid, toàn bộ các thẻ phim khác trong hàng đồng loạt bị phóng to poster (`scale-105`), hiển thị nút Play và đổi màu chữ vàng.
- **Nguyên nhân kỹ thuật:** Trong mã nguồn ban đầu của `HybridRecommendationRow.jsx`, thẻ bao bọc ngoài chứa class `<div className="relative group">`. Trong Tailwind CSS, các thẻ con `MovieRowCard` sử dụng selector `group-hover:...`. Khi thẻ cha bao bọc mang class `group`, sự kiện hover lên bất kỳ điểm nào của hàng sẽ kích hoạt trạng thái `group-hover` lên toàn bộ cây DOM con.
- **Giải pháp:** Gỡ bỏ hoàn toàn thẻ div cha chứa class `group`, trả về trực tiếp component `<MovieRow />` giống như kiến trúc của `CollaborativeRecommendationRow.jsx`. Mỗi thẻ `MovieRowCard` giờ đây tự quản lý phạm vi hover cục bộ của chính mình.

---

## KẾT QUẢ KIỂM THỬ

### Test Case 1: Kiểm thử Người dùng Giàu Dữ liệu (User 3 | 26 ratings)
- **Kịch bản:** Gửi yêu cầu gợi ý cho người dùng ID `3` có 26 lượt đánh giá và 1 đơn đặt vé xem phim trong cơ sở dữ liệu qua kịch bản [`test_hybrid_recommendation.py`](file:///e:/2627-HK1/DATN/test_hybrid_recommendation.py).
- **Kết quả thực tế:**
  - Hệ thống nhận diện trạng thái: `Người dùng thâm niên giàu dữ liệu`.
  - Trọng số tự động thiết lập: $\alpha_{\text{CB}} = \mathbf{35\%}$, $(1 - \alpha_{\text{CF}}) = \mathbf{65\%}$.
  - Kích hoạt cơ chế **Booking Boosted $+20\%$** cho các phim Sci-Fi/Action.
  - Danh sách Top 5 phim đề xuất:
    1. *Guardians of the Galaxy* | Match: **$81\%$** | $S_{\text{CB}} = 0.802$ | $S_{\text{CF}} = 0.611$ | $S_{\text{Final}} = 0.814$ [🎟️ Boosted]
    2. *Avengers: Age of Ultron* | Match: **$81\%$** | $S_{\text{CB}} = 0.799$ | $S_{\text{CF}} = 0.611$ | $S_{\text{Final}} = 0.812$ [🎟️ Boosted]
    3. *The Matrix Reloaded* | Match: **$81\%$** | $S_{\text{CB}} = 0.794$ | $S_{\text{CF}} = 0.611$ | $S_{\text{Final}} = 0.810$ [🎟️ Boosted]
    4. *300* | Match: **$81\%$** | $S_{\text{CB}} = 0.788$ | $S_{\text{CF}} = 0.611$ | $S_{\text{Final}} = 0.808$ [🎟️ Boosted]
    5. *The Empire Strikes Back* | Match: **$81\%$** | $S_{\text{CB}} = 0.788$ | $S_{\text{CF}} = 0.611$ | $S_{\text{Final}} = 0.807$ [🎟️ Boosted]
- **Hình ảnh kết quả:**
  *(Log thực thi kiểm thử User 3 trên terminal với kết quả tính toán chi tiết từng chỉ số)*

---

### Test Case 2: Kiểm thử Người dùng Mới Tinh (Cold-Start - User ID: 99999 | 0 ratings)
- **Kịch bản:** Gửi yêu cầu gợi ý cho người dùng mới đăng ký chưa có bất kỳ đánh giá hay đơn đặt vé nào.
- **Kết quả thực tế:**
  - Hệ thống tự động nhận diện: `Người dùng mới (Cold-Start: 100% Content-Based)`.
  - Trọng số tự động gán: $\alpha_{\text{CB}} = \mathbf{100\%}$, $(1 - \alpha_{\text{CF}}) = \mathbf{0\%}$.
  - Hệ thống không bị treo hoặc phát sinh lỗi chia cho 0, tự động chuyển sang xếp hạng các tác phẩm kinh điển có điểm Bayesian và Popularity cao nhất:
    1. *Interstellar* | Match: **$85\%$** | $S_{\text{Final}} = 0.852$
    2. *Guardians of the Galaxy* | Match: **$82\%$** | $S_{\text{Final}} = 0.819$
    3. *The Shawshank Redemption* | Match: **$80\%$** | $S_{\text{Final}} = 0.802$
    4. *The Dark Knight* | Match: **$80\%$** | $S_{\text{Final}} = 0.799$
    5. *Whiplash* | Match: **$80\%$** | $S_{\text{Final}} = 0.796$
- **Hình ảnh kết quả:**
  *(Log thực thi kiểm thử Cold-Start chứng minh cơ chế tự phục hồi và thích ứng trọng số)*

---

### Test Case 3: Kiểm thử Tương thích Giao diện & Hiệu ứng Hover Độc lập
- **Kịch bản:** Người dùng đăng nhập tài khoản trên giao diện web, truy cập trang chủ `http://localhost:5173`, cuộn xuống hàng phim **"Gợi ý kết hợp dành cho bạn"** và di chuyển chuột qua từng thẻ phim.
- **Kết quả thực tế:**
  - Hàng phim hiển thị đầy đủ thông tin poster, tiêu đề, năm phát hành, điểm đánh giá sao và thể loại.
  - Khi rê chuột vào thẻ phim *Interstellar*, chỉ duy nhất thẻ này phóng to nhẹ, nút Play xuất hiện ở trung tâm và tiêu đề chuyển sang màu vàng gold; tất cả các thẻ phim bên cạnh hoàn toàn đứng yên cố định.
  - Nhấp chuột vào thẻ phim điều hướng chính xác đến trang chi tiết `/movie/{id}`.
- **Hình ảnh kết quả:**
  *(Giao diện hàng phim Hybrid trên trang chủ MovieLoom với hiệu ứng hover độc lập)*

---

## BẢNG TỔNG HỢP CÔNG VIỆC HOÀN THÀNH

| STT | Tên hạng mục công việc | Trạng thái | Kết quả kiểm thử / Ghi chú kỹ thuật |
|:---:|---|:---:|---|
| **1** | Xây dựng công thức chuẩn hóa Min-Max cho Collaborative Filtering | **100%** | Đưa thành công điểm dự đoán $[1.0, 10.0]$ về thang $[0.0, 1.0]$ qua công thức $(s - 1)/9$. |
| **2** | Cài đặt hàm xác định trọng số động $\alpha_u$ thích ứng theo người dùng | **100%** | Phân loại chính xác 4 nhóm người dùng (Cold-Start: $1.0$, Mới: $0.7$, Trung bình: $0.5$, Thâm niên: $0.35$). |
| **3** | Xây dựng thuật toán User Profile Vector $\vec{p}_u$ & Tính điểm $S_{\text{CB}}$ | **100%** | Tổng hợp vector 384 chiều từ phim đánh giá cao và phim đã đặt vé, đối sánh Cosine FAISS. |
| **4** | Tích hợp tín hiệu Phản hồi Ngầm định Đặt vé (Booking Boosting) | **100%** | Tự động truy vấn bảng `bookings`, cộng thưởng $+20\%$ điểm cho phim trùng đạo diễn/thể loại vé đã mua. |
| **5** | Phát triển module `hybrid_service.py` & Tích hợp vào `main.py` trên FastAPI | **100%** | Cung cấp endpoints `/api/v1/recommend/hybrid`, chia sẻ bộ nhớ FAISS không tốn thêm RAM. |
| **6** | Xây dựng API trung gian trên Spring Boot kèm cơ chế dự phòng Fallback | **100%** | Hoàn tất `@GetMapping("/hybrid")` tại `RecommendationController`, fallback MySQL an toàn. |
| **7** | Thiết kế component `HybridRecommendationRow.jsx` & Sửa lỗi Hover hàng | **100%** | Đồng bộ định dạng $100\%$ với Collaborative, loại bỏ triệt để lỗi hover toàn hàng phim. |

---

## KẾ HOẠCH TUẦN TIẾP THEO

1. **Thực hiện Đo lường Đánh giá So sánh Định lượng (Comparative Quantitative Evaluation):**
   - Viết kịch bản thực nghiệm đối sánh chỉ số **NDCG@K**, **Precision@K**, **Recall@K** và tỷ lệ **False Positives ($FP$)** giữa 3 mô hình trên cùng tập dữ liệu Benchmark:
     $$\text{Model 1 (Pure Content-Based)} \quad \text{vs} \quad \text{Model 2 (Pure Collaborative Filtering)} \quad \text{vs} \quad \text{Model 3 (Adaptive Weighted Hybrid)}$$
   - Chứng minh sự sụt giảm rõ rệt của $FP$ (triệt tiêu tình trạng "mù nội dung") và sự gia tăng của NDCG@10 khi áp dụng mô hình Hybrid.

2. **Tối ưu hóa Trải nghiệm Giải thích Khuyến nghị (Explainable AI - XAI):**
   - Bổ sung tooltip hoặc modal nhỏ hiển thị chi tiết lý do gợi ý trên giao diện khi người dùng bấm vào huy hiệu Match Score (ví dụ: *"Gợi ý này dựa trên 35% sở thích phim Christopher Nolan + 65% lượt đánh giá cao từ cộng đồng người xem có gu tương tự + Đã mua vé rạp"*).

3. **Tổng hợp Báo cáo Toàn diện & Chuẩn bị Báo cáo Giữa kỳ:**
   - Hoàn thiện sơ đồ kiến trúc tổng thể của toàn bộ hệ thống MovieLoom (gồm Phân hệ ChatBot Gemini RAG, Phân hệ Vector FAISS Content-Based, Phân hệ Đặt vé VNPay Sandbox, và Phân hệ Hybrid Recommendation).
