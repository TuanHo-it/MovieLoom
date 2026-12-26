# Đánh giá hệ gợi ý MovieLoom trên 100 tài khoản

Lần chạy ngày 26/12/2026 sử dụng [chương trình đánh giá](../evaluation/evaluate_recsys_benchmark.py) tại `71f4a70`, tệp `data.sql` và chỉ mục gồm 4.855 phim, mỗi phim có một véc-tơ 384 chiều. Chương trình đọc dữ liệu vào SQLite trong bộ nhớ. Kết quả dưới đây đo chất lượng xếp hạng ngoại tuyến, độc lập với dữ liệu trên Azure và thời gian phản hồi của giao diện.

## 1. Dữ liệu và cách chia theo thời gian

- Chọn các tài khoản từ 1 đến 100. Có 3.092 lượt chấm và 50 đơn ở trạng thái `CONFIRMED` có mã bắt đầu bằng `BK_BENCHMARK_`.
- Giữ lần chấm mới nhất của từng cặp tài khoản và phim. Thời điểm hiệu lực là thời điểm muộn hơn giữa lúc tạo và lúc sửa. Sắp xếp các thời điểm rồi chọn phần tử tại chỉ số `int(n × 0,8)`, tính từ 0. Mốc chung cho tất cả tài khoản là **28/06/2026 lúc 23 giờ**.
- Có 2.472 cặp trước mốc dùng để lập hồ sơ và tính độ tương đồng, 620 cặp từ mốc trở đi dùng để đánh giá. Cả 50 đơn có thời điểm đặt và thanh toán trước mốc.
- Có 88 tài khoản trong tập kiểm tra. Cả 88 đều có ít nhất một phim được chấm từ 7/10 trở lên và đủ điều kiện đối chiếu. Không có phim đạt ngưỡng nào bị loại vì đã đặt vé hoặc thiếu trong chỉ mục. Trong 88 tài khoản, 44 có vé trước mốc và 44 chưa có vé.

## 2. Các phương pháp và chỉ số

| Phương pháp | Cách tạo danh sách |
|---|---|
| CB | Dùng hàm xếp hạng kết hợp với α = 1 và tắt hệ số ưu tiên. Phim đã đặt vẫn tham gia vào hồ sơ và danh sách loại trừ. |
| CF | Gọi trực tiếp hàm lọc cộng tác theo phim với dữ liệu chấm điểm trước mốc. |
| Hybrid | Kết hợp nội dung và lọc cộng tác, tắt hệ số ưu tiên theo vé. |
| Hybrid + boost | Giữ nguyên cách tính Hybrid và nhân 1,2 cho phim có chung thể loại hoặc đạo diễn với phim đã đặt. |

Xem [công thức xếp hạng](BAO_CAO_HYBRID_RECOMMENDATION.md). Hai dòng Hybrid giúp tách riêng tác động của hệ số 1,2. So sánh này chưa đo toàn bộ tác động của việc sử dụng lịch sử đặt vé.

- **Precision** là số phim phù hợp trong K vị trí đầu chia cho K. **Recall** chia cùng số đó cho tổng số phim phù hợp của tài khoản. **HitRate** là tỷ lệ tài khoản tìm được ít nhất một phim phù hợp.
- **NDCG** ưu tiên phim được chấm cao và xuất hiện sớm. Phim đạt ngưỡng có giá trị `2^(điểm − ngưỡng + 1) − 1`, sau đó chia cho `log₂(vị trí + 1)`. Tổng giá trị được chuẩn hóa theo thứ tự lý tưởng.
- **MAP** là trung bình của AP trên các tài khoản. AP cộng Precision tại từng vị trí tìm đúng phim rồi chia cho số nhỏ hơn giữa K và số phim phù hợp.
- **Đủ K** là tỷ lệ danh sách có đủ K phim. **Bao phủ** là số mã phim khác nhau xuất hiện trong các danh sách của nhóm chia cho 4.855.

## 3. Kết quả

