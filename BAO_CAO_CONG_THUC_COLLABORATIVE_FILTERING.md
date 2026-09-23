# 📑 TÀI LIỆU THUYẾT MINH THUẬT TOÁN & CÔNG THỨC TÍNH TOÁN
# TÍNH NĂNG: ITEM-BASED COLLABORATIVE FILTERING SERVICE
**Đồ án Tốt nghiệp: Hệ thống Nền tảng Điện ảnh MovieLoom**
**Mã nguồn triển khai:** `ai-service/collaborative_service.py`

---

## I. MỤC TIÊU CỦA MODULE GỢI Ý
Dịch vụ Lọc cộng tác (**Collaborative Filtering - CF**) trong hệ thống MovieLoom hoạt động như một microservice AI độc lập nhằm đề xuất phim cá nhân hóa cho người dùng dựa trên lịch sử đánh giá (rating) của cả cộng đồng.

Khác với phương pháp gợi ý dựa trên nội dung (Content-based) vốn chỉ phân tích từ khóa, thể loại hay đạo diễn, **Collaborative Filtering** khai thác các mối liên hệ ngầm (latent relationships) từ hành vi thực tế:
> *"Nếu nhiều người cùng thích cả phim A và phim B, thì hai phim này có độ tương đồng cao. Khi người dùng mới thích phim A, hệ thống sẽ tự tin gợi ý phim B cho họ."*

Trong hệ thống, thuật toán được lựa chọn là **Item-Based Collaborative Filtering** kết hợp với thước đo **Adjusted Cosine Similarity** và hàm dự đoán **Weighted Sum**.

---

## II. CÔNG THỨC TOÁN HỌC CỐT LÕI

Quy trình tính toán gồm 3 công thức chính:

```
[Dữ liệu Ratings DB] 
        │
        ▼
 (1) Tính điểm trung bình của từng User (User Mean Rating)
        │
        ▼
 (2) Tính độ tương đồng giữa các Phim (Adjusted Cosine Similarity)
        │
        ▼
 (3) Dự đoán điểm đánh giá cho phim chưa xem (Weighted Sum Prediction)
        │
        ▼
 [Sắp xếp & Lấy Top-K Phim Khuyên Dùng]
```

---

### 1. Công thức 1: Điểm đánh giá trung bình của người dùng ($\bar{R}_u$)

Mỗi người dùng có một "thước đo tâm lý" riêng khi chấm điểm:
- Có người khó tính: Phim hay nhất cũng chỉ chấm $7 - 8$ điểm, bình thường chấm $3 - 4$.
- Có người dễ tính: Hầu hết các phim đều cho $9 - 10$ điểm.

Để triệt tiêu độ lệch (bias) cá nhân này, hệ thống tính điểm trung bình của từng người dùng $u$:

$$\bar{R}_u = \frac{1}{|I_u|} \sum_{i \in I_u} R_{u, i}$$

*Trong đó:*
- $I_u$: Tập hợp tất cả các bộ phim mà người dùng $u$ đã đánh giá.
- $|I_u|$: Số lượng phim mà người dùng $u$ đã đánh giá.
- $R_{u, i}$: Điểm người dùng $u$ chấm cho phim $i$.

---

### 2. Công thức 2: Độ tương đồng Cosine hiệu chỉnh (Adjusted Cosine Similarity)

Trong lọc cộng tác dựa trên Item, độ tương đồng Cosine thông thường giữa 2 phim $i$ và $j$ có nhược điểm lớn là không xét đến thang điểm khác nhau của các người dùng khác nhau. 

**Adjusted Cosine Similarity** giải quyết vấn đề này bằng cách trừ đi điểm trung bình của người dùng $\bar{R}_u$ từ mỗi đánh giá, chuẩn hóa điểm số về dạng độ lệch:
- $R_{u, i} - \bar{R}_u > 0$: Người dùng $u$ **thích** phim $i$ hơn bình thường.
- $R_{u, i} - \bar{R}_u < 0$: Người dùng $u$ **thất vọng / không thích** phim $i$ so với bình thường.

Công thức tính độ tương đồng giữa hai bộ phim $i$ và $j$:

$$sim(i, j) = \frac{\sum_{u \in U_{i, j}} (R_{u, i} - \bar{R}_u)(R_{u, j} - \bar{R}_u)}{\sqrt{\sum_{u \in U_{i, j}} (R_{u, i} - \bar{R}_u)^2} \cdot \sqrt{\sum_{u \in U_{i, j}} (R_{u, j} - \bar{R}_u)^2}}$$

*Trong đó:*
- $U_{i, j}$: Tập hợp các người dùng đã đánh giá **cả hai** bộ phim $i$ và $j$ ($U_{i, j} = U_i \cap U_j$).
- $R_{u, i}$ và $R_{u, j}$: Điểm số mà người dùng $u$ lần lượt chấm cho phim $i$ và phim $j$.
- $\bar{R}_u$: Điểm trung bình của người dùng $u$ (tính từ tất cả các phim mà $u$ đã xem).
- Mẫu số: Tích độ dài chuẩn Euclid của hai vector độ lệch điểm.

