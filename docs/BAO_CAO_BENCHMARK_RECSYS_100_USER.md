# Đánh giá hệ gợi ý MovieLoom trên MySQL

## Dữ liệu và cách đánh giá

Benchmark đọc trực tiếp MySQL của MovieLoom qua hai bảng `movieloom_interaction_db.movie_ratings` và `movieloom_ticket_db.bookings`. Dữ liệu gồm **3.094 lượt đánh giá của 100 người dùng**, **50 vé benchmark đã xác nhận** và **4.840 phim** từ bộ embedding của Recommend Service. Đây là cohort benchmark trên MySQL của dự án, gồm các lượt tương tác và đặt vé mô phỏng.

### Chia 80/20 theo một mốc thời gian chung

Script xếp các lượt đánh giá của cả 100 người dùng theo thời gian, rồi chọn một mốc ở khoảng 80% danh sách. Tỷ lệ 80/20 áp dụng cho **toàn bộ lượt đánh giá**. Vì tất cả dùng chung một mốc, tỷ lệ của từng người có thể khác nhau.

| Tập dữ liệu | Cách chia ở lần chạy MySQL | Dùng để làm gì |
|---|---|---|
| Train (~80%) | **2.475** lượt đánh giá trước **2026-06-29 01:00:00** | Xây hồ sơ sở thích và tính tương quan giữa các phim |
| Test (~20%) | **619** lượt đánh giá từ **2026-06-29 01:00:00** trở đi | Kiểm tra người dùng có đánh giá cao những phim được gợi ý hay không |

Ví dụ, khi giả lập gợi ý tại mốc 29/6, lượt chấm ngày 27/6 của người A có thể dùng để tính gợi ý cho người B. Lượt chấm ngày 1/7 của người A được đưa vào test. Điều này quan trọng với CF vì mô hình học từ đánh giá của nhiều người, nên mốc chung giúp mô phỏng đúng những gì hệ thống có thể biết tại thời điểm gợi ý.

Script tính thời điểm của một đánh giá theo mốc muộn hơn giữa lúc tạo và lúc cập nhật. Vé được tính theo mốc muộn hơn giữa lúc đặt và lúc thanh toán nếu có. Cả 50 vé benchmark đều có trước mốc chia tập.

### Vì sao 88 trong 100 người dùng được tính Top-K?

**100** là số người dùng có đánh giá trong bộ dữ liệu. **88** là số người có ít nhất một lượt đánh giá từ mốc chia tập trở đi, cho phép đối chiếu danh sách gợi ý với sở thích được ghi nhận sau mốc. **12 người còn lại** chỉ có đánh giá trước mốc. Đánh giá của họ vẫn nằm trong tập train và có thể giúp CF tính tương quan giữa các phim.

Để tính Top-K, mỗi người còn cần ít nhất một phim phù hợp trong test. Phim phù hợp có điểm từ **7/10**, thuộc danh mục embedding và chưa được người đó đặt vé trước mốc. Cả 88 người trong tập test đều có ít nhất một phim thỏa các điều kiện này, nên cả 88 được tính Top-K. Trong số đó, **44 người** có vé trước mốc và được dùng để xem riêng tác động của booking boost.

### Các biến thể xếp hạng

| Biến thể | Logic xếp hạng |
|---|---|
| CB | Dùng bộ xếp hạng Hybrid với trọng số CB 100% và tắt boost. Hồ sơ sở thích vẫn dùng đánh giá và vé lịch sử. |
| CF | Gọi trực tiếp Item-Based CF trên snapshot train. Chiều dài danh sách phụ thuộc vào số dự đoán có tín hiệu. |
| Hybrid | Dùng trọng số thích ứng, giới hạn Top-60 dự đoán của nhánh CF và fallback như API. Vé vẫn tham gia vào hồ sơ CB và danh sách loại trừ. |
| Hybrid + boost | Cùng đầu vào và bộ xếp hạng với Hybrid. Phim cùng thể loại hoặc đạo diễn với phim đã đặt vé được nhân 1,20 điểm. |