Các bảng giữ cách làm tròn của chương trình. Chênh lệch được tính trước khi làm tròn. Khoảng tin cậy 95% của chênh lệch NDCG được ước lượng bằng 10.000 lần lấy mẫu lại có hoàn lại theo tài khoản, với giá trị khởi tạo 42. ΔP tính bằng điểm phần trăm. Cột cuối đếm số tài khoản có NDCG tăng hoặc giảm.

### 3.1. Toàn bộ 88 tài khoản đủ điều kiện

| K | Phương pháp | Precision | Recall | NDCG | HitRate | MAP | Đủ K | Bao phủ |
|---:|---|---:|---:|---:|---:|---:|---:|---:|
| 3 | CB | 7.58% | 4.62% | 0.0660 | 20.45% | 0.0568 | 100.00% | 0.60% |
| 3 | CF | 7.95% | 3.77% | 0.0521 | 19.32% | 0.0461 | 100.00% | 2.00% |
| 3 | Hybrid | 7.58% | 3.64% | 0.0479 | 20.45% | 0.0461 | 100.00% | 1.52% |
| 3 | Hybrid + boost | 9.47% | 4.96% | 0.0637 | 26.14% | 0.0546 | 100.00% | 1.52% |
| 5 | CB | 5.23% | 5.21% | 0.0639 | 23.86% | 0.0423 | 100.00% | 0.95% |
| 5 | CF | 7.27% | 5.62% | 0.0625 | 26.14% | 0.0378 | 100.00% | 2.31% |
| 5 | Hybrid | 8.41% | 6.99% | 0.0688 | 35.23% | 0.0422 | 100.00% | 1.81% |
| 5 | Hybrid + boost | 9.55% | 8.18% | 0.0803 | 38.64% | 0.0494 | 100.00% | 1.85% |
| 10 | CB | 5.23% | 9.54% | 0.0835 | 39.77% | 0.0439 | 100.00% | 1.40% |
| 10 | CF | 8.18% | 13.87% | 0.1028 | 48.86% | 0.0434 | 100.00% | 2.60% |
| 10 | Hybrid | 8.64% | 14.22% | 0.1031 | 50.00% | 0.0483 | 100.00% | 2.31% |
| 10 | Hybrid + boost | 9.20% | 15.35% | 0.1154 | 53.41% | 0.0541 | 100.00% | 2.33% |
| 12 | CB | 4.83% | 10.51% | 0.0885 | 43.18% | 0.0450 | 100.00% | 1.61% |
| 12 | CF | 8.43% | 18.26% | 0.1214 | 57.95% | 0.0491 | 100.00% | 2.60% |
| 12 | Hybrid | 8.90% | 17.48% | 0.1219 | 56.82% | 0.0530 | 100.00% | 2.37% |
| 12 | Hybrid + boost | 9.47% | 18.59% | 0.1328 | 57.95% | 0.0594 | 100.00% | 2.41% |

| K | ΔP | ΔNDCG | Khoảng tin cậy 95% | Danh sách thay đổi | Tăng / giảm |
|---:|---:|---:|---:|---:|---:|
| 3 | +1.89 | +0.0159 | [+0.0044, +0.0307] | 14/88 | 6/0 |
| 5 | +1.14 | +0.0114 | [+0.0022, +0.0237] | 17/88 | 7/0 |
| 10 | +0.57 | +0.0123 | [+0.0039, +0.0237] | 23/88 | 11/0 |
| 12 | +0.57 | +0.0109 | [+0.0036, +0.0195] | 24/88 | 14/1 |

### 3.2. 44 tài khoản có vé trước mốc