*Điều kiện biên:*
- $sim(i, j) \in [-1, 1]$.
- Nếu $|U_{i, j}| < 2$ (chưa đủ 2 người dùng chung): Gán $sim(i, j) = 0$ để loại trừ các mối tương quan ngẫu nhiên thiếu tin cậy.

---

### 3. Công thức 3: Dự đoán điểm số bằng Bình quân gia quyền (Weighted Sum)

Hệ thống cần dự đoán xem người dùng $u$ sẽ cho bộ phim ứng viên $i$ (bộ phim mà $u$ **chưa từng xem**) bao nhiêu điểm. 

Dự đoán được thực hiện bằng cách lấy trung bình có trọng số từ điểm số của những phim $j$ mà người dùng $u$ **đã từng xem và đánh giá**, với trọng số chính là độ tương đồng $sim(i, j)$ giữa phim ứng viên $i$ và phim $j$:

$$\hat{R}_{u, i} = \frac{\sum_{j \in Rated(u),\, sim(i, j) > 0} sim(i, j) \cdot R_{u, j}}{\sum_{j \in Rated(u),\, sim(i, j) > 0} sim(i, j)}$$

*Quy tắc áp dụng:*
1. **Chỉ lấy $sim(i, j) > 0$:** Các phim có tương quan nghịch ($sim \le 0$) bị loại bỏ để đảm bảo chỉ những bộ phim có tính tương đồng tích cực mới đóng góp vào điểm dự đoán.
2. **Kẹp biên (Score Clipping):** Để điểm số không bị lệch khỏi thang điểm đánh giá $1 - 10$ của hệ thống:
   $$\hat{R}_{u, i}^{final} = \min(\max(\hat{R}_{u, i}, 1.0), 10.0)$$

Sau khi tính xong $\hat{R}_{u, i}$ cho toàn bộ các phim ứng viên, hệ thống sắp xếp giảm dần và chọn ra **Top-K** phim có điểm dự đoán cao nhất.

---

## III. BẢNG ĐỐI SOÁT: CÔNG THỨC TOÁN HỌC & MÃ NGUỒN PYTHON

Toàn bộ các công thức trên được ánh xạ trực tiếp vào file `collaborative_service.py` như sau:

| Ký hiệu toán học | Ý nghĩa | Biến / Hàm trong `collaborative_service.py` | Vị trí dòng |
|---|---|---|---|
| $\bar{R}_u$ | Điểm trung bình của user $u$ | `means[user_id]` trong hàm `calculate_user_means()` | Dòng 61–66 |
| $U_{i, j}$ | Tập người dùng chung giữa 2 phim | `common_users = set(first_ratings).intersection(second_ratings)` | Dòng 104 |
| $(R_{u, i} - \bar{R}_u)$ | Độ lệch điểm phim 1 | `diff_1 = first_ratings[user_id] - user_mean` | Dòng 116 |
| $(R_{u, j} - \bar{R}_u)$ | Độ lệch điểm phim 2 | `diff_2 = second_ratings[user_id] - user_mean` | Dòng 117 |
| Tử số của $sim(i, j)$ | Tổng tích độ lệch | `numerator += (diff_1 * diff_2)` | Dòng 119 |
| Mẫu số của $sim(i, j)$ | Căn bậc hai tích tổng bình phương lệch | `denominator = sqrt(first_denominator) * sqrt(second_denominator)` | Dòng 123 |
| $sim(i, j)$ | Độ tương đồng Cosine hiệu chỉnh | `numerator / denominator` trong hàm `item_similarity_adjusted_cosine()` | Dòng 128 |
| $Rated(u)$ | Tập phim user mục tiêu đã đánh giá | `target_user_ratings = cached_ratings_by_user.get(user_id, {})` | Dòng 131 |
| Ứng viên phim $i$ | Phim trong kho mà user chưa xem | `candidate_movie_ids = all_movie_ids - rated_movie_ids` | Dòng 138 |
| $\sum sim \cdot R_{u, j}$ | Tổng điểm có trọng số | `weighted_score += similarity * user_score` | Dòng 158 |
| $\sum sim$ | Tổng trọng số tương đồng | `similarity_total += similarity` | Dòng 159 |
| $\hat{R}_{u, i}$ | Điểm dự đoán kẹp trong $[1.0, 10.0]$ | `predicted_score = min(max(weighted_score / similarity_total, 1.0), 10.0)` | Dòng 167 |
| Top-K | Lấy K phim điểm cao nhất | `recommendations.sort(..., reverse=True); return recommendations[:top_k]` | Dòng 177–178 |

---

## IV. VÍ DỤ TÍNH TOÁN BẰNG SỐ CỤ THỂ (STEP-BY-STEP)

Giả sử hệ thống có 3 người dùng ($U_1, U_2, U_3$) và 3 bộ phim ($M_1, M_2, M_3$):