## Cách tính điểm Top-K

`K` là số vị trí đầu danh sách được chấm. Ví dụ, `@3` xét ba phim đầu và `@12` xét 12 phim đầu. Điểm do mô hình tạo dùng để **xếp thứ tự gợi ý**. Điểm người dùng chấm trong tập test dùng để **xác định phim phù hợp**. Một lượt gợi ý *trúng* khi phim xuất hiện trong K vị trí đầu và thuộc tập phim phù hợp của chính người đó.

### Ví dụ với một người dùng ở Top-3

Giả sử trong tập test, người dùng chấm A **9/10**, B **8/10**, C và D **7/10**. Cả bốn phim đều đủ điều kiện được tính là phù hợp. Danh sách gợi ý là **A → X → B**, trong đó X nằm ngoài tập phim phù hợp. Hệ thống trúng 2 phim là A và B, còn C và D nằm ngoài ba gợi ý đầu.

| Vị trí | Phim gợi ý | Có trúng không? | Số phim trúng tính đến vị trí này |
|---:|---|---|---:|
| 1 | A | Có | 1 |
| 2 | X | Không | 1 |
| 3 | B | Có | 2 |

### Precision và Recall

- **Precision@K** trả lời câu hỏi *Trong K vị trí gợi ý, bao nhiêu vị trí chứa phim phù hợp?* Công thức là `số phim trúng / K`. Ví dụ có 2 phim trúng trong 3 vị trí nên **Precision@3 = 2/3 = 66,67%**. Benchmark vẫn chia cho K nếu mô hình trả về ít hơn K phim. Các vị trí còn thiếu được tính như vị trí không trúng.
- **Recall@K** trả lời câu hỏi *Trong số phim phù hợp của người dùng ở tập test, mô hình tìm được bao nhiêu phim?* Công thức là `số phim trúng / tổng số phim phù hợp trong test`. Ví dụ tìm được A và B trong 4 phim phù hợp nên **Recall@3 = 2/4 = 50%**.

### NDCG

NDCG đo xem các phim phù hợp có được đưa lên đầu danh sách hay không, đồng thời ưu tiên phim được người dùng chấm cao hơn. Benchmark đổi điểm test `r` thành **điểm đóng góp** theo công thức `2^(r − 7 + 1) − 1`. Phim ngoài tập phù hợp có điểm đóng góp bằng 0.

| Điểm test của phim phù hợp | 7/10 | 8/10 | 9/10 | 10/10 |
|---|---:|---:|---:|---:|
| Điểm đóng góp trước khi xét vị trí | 1 | 3 | 7 | 15 |

1. **Tính DCG cho danh sách thực tế.** Chia điểm đóng góp của từng phim cho `log₂(vị trí + 1)` rồi cộng lại. Vị trí 1 chia cho 1, vị trí 2 chia cho khoảng 1,585 và vị trí 3 chia cho 2. Với `A → X → B`, ta có `7/1 + 0/1,585 + 3/2 = 8,5`.
2. **Tính IDCG cho danh sách lý tưởng.** Sắp xếp các phim phù hợp theo điểm test giảm dần rồi lấy K phim đầu. Ở đây, danh sách lý tưởng là `A → B → C`, với `IDCG@3 = 7/log₂(2) + 3/log₂(3) + 1/log₂(4) ≈ 9,3928`. C và D cùng được chấm 7/10 nên có thể dùng phim nào ở vị trí 3.
3. **Chuẩn hóa theo thứ tự lý tưởng.** `NDCG@K = DCG@K / IDCG@K`. Kết quả ví dụ là **8,5 / 9,3928 ≈ 0,9049**. Giá trị **1** tương ứng với thứ tự lý tưởng. Nếu đổi chỗ X và B, số phim trúng vẫn là 2 nhưng NDCG tăng vì B lên vị trí 2.

### Hit Rate, AP và MAP