| K | Phương pháp | Precision | Recall | NDCG | HitRate | MAP | Đủ K | Bao phủ |
|---:|---|---:|---:|---:|---:|---:|---:|---:|
| 3 | CB | 8.33% | 5.55% | 0.0903 | 22.73% | 0.0669 | 100.00% | 0.51% |
| 3 | CF | 4.55% | 1.58% | 0.0270 | 11.36% | 0.0189 | 100.00% | 1.44% |
| 3 | Hybrid | 5.30% | 2.39% | 0.0380 | 15.91% | 0.0265 | 100.00% | 1.22% |
| 3 | Hybrid + boost | 9.09% | 5.03% | 0.0697 | 27.27% | 0.0436 | 100.00% | 1.24% |
| 5 | CB | 5.45% | 5.84% | 0.0830 | 25.00% | 0.0496 | 100.00% | 0.87% |
| 5 | CF | 5.45% | 3.87% | 0.0412 | 20.45% | 0.0201 | 100.00% | 1.87% |
| 5 | Hybrid | 7.27% | 5.87% | 0.0573 | 34.09% | 0.0273 | 100.00% | 1.52% |
| 5 | Hybrid + boost | 9.55% | 8.24% | 0.0802 | 40.91% | 0.0417 | 100.00% | 1.59% |
| 10 | CB | 4.09% | 7.51% | 0.0934 | 31.82% | 0.0471 | 100.00% | 1.30% |
| 10 | CF | 7.73% | 12.21% | 0.0827 | 45.45% | 0.0304 | 100.00% | 2.37% |
| 10 | Hybrid | 7.05% | 11.33% | 0.0832 | 45.45% | 0.0327 | 100.00% | 2.18% |
| 10 | Hybrid + boost | 8.18% | 13.60% | 0.1078 | 52.27% | 0.0442 | 100.00% | 2.25% |
| 12 | CB | 3.79% | 8.34% | 0.0969 | 34.09% | 0.0479 | 100.00% | 1.50% |
| 12 | CF | 7.95% | 15.52% | 0.0997 | 52.27% | 0.0354 | 100.00% | 2.43% |
| 12 | Hybrid | 7.58% | 14.70% | 0.1038 | 54.55% | 0.0369 | 100.00% | 2.27% |
| 12 | Hybrid + boost | 8.71% | 16.91% | 0.1256 | 56.82% | 0.0498 | 100.00% | 2.29% |

| K | ΔP | ΔNDCG | Khoảng tin cậy 95% | Danh sách thay đổi | Tăng / giảm |
|---:|---:|---:|---:|---:|---:|
| 3 | +3.79 | +0.0317 | [+0.0088, +0.0596] | 14/44 | 6/0 |
| 5 | +2.27 | +0.0229 | [+0.0050, +0.0464] | 17/44 | 7/0 |
| 10 | +1.14 | +0.0246 | [+0.0083, +0.0468] | 23/44 | 11/0 |
| 12 | +1.14 | +0.0217 | [+0.0075, +0.0379] | 24/44 | 14/1 |

### 3.3. 44 tài khoản chưa có vé trước mốc

| K | Phương pháp | Precision | Recall | NDCG | HitRate | MAP | Đủ K | Bao phủ |
|---:|---|---:|---:|---:|---:|---:|---:|---:|
| 3 | CB | 6.82% | 3.69% | 0.0418 | 18.18% | 0.0467 | 100.00% | 0.47% |
| 3 | CF | 11.36% | 5.97% | 0.0772 | 27.27% | 0.0732 | 100.00% | 1.50% |
| 3 | Hybrid | 9.85% | 4.89% | 0.0578 | 25.00% | 0.0657 | 100.00% | 1.22% |
| 3 | Hybrid + boost | 9.85% | 4.89% | 0.0578 | 25.00% | 0.0657 | 100.00% | 1.22% |
| 5 | CB | 5.00% | 4.59% | 0.0447 | 22.73% | 0.0349 | 100.00% | 0.76% |
| 5 | CF | 9.09% | 7.36% | 0.0837 | 31.82% | 0.0556 | 100.00% | 2.02% |
| 5 | Hybrid | 9.55% | 8.11% | 0.0803 | 36.36% | 0.0570 | 100.00% | 1.57% |
| 5 | Hybrid + boost | 9.55% | 8.11% | 0.0803 | 36.36% | 0.0570 | 100.00% | 1.57% |
| 10 | CB | 6.36% | 11.58% | 0.0736 | 47.73% | 0.0406 | 100.00% | 1.17% |
| 10 | CF | 8.64% | 15.53% | 0.1230 | 52.27% | 0.0564 | 100.00% | 2.53% |
| 10 | Hybrid | 10.23% | 17.10% | 0.1229 | 54.55% | 0.0639 | 100.00% | 2.10% |
| 10 | Hybrid + boost | 10.23% | 17.10% | 0.1229 | 54.55% | 0.0639 | 100.00% | 2.10% |
| 12 | CB | 5.87% | 12.68% | 0.0801 | 52.27% | 0.0420 | 100.00% | 1.38% |
| 12 | CF | 8.90% | 20.99% | 0.1431 | 63.64% | 0.0628 | 100.00% | 2.57% |
| 12 | Hybrid | 10.23% | 20.27% | 0.1400 | 59.09% | 0.0691 | 100.00% | 2.22% |
| 12 | Hybrid + boost | 10.23% | 20.27% | 0.1400 | 59.09% | 0.0691 | 100.00% | 2.22% |