| Người dùng | Phim $M_1$ (Inception) | Phim $M_2$ (Interstellar) | Phim $M_3$ (Barbie) | Điểm TB $\bar{R}_u$ |
|---|:---:|:---:|:---:|:---:|
| $U_1$ | **9.0** | **10.0** | $4.0$ | $\frac{9 + 10 + 4}{3} = \mathbf{7.67}$ |
| $U_2$ | **8.0** | **9.0** | $5.0$ | $\frac{8 + 9 + 5}{3} = \mathbf{7.33}$ |
| $U_3$ (Target) | **? (chưa xem)** | **8.0** | **2.0** | $\frac{8 + 2}{2} = \mathbf{5.0}$ |

*Nhiệm vụ:* Dự đoán xem $U_3$ sẽ chấm cho phim $M_1$ bao nhiêu điểm.

### Bước 1: Tính độ tương đồng $sim(M_1, M_2)$
Người dùng cùng xem cả $M_1$ và $M_2$ là $U_1$ và $U_2$:
- Với $U_1$:
  - $diff_{1} = 9.0 - 7.67 = +1.33$
  - $diff_{2} = 10.0 - 7.67 = +2.33$
  - Tích: $1.33 \times 2.33 \approx 3.10$
- Với $U_2$:
  - $diff_{1} = 8.0 - 7.33 = +0.67$
  - $diff_{2} = 9.0 - 7.33 = +1.67$
  - Tích: $0.67 \times 1.67 \approx 1.12$

- **Tử số:** $3.10 + 1.12 = 4.22$
- **Mẫu số:**
  - $\sqrt{1.33^2 + 0.67^2} = \sqrt{1.77 + 0.45} = \sqrt{2.22} \approx 1.49$
  - $\sqrt{2.33^2 + 1.67^2} = \sqrt{5.43 + 2.79} = \sqrt{8.22} \approx 2.87$
  - Mẫu = $1.49 \times 2.87 \approx 4.28$
- **Kết quả:**
  $$sim(M_1, M_2) = \frac{4.22}{4.28} \approx \mathbf{0.986} \quad (\text{rất tương đồng})$$

Tương tự, giả sử tính được $sim(M_1, M_3) = -0.85$ (vì $U_1, U_2$ thích $M_1$ nhưng lại ghét $M_3$).

### Bước 2: Dự đoán điểm $\hat{R}_{U_3, M_1}$
$U_3$ đã xem $M_2$ ($8.0$ điểm) và $M_3$ ($2.0$ điểm).
Vì $sim(M_1, M_3) = -0.85 \le 0$, thuật toán bỏ qua $M_3$ và chỉ tính $M_2$:

$$\hat{R}_{U_3, M_1} = \frac{sim(M_1, M_2) \cdot R_{U_3, M_2}}{sim(M_1, M_2)} = \frac{0.986 \times 8.0}{0.986} = \mathbf{8.0}$$

$\rightarrow$ Hệ thống dự đoán $U_3$ sẽ thích $M_1$ với số điểm $8.0/10$ và đưa $M_1$ vào danh sách đề xuất hàng đầu!

---

## V. KIẾN TRÚC HIỆU NĂNG & CƠ CHẾ VẬN HÀNH

Bên cạnh độ chính xác của công thức, mã nguồn `collaborative_service.py` được thiết kế tối ưu hóa cho môi trường production:

1. **Bộ nhớ đệm 2 chiều (Bidirectional In-Memory Cache):**
   - `cached_ratings_by_user`: Truy xuất toàn bộ phim một user đã xem trong thời gian $O(1)$.
   - `cached_ratings_by_item`: Truy xuất toàn bộ user đã xem một phim trong thời gian $O(1)$.
   - Tìm kiếm người dùng chung bằng phép giao tập hợp `set.intersection()` viết bằng C ngầm định của Python, mang lại tốc độ tức thời.

2. **Cập nhật nền không gián đoạn (APScheduler & Atomic Reference Swap):**
   - Một background scheduler định kỳ 5 phút một lần đọc toàn bộ bảng `movie_ratings` từ cơ sở dữ liệu MySQL.
   - Sử dụng cơ chế **Atomic Swap** (tráo đổi con trỏ tham chiếu):
     ```python
     # Nạp vào biến cục bộ mới
     new_ratings_by_user = ...
     new_ratings_by_item = ...
     # Tráo đổi tức thời
     cached_ratings_by_user = new_ratings_by_user
     cached_ratings_by_item = new_ratings_by_item
     ```
     Kỹ thuật này đảm bảo các request HTTP song song đọc cache không bao giờ gặp tình trạng dữ liệu dở dang hoặc bị lock (zero-downtime cache refresh).

3. **Chỉ số hỗ trợ độ tin cậy (Similarity Support):**
   - Mỗi item gợi ý trả về kèm trường `similarity_support`: Cho biết có bao nhiêu người dùng thực tế củng cố mối tương quan này. Điều này giúp backend và quản trị viên dễ dàng đánh giá độ tin cậy của gợi ý.
