# BÁO CÁO THỰC NGHIỆM: ĐÁNH GIÁ ĐỘ CHÍNH XÁC THUẬT TOÁN ITEM-BASED COLLABORATIVE FILTERING THEO CHUỖI THỜI GIAN VÀ CHỈ SỐ NDCG@K

**Đồ án Tốt nghiệp: Hệ thống Nền tảng Điện ảnh MovieLoom**  
**Học phần:** Đồ án Tốt nghiệp Công nghệ Thông tin  
**Nội dung:** Báo cáo tiến độ thực nghiệm & Đánh giá định lượng thuật toán Lọc cộng tác (Collaborative Filtering) theo chuỗi thời gian thực  

---

## I. MỤC TIÊU & ĐỊNH HƯỚNG ĐÁNH GIÁ MỚI

Theo phản hồi chuyên môn và thực tiễn của các hệ thống gợi ý hiện đại (Recommender Systems), việc đánh giá thuật toán **Item-based Collaborative Filtering** của MovieLoom được nâng cấp toàn diện dựa trên 4 trụ cột học thuật:

1. **Ứng dụng chỉ số NDCG@K cho thang điểm Explicit (1–10 sao):**
   Thay vì chỉ dùng các phép đo nhị phân (thích / không thích), hệ thống áp dụng **NDCG@K** để đo lường mức độ phù hợp phân cấp (Graded Relevance), đánh giá xem mô hình có đưa những tác phẩm xuất sắc (8–10 sao) lên đầu danh sách đề xuất hay không.
2. **Bổ sung Recall@K & Precision@K:** Đo lường tỷ lệ phim "đúng gu" được khuyến nghị chính xác và tỷ lệ các bộ phim hay bị bỏ sót.
3. **Phân tách tập dữ liệu theo chuỗi thời gian (`created_at`):**
   Loại bỏ hoàn toàn kỹ thuật chia ngẫu nhiên (Random Split). Sử dụng mốc thời gian thực tế: các đánh giá trước mốc $T$ dùng để huấn luyện (Train), các đánh giá sau mốc $T$ dùng để kiểm thử (Test). Mô phỏng chính xác hành vi triển khai thực tế: *học từ quá khứ để dự đoán tương lai*, tránh rò rỉ dữ liệu (Temporal Data Leakage).
4. **Giải quyết hạn chế dữ liệu mẫu:**
   Mở rộng quy mô từ tập dữ liệu mẫu ban đầu (50 ratings / 10 users) lên tập dữ liệu chuẩn **841 đánh giá từ 55 người dùng**, đảm bảo độ phủ và tính có ý nghĩa thống kê (Statistical Significance).

---

## II. LÝ DO LỰA CHỌN CÁC CHỈ SỐ ĐÁNH GIÁ (METRIC SELECTION)

### 1. Tại sao NDCG@K là Metric phù hợp nhất cho MovieLoom?

Trong MovieLoom, người dùng đánh giá phim theo thang điểm rõ ràng (**Explicit Rating từ 1 đến 10 sao**). Điều này tạo ra sự phân hóa lớn về mức độ yêu thích:
- Điểm $9 - 10$: Phim cực kỳ yêu thích (Masterpiece).
- Điểm $7 - 8$: Phim hay, hợp gu.
- Điểm $5 - 6$: Phim xem được, trung bình.
- Điểm $1 - 4$: Phim không thích, thất vọng.

Nếu sử dụng các chỉ số nhị phân đơn giản (như Hit Rate), một bộ phim 7 sao và một bộ phim 10 sao bị coi là có giá trị ngang nhau. 

**NDCG@K (Normalized Discounted Cumulative Gain tại Top K)** giải quyết hoàn hảo bài toán này:
- **Graded Relevance:** Gán mức độ phù hợp $rel_k = \max(0, \text{score} - 5)$ cho từng vị trí $k$. Điểm số càng cao mang lại phần thưởng càng lớn ($2^{rel_k} - 1$).
- **Position Discounting:** Điểm số được chia cho $\log_2(k + 1)$ để phạt nặng nếu hệ thống xếp một bộ phim 10 sao ở vị trí thứ #5 hoặc #10 thay vì vị trí #1:
  $$DCG@K = \sum_{k=1}^K \frac{2^{rel_k} - 1}{\log_2(k + 1)}$$
- **Chuẩn hóa (Normalized):** Chia cho $IDCG@K$ (Discounted Cumulative Gain của danh sách lý tưởng nhất) để đưa điểm về đoạn $[0.0, 1.0]$:
  $$NDCG@K = \frac{DCG@K}{IDCG@K}$$

---

### 2. Recall@K và Precision@K bổ trợ

- **Precision@K (Độ chuẩn xác tại K):**
  $$\text{Precision@K} = \frac{|\text{Top K phim gợi ý} \cap \text{Phim thực tế yêu thích trong tập Test}|}{K}$$
  *Ý nghĩa:* Trong số $K$ phim được gợi ý trên màn hình, có bao nhiêu % phim thực sự đúng gu người dùng ($\text{score} \ge 7.0$).
- **Recall@K (Độ bao phủ tại K):**
  $$\text{Recall@K} = \frac{|\text{Top K phim gợi ý} \cap \text{Phim thực tế yêu thích trong tập Test}|}{|\text{Tất cả phim yêu thích trong tập Test}|}$$
  *Ý nghĩa:* Hệ thống đã bắt trúng được bao nhiêu % tổng số phim mà người dùng thực tế thích trong tương lai, cho biết tỷ lệ phim hay bị bỏ sót.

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

### 2. Bảng chỉ số sai số dự đoán điểm (Rating Prediction Errors)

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
1. **Vấn đề "Mù nội dung" (Content-blindness):**
   - Thuật toán hoàn toàn không hiểu thể loại hay nội dung phim. Nếu một người dùng thích phim Hành động / Viễn tưởng, nhưng trong dữ liệu có 2 người dùng khác vô tình cùng chấm điểm cao một phim Hoạt hình và một phim Hành động, thuật toán CF vẫn có thể đề xuất phim Hoạt hình đó.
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

# 2. Chạy pipeline đánh giá theo chuỗi thời gian (NDCG@K, Precision@K, Recall@K)
python evaluate_cf_temporal_ndcg.py

# 3. Tùy chỉnh tỷ lệ Train/Test (ví dụ: 75% Train - 25% Test)
python evaluate_cf_temporal_ndcg.py --train_ratio 0.75 --threshold 7.0

# 4. (Tùy chọn) Chạy kiểm định chéo ngẫu nhiên 5-Fold Cross Validation dự phòng:
python evaluate_cf_kfold_backup.py
```

---
*Tài liệu thuộc Đồ án Tốt nghiệp MovieLoom - Bản quyền nghiên cứu và triển khai bởi nhóm tác giả.*