| K | ΔP | ΔNDCG | Khoảng tin cậy 95% | Danh sách thay đổi | Tăng / giảm |
|---:|---:|---:|---:|---:|---:|
| 3 | +0.00 | +0.0000 | [+0.0000, +0.0000] | 0/44 | 0/0 |
| 5 | +0.00 | +0.0000 | [+0.0000, +0.0000] | 0/44 | 0/0 |
| 10 | +0.00 | +0.0000 | [+0.0000, +0.0000] | 0/44 | 0/0 |
| 12 | +0.00 | +0.0000 | [+0.0000, +0.0000] | 0/44 | 0/0 |

## 4. Diễn giải và giới hạn

Ở K = 12, khi bật hệ số ưu tiên, Precision tăng từ 8,90% lên 9,47% và NDCG tăng từ 0,1219 lên 0,1328. Số tài khoản nhận được ít nhất một phim phù hợp tăng từ 50 lên 51 trên 88. Trong 24 danh sách thay đổi, 14 có NDCG tăng, 1 giảm và 9 giữ nguyên.

Thay đổi tập trung ở nhóm đã đặt vé. NDCG@12 của nhóm này tăng từ 0,1038 lên 0,1256. Ở nhóm chưa có vé, cả hai cấu hình Hybrid đạt 0,1400, thấp hơn CF (0,1431). Kết quả phụ thuộc vào nhóm tài khoản mẫu, chỉ mục và mốc chia dữ liệu. Không thể suy ra tỷ lệ hài lòng của người dùng thực tế từ Precision.

## 5. Tái lập

Xem [hướng dẫn chạy toàn bộ Chương 6 và Phụ lục C](../evaluation/README.md) để chọn bộ dữ liệu, kiểm tra ví dụ đặt vé và đối chiếu kết quả với báo cáo.

Từ thư mục gốc, dùng môi trường Python có các thư viện của [Recommendation Service](../recommend-service/requirements.txt) và ba tệp `movies_metadata.pkl`, `movie_vectors.npy`, `faiss_index.bin` tương ứng.

```powershell
$env:EMBEDDINGS_DIR = (Resolve-Path movie-data-prep/embeddings).Path
python evaluation/evaluate_recsys_benchmark.py --dump data.sql --first-user-id 1 --users 100 --train-ratio 0.8 --threshold 7
```

Với chế độ MySQL, cần cài thêm `PyMySQL`. Có thể thay `--dump data.sql` bằng `--mysql` để đọc cơ sở dữ liệu đã cấu hình qua `BENCHMARK_DB_HOST`, `BENCHMARK_DB_PORT`, `BENCHMARK_DB_USER`, `BENCHMARK_DB_PASSWORD`, `BENCHMARK_RATINGS_SCHEMA` và `BENCHMARK_TICKETS_SCHEMA`. Nếu dữ liệu thay đổi, cần ghi lại số tài khoản đủ điều kiện và số phim trong chỉ mục trước khi so sánh.
