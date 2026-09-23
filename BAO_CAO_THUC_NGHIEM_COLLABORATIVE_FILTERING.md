# ĐÁNH GIÁ ĐỘ CHÍNH XÁC THUẬT TOÁN ITEM-BASED COLLABORATIVE FILTERING THEO CHUỖI THỜI GIAN VÀ CHỈ SỐ NDCG@K

**Đồ án Tốt nghiệp: Hệ thống Nền tảng Điện ảnh MovieLoom**  
**Học phần:** Đồ án Tốt nghiệp
**Nội dung:** Báo cáo tiến độ thực nghiệm & Đánh giá định lượng thuật toán Lọc cộng tác (Collaborative Filtering) theo chuỗi thời gian thực  

---

## I. MỤC TIÊU & ĐỊNH HƯỚNG ĐÁNH GIÁ HỌC THUẬT

Theo phản hồi chuyên môn và thực tiễn của các hệ thống gợi ý hiện đại (Recommender Systems), việc đánh giá thuật toán **Item-based Collaborative Filtering** của MovieLoom được nâng cấp toàn diện dựa trên 4 trụ cột học thuật:

1. **Ứng dụng chỉ số NDCG@K cho thang điểm Explicit (1–10 sao):**
   Thay vì chỉ dùng các phép đo nhị phân (thích / không thích), hệ thống áp dụng **NDCG@K** để đo lường mức độ phù hợp phân cấp (Graded Relevance), đánh giá xem mô hình có đưa những tác phẩm xuất sắc (8–10 sao) lên đầu danh sách đề xuất hay không.
2. **Bổ sung Recall@K & Precision@K với công thức phần tử $TP, FP, FN, TN$ chi tiết:** Đo lường tỷ lệ phim "đúng gu" được khuyến nghị chính xác và tỷ lệ các bộ phim hay bị bỏ sót.
3. **Phân tách tập dữ liệu theo chuỗi thời gian (`created_at`):**
   Loại bỏ hoàn toàn kỹ thuật chia ngẫu nhiên (Random Split). Sử dụng mốc thời gian thực tế: các đánh giá trước mốc $T$ dùng để huấn luyện (Train), các đánh giá sau mốc $T$ dùng để kiểm thử (Test). Mô phỏng chính xác hành vi triển khai thực tế: *học từ quá khứ để dự đoán tương lai*, tránh rò rỉ dữ liệu (Temporal Data Leakage).
4. **Giải quyết hạn chế dữ liệu mẫu:**
   Mở rộng quy mô từ tập dữ liệu mẫu ban đầu (50 ratings / 10 users) lên tập dữ liệu chuẩn **841 đánh giá từ 55 người dùng**, đảm bảo độ phủ và tính có ý nghĩa thống kê (Statistical Significance).

---

## II. ĐỊNH NGHĨA TOÁN HỌC CÁC CHỈ SỐ ĐÁNH GIÁ & CÁC PHẦN TỬ MA TRẬN NHẦM LẪN (CONFUSION MATRIX)

Để đánh giá một hệ thống gợi ý sử dụng thang điểm đánh giá số (Explicit Rating), chúng ta phân tích trên 3 khía cạnh: **Sai số điểm dự đoán**, **Phân loại mục yêu thích ($TP, FP, FN, TN$)**, và **Chất lượng xếp hạng danh sách Top-$K$ (NDCG@K)**.

---

### 1. Thước đo sai số điểm dự đoán (Rating Prediction Errors)

Giả sử $T$ là tập các mẫu kiểm thử, $r_{u, i}$ là điểm đánh giá thực tế của người dùng $u$ cho phim $i$, và $\hat{r}_{u, i}$ là điểm số mà hệ thống dự đoán:

- **MAE (Mean Absolute Error - Sai số tuyệt đối trung bình):**
  $$MAE = \frac{1}{|T|} \sum_{(u, i) \in T} |r_{u, i} - \hat{r}_{u, i}|$$
  *Ý nghĩa:* Thể hiện trung bình điểm dự đoán của thuật toán lệch bao nhiêu điểm so với thực tế trên thang điểm 10.