- **Hit@K** bằng **1** nếu người dùng nhận được ít nhất một phim phù hợp trong K vị trí đầu, bằng **0** nếu không có phim nào trúng. Ví dụ có A và B nên **Hit@3 = 1**. Khi gộp nhiều người, **Hit Rate@K** là `số người có ít nhất một phim trúng / số người được chấm`.
- **AP@K (Average Precision)** đo thêm vị trí của từng phim trúng. Tại mỗi vị trí có phim trúng, tính `số phim trúng đến vị trí đó / vị trí`. A ở vị trí 1 đóng góp `1/1`, B ở vị trí 3 đóng góp `2/3`, còn vị trí 2 không đóng góp. Benchmark lấy tổng chia cho `min(K, tổng số phim phù hợp trong test)`. Ví dụ **AP@3 = (1/1 + 2/3) / min(3, 4) = 0,5556**. Phim phù hợp bị bỏ sót trong Top-K không đóng góp vào tử số.
- **MAP@K (Mean Average Precision)** là trung bình AP@K của tất cả người dùng được chấm. Trong ví dụ giả lập có thêm người thứ hai đủ điều kiện nhưng cả ba gợi ý đều trượt, AP@3 của họ bằng 0. Khi đó **MAP@3 = (0,5556 + 0)/2 ≈ 0,2778** và **Hit Rate@3 = (1 + 0)/2 = 50%**.

### Cách đọc số trong bảng kết quả

Script tính từng chỉ số riêng cho từng người rồi lấy trung bình trên **88 người**. Vì mỗi người có thể có số phim phù hợp khác nhau, Recall trong bảng là **trung bình tỷ lệ thu hồi của từng người**. Một người có nhiều lượt đánh giá trong test vẫn có cùng trọng số với một người có ít lượt đánh giá hơn.

- **Precision@12 = 9,09%** của Hybrid + boost đọc là khoảng **1,09 phim phù hợp trên 12 vị trí** cho mỗi người, tính trung bình.
- **Recall@12 = 17,88%** đọc là trung bình hệ thống tìm được **17,88% số phim phù hợp** của mỗi người trong tập test.
- **NDCG@12 = 0,1273** là trung bình điểm thứ tự đã chuẩn hóa theo danh sách lý tưởng của từng người.
- **Hit Rate@12 = 56,82%** tương ứng **50/88 người** nhận được ít nhất một phim phù hợp.
- **MAP@12 = 0,0586** là trung bình AP@12, có tính đến vị trí các phim trúng trong danh sách của mỗi người.

Kết quả in từ script còn có **Full-K**, là tỷ lệ người nhận đủ K phim, và **Coverage**, là số phim khác nhau trong Top-K của cả nhóm chia cho **4.840 phim** trong kho embedding.

## Kết quả trên 88 người dùng

| K | Mô hình | Precision@K | Recall@K | NDCG@K | Hit Rate@K | MAP@K |
|--:|---|--:|--:|--:|--:|--:|
| 3 | CB | 7,58% | 4,62% | **0,0660** | 20,45% | 0,0568 |
| 3 | CF | 7,95% | 3,77% | 0,0521 | 19,32% | 0,0461 |
| 3 | Hybrid | 7,58% | 3,64% | 0,0479 | 20,45% | 0,0461 |
| 3 | Hybrid + boost | 9,09% | 4,82% | 0,0620 | 25,00% | 0,0533 |
| 5 | CB | 5,23% | 5,21% | 0,0639 | 23,86% | 0,0423 |
| 5 | CF | 7,50% | 5,76% | 0,0644 | 27,27% | 0,0387 |
| 5 | Hybrid | 8,41% | 6,99% | 0,0692 | 35,23% | 0,0423 |
| 5 | Hybrid + boost | 9,55% | 8,18% | **0,0805** | 38,64% | 0,0494 |
| 10 | CB | 5,23% | 9,54% | 0,0835 | 39,77% | 0,0439 |
| 10 | CF | 8,07% | 13,68% | 0,1012 | 48,86% | 0,0434 |
| 10 | Hybrid | 8,98% | 14,88% | 0,1078 | 51,14% | 0,0498 |
| 10 | Hybrid + boost | 9,43% | 15,89% | **0,1188** | 54,55% | 0,0551 |
| 12 | CB | 4,83% | 10,51% | 0,0885 | 43,18% | 0,0450 |
| 12 | CF | 8,33% | 18,49% | 0,1208 | 56,82% | 0,0498 |
| 12 | Hybrid | 8,81% | 17,36% | 0,1204 | 57,95% | 0,0531 |
| 12 | Hybrid + boost | 9,09% | 17,88% | **0,1273** | 56,82% | 0,0586 |