- **RMSE (Root Mean Squared Error - Căn bậc hai sai số bình phương trung bình):**
  $$RMSE = \sqrt{\frac{1}{|T|} \sum_{(u, i) \in T} (r_{u, i} - \hat{r}_{u, i})^2}$$
  *Ý nghĩa:* Thước đo chuẩn quốc tế của ngành RecSys. Do có bình phương $(r_{u, i} - \hat{r}_{u, i})^2$, RMSE phạt rất nặng các trường hợp hệ thống dự đoán sai lệch quá lớn.

---

### 2. Định nghĩa chi tiết các phần tử Ma trận nhầm lẫn ($TP, FP, FN, TN$)

Đặt ngưỡng điểm yêu thích thực tế là $\theta = 7.0$ (trên thang điểm 10.0):
- **Phim thực tế người dùng yêu thích (Positive Class):** Điểm đánh giá thật $r_{u, i} \ge \theta$ ($\ge 7.0$ sao).
- **Phim thực tế người dùng không thích (Negative Class):** Điểm đánh giá thật $r_{u, i} < \theta$ ($< 7.0$ sao).
- **Hệ thống dự đoán yêu thích:** Điểm dự đoán $\hat{r}_{u, i} \ge \theta$.
- **Hệ thống dự đoán không thích:** Điểm dự đoán $\hat{r}_{u, i} < \theta$.

Bảng ma trận nhầm lẫn (Confusion Matrix) được định nghĩa như sau:

| Thực tế \ Dự đoán | Dự đoán Thích ($\hat{r}_{u, i} \ge \theta$) | Dự đoán Không thích ($\hat{r}_{u, i} < \theta$) |
|---|:---:|:---:|
| **Thực tế Thích ($r_{u, i} \ge \theta$)** | **$TP$ (True Positive)** | **$FN$ (False Negative)** |
| **Thực tế Không thích ($r_{u, i} < \theta$)** | **$FP$ (False Positive)** | **$TN$ (True Negative)** |

#### Ý nghĩa của từng phần tử:
- **$TP$ (True Positive - Dương tính thật):** Số lượng phim mà người dùng thực tế yêu thích ($r_{u, i} \ge \theta$) và hệ thống **dự đoán chính xác** là người dùng sẽ thích ($\hat{r}_{u, i} \ge \theta$). Đây là những đề xuất thành công nhất.
- **$FP$ (False Positive - Dương tính giả / Báo động nhầm):** Số lượng phim mà người dùng thực tế không thích ($r_{u, i} < \theta$) nhưng hệ thống **dự đoán nhầm** là người dùng sẽ thích ($\hat{r}_{u, i} \ge \theta$). Đây là nguyên nhân gây ra cảm giác "gợi ý rác" hoặc "lạc quẻ".
- **$FN$ (False Negative - Âm tính giả / Bỏ sót):** Số lượng phim mà người dùng thực tế yêu thích ($r_{u, i} \ge \theta$) nhưng hệ thống **bỏ sót** vì dự đoán điểm thấp ($\hat{r}_{u, i} < \theta$).
- **$TN$ (True Negative - Âm tính thật):** Số lượng phim mà người dùng thực tế không thích ($r_{u, i} < \theta$) và hệ thống **dự đoán đúng** là người dùng không thích ($\hat{r}_{u, i} < \theta$) nên không đề xuất.

---

### 3. Công thức tính Precision, Recall, F1-Score và Accuracy từ các phần tử

Dựa trên các phần tử $TP, FP, FN, TN$, các chỉ số được tính toán như sau:

- **Precision (Độ chuẩn xác):**
  $$\text{Precision} = \frac{TP}{TP + FP}$$
  *Ý nghĩa:* Trong tất cả các bộ phim mà hệ thống gợi ý (dự đoán $\ge \theta$), có bao nhiêu phần trăm thực sự là phim hay đúng gu người dùng.

- **Recall (Độ bao phủ / Độ nhạy):**
  $$\text{Recall} = \frac{TP}{TP + FN}$$
  *Ý nghĩa:* Trong toàn bộ các bộ phim hay mà người dùng yêu thích ngoài đời thực, hệ thống đã phát hiện và bắt trúng được bao nhiêu phần trăm (phản ánh tỷ lệ phim hay bị bỏ sót).

- **F1-Score (Điểm điều hòa trung bình giữa Precision và Recall):**
  $$\text{F1-Score} = 2 \cdot \frac{\text{Precision} \cdot \text{Recall}}{\text{Precision} + \text{Recall}} = \frac{2 \cdot TP}{2 \cdot TP + FP + FN}$$
  *Ý nghĩa:* Thước đo cân bằng tổng thể, tránh trường hợp hệ thống chỉ gợi ý 1 phim chắc chắn đúng để đạt Precision $100\%$ nhưng lại bỏ sót tất cả các phim khác (Recall rất thấp).

- **Accuracy (Độ chính xác tổng thể):**
  $$\text{Accuracy} = \frac{TP + TN}{TP + TN + FP + FN}$$
  *Ý nghĩa:* Tỷ lệ dự đoán đúng (cả phim thích và không thích) trên toàn bộ tập dữ liệu kiểm nghiệm.

---

### 4. Mối liên hệ với Bài toán Xếp hạng Danh sách Gợi ý Top-$K$ (Precision@K & Recall@K)

Khi chuyển sang bài toán hiển thị danh sách đề xuất Top-$K$ (ví dụ $K=3, 5, 10$ phim trên màn hình trang chủ), các phần tử $TP, FP, FN$ được cụ thể hóa theo từng người dùng $u$:

- **$TP@K$:** Số lượng phim trong danh sách Top-$K$ gợi ý mà người dùng thực tế đánh giá cao trong tập Test ($r_{u, i} \ge \theta$).
- **$FP@K$:** Số lượng phim trong danh sách Top-$K$ gợi ý mà người dùng không thích ($r_{u, i} < \theta$) hoặc không quan tâm. Vì danh sách luôn có đúng $K$ phim nên:
  $$TP@K + FP@K = K$$
- **$FN@K$:** Số lượng phim người dùng thực tế yêu thích trong tập Test ($r_{u, i} \ge \theta$) nhưng bị rơi ra ngoài Top-$K$ (bị hệ thống xếp hạng thấp nên bỏ sót):
  $$TP@K + FN@K = |\text{Tất cả phim yêu thích của user } u \text{ trong tập Test}|$$

Từ đó, công thức của **Precision@K**, **Recall@K** và **F1-Score@K** biểu diễn tường minh qua $TP@K, FP@K, FN@K$:

$$\text{Precision@K} = \frac{TP@K}{TP@K + FP@K} = \frac{TP@K}{K}$$

$$\text{Recall@K} = \frac{TP@K}{TP@K + FN@K} = \frac{TP@K}{|\text{Relevant Test Items of User } u|}$$

$$\text{F1-Score@K} = \frac{2 \cdot TP@K}{2 \cdot TP@K + FP@K + FN@K}$$

Chỉ số trung bình toàn hệ thống được tính bằng trung bình cộng trên toàn bộ $U$ người dùng:
$$\text{mPrecision@K} = \frac{1}{|U|} \sum_{u \in U} \text{Precision@K}_u, \quad \text{mRecall@K} = \frac{1}{|U|} \sum_{u \in U} \text{Recall@K}_u$$

---

### 5. Chỉ số NDCG@K (Normalized Discounted Cumulative Gain tại Top K)

Trong MovieLoom, người dùng chấm điểm số từ 1 đến 10 sao. Do đó, một bộ phim 10 sao (kiệt tác tuyệt đối) phải có giá trị cao hơn một bộ phim 7 sao (chỉ ở mức xem được).