## Tác động riêng của booking boost

Chênh lệch được tính trên từng cặp kết quả của cùng người dùng. Khoảng tin cậy 95% của ΔNDCG sử dụng 10.000 mẫu bootstrap theo người dùng với seed 42.

| K | ΔPrecision trên 88 người dùng | ΔNDCG trên 88 người dùng | ΔNDCG trên 44 người có vé | Số người có vé đổi danh sách hoặc thứ tự Top-K |
|--:|--:|--:|--:|--:|
| 3 | +1,52 điểm % | +0,0141 [0,0030 đến 0,0286] | +0,0283 [0,0061 đến 0,0558] | 16/44 |
| 5 | +1,14 điểm % | +0,0112 [0,0021 đến 0,0235] | +0,0225 [0,0048 đến 0,0458] | 18/44 |
| 10 | +0,45 điểm % | +0,0110 [0,0030 đến 0,0220] | +0,0220 [0,0065 đến 0,0439] | 23/44 |
| 12 | +0,28 điểm % | +0,0069 [0,0011 đến 0,0143] | +0,0138 [0,0021 đến 0,0278] | 24/44 |

Ở **Top-12** đang dùng trên trang chủ, boost nâng NDCG từ **0,1204 lên 0,1273**, tăng **0,0069** (khoảng **5,7%**). Precision tăng từ **8,81% lên 9,09%**. Hit Rate giảm từ **57,95% xuống 56,82%**, tương ứng từ 51 xuống 50 người có ít nhất một phim phù hợp trong Top-12. Trong 44 người có vé, NDCG@12 tăng ở 12 người, giảm ở 1 người và bằng nhau ở 31 người.

Hybrid + boost đạt NDCG cao nhất ở Top-5, Top-10 và Top-12. CB có NDCG@3 cao nhất, trong khi Hybrid + boost có Precision@3 cao nhất. Hai cấu hình Hybrid có cùng kết quả ở nhóm 44 người không có vé trước mốc.

Đây là kết quả xếp hạng offline trên một mốc chia train/test và một danh mục phim dùng chung. Khoảng tin cậy phản ánh độ biến động giữa những người dùng trong benchmark. Tác động lên tỷ lệ đặt vé của khách hàng cần được đo trên sản phẩm.

## Chạy lại trên MySQL

Từ thư mục gốc repo, dùng Python đã cài các thư viện trong `recommend-service/requirements.txt` và `pymysql`. Cấu hình `BENCHMARK_DB_USER` và `BENCHMARK_DB_PASSWORD` theo tài khoản MySQL có quyền đọc. Cổng host mặc định của Docker Compose là `3307`.

```powershell
$env:BENCHMARK_DB_HOST = "127.0.0.1"
$env:BENCHMARK_DB_PORT = "3307"
python evaluate_recsys_benchmark.py --mysql --users 100
```

Schema mặc định là `movieloom_interaction_db` và `movieloom_ticket_db`. Có thể dùng `BENCHMARK_RATINGS_SCHEMA` và `BENCHMARK_TICKETS_SCHEMA` để chọn schema khác. Tham số mặc định chọn ID người dùng 1–100 và vé `BK_BENCHMARK_*` có trạng thái `CONFIRMED`.