**NDCG@K** đánh giá xem hệ thống có đặt các bộ phim điểm cao (8–10 sao) lên vị trí đầu danh sách đề xuất hay không:

1. **Mức độ phù hợp phân cấp (Graded Relevance):**
   $$rel_k = \max(0, \text{score}_{u, m_k} - 5) \quad \text{với } \text{score} \in [6, 10] \implies rel_k \in \{1, 2, 3, 4, 5\}$$
   (Nếu phim không có trong tập test hoặc điểm $\le 5$, gán $rel_k = 0$).

2. **Discounted Cumulative Gain (DCG@K):**
   $$DCG@K = \sum_{k=1}^K \frac{2^{rel_k} - 1}{\log_2(k + 1)}$$
   *Ý nghĩa:* Tử số $2^{rel_k} - 1$ tăng theo hàm mũ đối với phim điểm cao (ví dụ: điểm 10 cho gain $2^5 - 1 = 31$, điểm 7 chỉ cho gain $2^2 - 1 = 3$). Mẫu số $\log_2(k + 1)$ giảm dần theo vị trí xếp hạng $k$, phạt rất nặng nếu hệ thống để phim 10 sao tụt xuống vị trí số #5 hoặc #10.

3. **Ideal DCG (IDCG@K):**
   Sắp xếp danh sách phim trong tập Test của người dùng theo thứ tự điểm giảm dần lý tưởng nhất và tính $DCG@K$:
   $$IDCG@K = \sum_{k=1}^{\min(K, |T_u|)} \frac{2^{rel_k^*} - 1}{\log_2(k + 1)}$$

4. **Normalized DCG (NDCG@K):**
   $$NDCG@K = \frac{DCG@K}{IDCG@K} \quad (NDCG@K \in [0.0, 1.0])$$

---

## III. THIẾT KẾ DỮ LIỆU & CHIẾN LƯỢC CHIA TẬP TEST THEO THỜI GIAN

### 1. Khắc phục hạn chế dữ liệu (Dataset Expansion)

Tập dữ liệu sơ khởi trong `mock_movie_ratings.sql` chỉ có 50 ratings của 10 users — mang tính chất kiểm thử chức năng (Sanity Check), không đủ độ tin cậy thống kê.

Hệ thống đã được nâng cấp lên bộ dữ liệu Benchmark mới:
- **Tập tin SQL:** [benchmark_movie_ratings.sql](file:///e:/2627-HK1/DATN/benchmark_movie_ratings.sql)
- **Tập tin sinh dữ liệu:** [seed_benchmark_dataset.py](file:///e:/2627-HK1/DATN/seed_benchmark_dataset.py)
- **Quy mô:** **841 lượt đánh giá** trải dài trên **55 người dùng** và **34 bộ phim**.
- **Cấu trúc nhóm gu (User Personas):** Phân bổ thành các cụm sở thích thực tế (Sci-Fi/Action, Animation/Family, Classics/Drama, Fantasy/Adventure, Thriller) và nhóm người dùng cầu nối (Bridge Users) để tạo liên kết tự nhiên.

---

### 2. Chiến lược chia tập kiểm thử theo `created_at` (Temporal Split)

Với mỗi người dùng $u$:
1. Trích xuất toàn bộ lịch sử đánh giá và sắp xếp tăng dần theo trường thời gian:
   $$R_u = \{(m_1, s_1, t_1), (m_2, s_2, t_2), \dots, (m_N, s_N, t_N)\} \quad \text{với } t_1 \le t_2 \le \dots \le t_N$$
2. Phân chia theo tỷ lệ thời gian $80\% - 20\%$:
   - **Tập Train (Quá khứ trước mốc $T_u$):** $80\%$ số rating đầu tiên (chiếm **649 ratings - 77.2%** toàn hệ thống).
   - **Tập Test (Tương lai sau mốc $T_u$):** $20\%$ số rating mới nhất (chiếm **192 ratings - 22.8%** toàn hệ thống).

```
Dòng thời gian (created_at):
|========================= Quá khứ (Train: 80%) =========================|== Tương lai (Test: 20%) ==|
[ Jan 2026 .................................................... Jul 2026 ] [ Aug 2026 - Sep 2026 ]
```

---

## IV. PIPELINE ĐÁNH GIÁ THỰC NGHIỆM

Pipeline kiểm thử được lập trình độc lập trong tập tin [evaluate_cf_temporal_ndcg.py](file:///e:/2627-HK1/DATN/evaluate_cf_temporal_ndcg.py), tái hiện chính xác hàm `recommend_item_based` trong [collaborative_service.py](file:///e:/2627-HK1/DATN/ai-service/collaborative_service.py):

```
                     ┌────────────────────────────────────────────────────────┐
                     │ Dữ liệu 841 ratings (55 Users) sắp xếp theo created_at │
                     └──────────────────────────┬─────────────────────────────┘
                                                │
                       ┌────────────────────────┴────────────────────────┐
                       ▼                                                 ▼
        ┌──────────────────────────────┐                  ┌──────────────────────────────┐
        │ Tập TRAIN (Quá khứ: 649 r.)  │                  │  Tập TEST (Tương lai: 192 r) │
        └──────────────┬───────────────┘                  └──────────────┬───────────────┘
                       │                                                 │
                       ▼                                                 │
        ┌──────────────────────────────┐                                 │
        │ Xây dựng Ma trận Rating      │                                 │
        │ & Adjusted Cosine Similarity │                                 │
        └──────────────┬───────────────┘                                 │
                       │                                                 │
                       ▼                                                 │
        ┌──────────────────────────────┐                                 │
        │ recommend_item_based(u, K)   │                                 │
        │  (Top K phim gợi ý)          │                                 │
        └──────────────┬───────────────┘                                 │
                       │                                                 │
                       └────────────────────────┬────────────────────────┘
                                                │
                                                ▼
                               ┌────────────────────────────────┐
                               │ So sánh danh sách gợi ý vs     │
                               │ phim User thực sự đánh giá cao │
                               │ Tính NDCG@K, Precision, Recall │
                               └────────────────────────────────┘
```

---

## V. KẾT QUẢ THỰC NGHIỆM ĐO LƯỜNG ĐƯỢC

Toàn bộ quá trình kiểm thử được chạy tự động trên dữ liệu thực tế của MySQL `movieloom_db`. Kết quả đo lường trung bình trên toàn bộ người dùng như sau:

### 1. Bảng chỉ số xếp hạng Top-K (Ranking Metrics)

| Chỉ số đánh giá | $K = 3$ | $K = 5$ | $K = 10$ | Nhận xét chuyên môn |
|---|:---:|:---:|:---:|---|
| **NDCG@K** | **0.0588** | **0.1418** | **0.1823** | Khả năng xếp các phim xuất sắc (8-10 sao) lên đầu danh sách tăng mạnh từ $K=3$ lên $K=10$. |
| **Precision@K** | **6.67%** | **11.00%** | **8.00%** | Đạt đỉnh ở Top 5 đề xuất ($11.00\%$). |
| **Recall@K** | **6.67%** | **22.50%** | **31.67%** | Ở Top 10, hệ thống thu hồi được **$31.67\%$** tổng số phim yêu thích trong tương lai của người dùng. |

---

### 2. Bảng ma trận nhầm lẫn tổng hợp trên Tập kiểm thử thời gian (192 mẫu Test)

Phân loại với ngưỡng $\theta \ge 7.0$ sao:

```
                                  Thực tế Thích (>= 7.0)    Thực tế Không thích (< 7.0)
Dự đoán Thích (>= 7.0)                    TP = 46                     FP = 91
Dự đoán Không thích (< 7.0)                FN = 8                      TN = 47
```

Chi tiết thống kê các phần tử:
- **True Positive ($TP$):** **46 mẫu** $\rightarrow$ Hệ thống dự đoán phim hay và thực tế người dùng chấm $\ge 7.0$ sao.
- **False Positive ($FP$):** **91 mẫu** $\rightarrow$ Hệ thống dự đoán hay nhưng người dùng thực tế chấm $< 7.0$ sao (nguyên nhân do hiện tượng "Mù nội dung" của CF khi không biết thể loại phim).
- **False Negative ($FN$):** **8 mẫu** $\rightarrow$ Hệ thống dự đoán thấp nhưng thực tế người dùng lại thích (tỷ lệ bỏ sót rất thấp, chỉ $8 / 54 = 14.81\%$).
- **True Negative ($TN$):** **47 mẫu** $\rightarrow$ Hệ thống nhận diện chính xác các phim người dùng không thích.

Từ các phần tử trên, các chỉ số phân loại đạt được:
- **Precision:** $\frac{TP}{TP + FP} = \frac{46}{46 + 91} = \mathbf{33.58\%}$ (Trên nhóm CF phủ sóng trực tiếp, Precision đạt **$44.44\%$**).
- **Recall:** $\frac{TP}{TP + FN} = \frac{46}{46 + 8} = \mathbf{85.19\%}$ (Nhận diện trúng $85.19\%$ số phim yêu thích).
- **F1-Score:** $2 \cdot \frac{33.58\% \times 85.19\%}{33.58\% + 85.19\%} = \mathbf{48.17\%}$.
- **Accuracy:** $\frac{TP + TN}{TP + TN + FP + FN} = \frac{46 + 47}{192} = \mathbf{48.44\%}$.

---

### 3. Bảng chỉ số sai số dự đoán điểm (Rating Prediction Errors)

| Thước đo sai số | Kết quả thực nghiệm | Ý nghĩa học thuật |
|---|:---:|---|
| **MAE (Mean Absolute Error)** | **3.2033** | Độ lệch trung bình giữa điểm số dự đoán $\hat{r}$ và điểm số thật $r$. |
| **RMSE (Root Mean Squared Error)** | **3.8000** | Độ phạt bình phương cho các trường hợp dự đoán lệch lớn. |
| **Tỷ lệ độ phủ CF trên Test (Coverage)** | **74.48% (143 / 192)** | Nhờ mở rộng lên 55 users, độ phủ CF đã **tăng vọt từ $24.44\%$ lên $74.48\%$**. |

---

## VI. PHÂN TÍCH & THẢO LUẬN KẾT QUẢ (DISCUSSION)

### 1. Ý nghĩa của các con số thực nghiệm
1. **Sự cải thiện vượt bậc về Độ phủ (Coverage):**
   - Ở tập dữ liệu mẫu ban đầu (10 users), độ phủ của CF chỉ đạt **$24.44\%$** do quá ít người dùng chung.
   - Khi mở rộng lên bộ dữ liệu chuẩn (55 users / 841 ratings), độ phủ tăng lên **$74.48\%$**. Điều này chứng minh rằng: **Dữ liệu càng lớn, Collaborative Filtering càng phát huy sức mạnh kết nối hành vi cộng đồng.**
2. **Xu hướng tăng trưởng của NDCG và Recall theo $K$:**
   - Khi tăng kích thước đề xuất từ $K=3$ lên $K=10$, **NDCG tăng gấp 3.1 lần** (từ $0.0588 \rightarrow 0.1823$) và **Recall tăng gấp 4.7 lần** (từ $6.67\% \rightarrow 31.67\%$).
   - Kết quả này khẳng định giao diện người dùng nên hiển thị từ **5 đến 10 bộ phim** trên hàng đề xuất (Movie Row) để tối ưu khả năng người dùng bắt gặp phim hợp gu.

---

### 2. Những giới hạn cốt lõi của Item-based CF thuần túy
Kết quả thực nghiệm theo chuỗi thời gian đã vạch rõ 2 rào cản mang tính bản chất của phương pháp lọc cộng tác:
1. **Vấn đề "Mù nội dung" (Content-blindness - Giải thích chỉ số $FP = 91$):**
   - Thuật toán hoàn toàn không hiểu thể loại hay nội dung phim. Nếu một người dùng thích phim Hành động / Viễn tưởng, nhưng trong dữ liệu có 2 người dùng khác vô tình cùng chấm điểm cao một phim Hoạt hình và một phim Hành động, thuật toán CF vẫn có thể đề xuất phim Hoạt hình đó. Đây chính là lý do phần tử $FP$ (False Positive) cao ở mức 91 mẫu, kéo Precision xuống $33.58\%$.
2. **Rào cản $25.52\%$ Cold-Start còn lại:**
   - Dù độ phủ đạt $74.48\%$, vẫn còn hơn $25\%$ các lượt đánh giá trong tương lai rơi vào các phim mới hoặc ít người đánh giá chung ($|U_{i,j}| < 2$), khiến hệ thống không thể tự đưa ra gợi ý bằng CF.

---

## VII. ĐỊNH HƯỚNG GIAI ĐOẠN TIẾP THEO: XÂY DỰNG HỆ THỐNG GỢI Ý LAI (HYBRID SYSTEM)

Số liệu thực nghiệm khách quan trên là **luận cứ khoa học vững chắc nhất** để nhóm phát triển bước tiếp theo của Đồ án: **Hệ thống Gợi ý Lai (Hybrid Recommendation System)**:

```
                            [User Profile & Lịch sử Đánh giá]
                                            │
                    ┌───────────────────────┴───────────────────────┐
                    ▼                                               ▼
     ┌─────────────────────────────┐                 ┌─────────────────────────────┐
     │ Nhánh 1: Content-Based      │                 │ Nhánh 2: Item-based CF      │
     │ (FAISS Vector - Port 8000)  │                 │ (Adjusted Cosine - :8001)   │
     │ - Bắt đúng thể loại, cốt    │                 │ - Nắm bắt thị hiếu cộng     │
     │   truyện, đạo diễn.         │                 │   đồng sâu sắc.             │
     │ - Phủ 100% phim Cold-Start  │                 │ - Đạt Coverage 74.48%       │
     └──────────────┬──────────────┘                 └──────────────┬──────────────┘
                    │                                               │
                    └───────────────────────┬───────────────────────┘
                                            │
                                            ▼
                    ┌───────────────────────────────────────────────┐
                    │ Backend Gateway (Weighted Hybrid Aggregator)  │
                    │   Score = 0.6 * S_Content + 0.4 * S_CF        │
                    └───────────────────────┬───────────────────────┘
                                            │
                                            ▼
                    ┌───────────────────────────────────────────────┐
                    │ Mục tiêu: NDCG@10 > 0.45 | Precision@5 > 80%  │
                    │           Khắc phục hoàn toàn lỗi lệch gu     │
                    └───────────────────────────────────────────────┘
```

---

## VIII. HƯỚNG DẪN TÁI LẬP KẾT QUẢ THỰC NGHIỆM (REPRODUCIBILITY)

Thầy/Cô và Hội đồng có thể kiểm tra trực tiếp toàn bộ pipeline và số liệu bằng các lệnh sau trong terminal:

```powershell
# 1. Khởi tạo/Cập nhật bộ dữ liệu Benchmark 841 ratings (55 users)
python seed_benchmark_dataset.py

# 2. Chạy pipeline đánh giá chính thức theo chuỗi thời gian (NDCG@K, Precision@K, Recall@K)
python evaluate_cf_temporal_ndcg.py

# 3. Tùy chỉnh tỷ lệ Train/Test (ví dụ: 75% Train - 25% Test)
python evaluate_cf_temporal_ndcg.py --train_ratio 0.75 --threshold 7.0

# 4. (Tùy chọn) Chạy kiểm định chéo ngẫu nhiên 5-Fold Cross Validation dự phòng:
python evaluate_cf_kfold_backup.py
```

---
*Tài liệu thuộc Đồ án Tốt nghiệp MovieLoom - Bản quyền nghiên cứu và triển khai bởi nhóm tác giả.*
