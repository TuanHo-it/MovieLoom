# Đánh giá hệ gợi ý MovieLoom

Các chương trình trong thư mục này dùng mã xếp hạng của [Recommendation Service](../recommend-service/) để tái lập các phép đo ở Chương 6 và Phụ lục C. Mặc định, chương trình đọc `data.sql` và `movie-data-prep/embeddings` trên máy. Không cần khởi động MySQL, Redis, các API hoặc Gemini. Chương trình không tạo tài khoản, ghi đơn vé hay cập nhật chỉ mục.

## Chạy từ thư mục gốc

Các lệnh sau dùng PowerShell. Dùng Python 3.11 hoặc 3.12 với môi trường ảo. Chỉ nạp tệp `.pkl` từ nguồn tin cậy.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r recommend-service/requirements.txt
$env:EMBEDDINGS_DIR = (Resolve-Path movie-data-prep/embeddings).Path
.\.venv\Scripts\python.exe -X utf8 evaluation/run_all.py
```

Nếu đã kích hoạt môi trường có đủ thư viện, chỉ cần `python -X utf8 evaluation/run_all.py`. Để lưu kết quả, thêm `2>&1 | Tee-Object -FilePath ket-qua.txt` sau lệnh. Chương trình chạy từng bước trong tiến trình riêng, liệt kê bước gặp lỗi và trả mã thoát khác 0 nếu có lỗi. Mã 0 cho biết các bước chạy thành công và vượt qua kiểm tra nội bộ. Muốn so khớp số liệu với báo cáo, dùng bảng đối chiếu bên dưới.

### Chạy bằng Docker

Nếu đã có image `movieloom-recommend-service:latest`, có thể dùng trực tiếp lệnh sau. Khi chưa có image, dựng bằng `docker build -t movieloom-recommend-service:latest recommend-service`. Mã đánh giá và mã xếp hạng được lấy từ thư mục dự án hiện tại.

```powershell
docker run --rm --network none --read-only `
  -e OPENBLAS_NUM_THREADS=1 -e EMBEDDINGS_DIR=/app/movie-data-prep/embeddings `
  -v "${PWD}/data.sql:/app/data.sql:ro" `
  -v "${PWD}/evaluation:/app/evaluation:ro" `
  -v "${PWD}/scripts/verify_movie_consistency.py:/app/scripts/verify_movie_consistency.py:ro" `
  -v "${PWD}/recommend-service:/app/recommend-service:ro" `
  -v "${PWD}/movie-data-prep/embeddings:/app/movie-data-prep/embeddings:ro" `
  -w /app --entrypoint python movieloom-recommend-service:latest -B evaluation/run_all.py
```

## Chạy từng phép đo

Dùng trình thông dịch Python của môi trường đã cài thư viện. Các lệnh bên dưới giả định đang ở thư mục gốc và `EMBEDDINGS_DIR` trỏ tới đúng bộ dữ liệu.

| Nội dung | Lệnh |
|---|---|
| Bảng 6.1–6.3, bốn phương pháp và tác động của hệ số ưu tiên | `python evaluation/evaluate_recsys_benchmark.py --dump data.sql --users 100` |
| Bảng 6.4–6.5, phim tương tự và năm hồ sơ sở thích | `python evaluation/evaluate_content_based.py` |
| Bảng 6.6, thay đổi thứ hạng khi xác nhận vé | `python evaluation/evaluate_booking.py --dump data.sql` |
| C.1, đối chiếu mã phim, vị trí véc-tơ và FAISS | `python scripts/verify_movie_consistency.py --dump data.sql --embeddings movie-data-prep/embeddings` |
| C.2 và C.4, phân bố cosin và hai danh sách xếp hạng | `python evaluation/evaluate_similarity.py` |
| C.3, thời gian tìm 12 phim tương tự | `python evaluation/evaluate_performance.py` |

### Bảng 6.1–6.3

Chương trình lấy các tài khoản 1–100 và đơn `CONFIRMED` có mã bắt đầu bằng `BK_BENCHMARK_`. Chương trình chia dữ liệu theo một mốc thời gian chung ở tỷ lệ 80%, rồi dùng ngưỡng 7/10 để xác định phim phù hợp. Các giá trị K là 3, 5, 10 và 12. Hai cấu hình Hybrid chỉ khác nhau ở việc áp dụng hệ số ưu tiên 1,20. Khoảng tin cậy của chênh lệch NDCG được tính bằng 10.000 lần lấy mẫu lại theo người dùng với giá trị khởi tạo 42.

Có thể thay `--dump data.sql` bằng `--mysql` sau khi cài thêm `PyMySQL` và cấu hình các biến `BENCHMARK_DB_*`. Chế độ này chỉ áp dụng cho `evaluate_recsys_benchmark.py`. Xem [bảng kết quả và cách tính](../docs/BAO_CAO_BENCHMARK_RECSYS_100_USER.md).

### Bảng 6.4–6.6

- Bảng 6.4 chọn ba phim gần nhất theo cosin, loại chính phim nguồn. Bảng 6.5 dùng `compute_content_based_scores` với các lượt chấm và vé của Toy Story và The Dark Knight.
- Bảng 6.6 phát lại lịch sử của một tài khoản mới trong bộ nhớ. Chương trình đọc toàn bộ điểm của 100 tài khoản mẫu, thêm một tài khoản thử, chấm Interstellar 5 điểm rồi sửa thành 8. Đơn xem 2001: A Space Odyssey chỉ được tính khi chuyển sang `CONFIRMED`. Chương trình lấy 17 ứng viên, giữ các mã có trong danh mục SQL rồi chọn tối đa 12 phim.
- Phép phát lại kiểm tra thay đổi thứ hạng trong Recommendation Service. Quy trình tạo đơn, ghi cơ sở dữ liệu và xử lý IPN qua mạng thuộc lần kiểm thử tích hợp riêng. Để kiểm tra thêm thứ tự 12 phim ở từng trạng thái so với các phản hồi API đã lưu, truyền `--evidence` cho `evaluate_booking.py` hoặc `run_all.py`.

```powershell
python evaluation/evaluate_booking.py --evidence "D:\minh-chung\MovieLoom_Kiem_thu_tich_hop_v26.zip"
```

Thay đường dẫn ví dụ bằng vị trí tệp ZIP của nhóm. Tệp tùy chọn này nằm ngoài kho mã nguồn. Chương trình đọc `explore.json`, `race.json` và `replay.json` trực tiếp trong ZIP.

### Phụ lục C

- **C.1** kiểm tra mã trùng, mã thiếu, kích thước, giá trị véc-tơ và từng hàng trong FAISS. Ba tệp cần đi cùng nhau là `movies_metadata.pkl`, `movie_vectors.npy` và `faiss_index.bin`.
- **C.2** chuẩn hóa véc-tơ, tính cosin theo từng nhóm tối đa 256 phim nguồn, bỏ đường chéo và tìm phim gần nhất của mỗi phim. Mỗi cặp gần nhất hai chiều chỉ được đếm một lần.
- **C.3** nạp dữ liệu và chạy khởi động một lần, sau đó đo 32 lần gọi `recommend_similar_movies` bằng `perf_counter_ns` với K = 12, tắt bước chọn trước bằng FAISS. Phép đo không tính thời gian đọc tệp, gọi mạng hoặc hiển thị.
- **C.4** đối chiếu 12 phim gần nhất theo cosin với 12 phim do hàm xếp hạng kết hợp cosin, điểm Bayes và độ phổ biến trả về. Mỗi danh sách phải đủ 12 mã khác nhau và không có phim nguồn.

C.3 và C.4 mặc định giữ **cùng 32 mã phim nguồn** từ các vị trí cách đều trên chỉ mục 4.850 phim trong báo cáo. Toàn bộ phim trong chỉ mục đang nạp đều được xét làm ứng viên. Thêm `--evenly-spaced` vào từng lệnh nếu muốn chọn lại 32 vị trí theo kích thước danh mục mới. Khi đổi mẫu, kết quả có thể khác dù giữ nguyên thuật toán.

## Đối chiếu với bản báo cáo đã nộp

| Chỉ tiêu | Báo cáo | Dữ liệu Git `ad3e044` | Dữ liệu Git `71f4a70` |
|---|---:|---:|---:|
| Số phim trong chỉ mục | 4.850 | 4.850 | 4.855 |
| Mã phim có cả trong SQL và chỉ mục | 4.817 | 4.817 | 4.855 |
| Mã chỉ có trong chỉ mục | 33 | 33 | 0 |
| Lượt chấm trước và sau mốc chia | 2.472 / 620 | 2.472 / 620 | 2.472 / 620 |
| Tài khoản đủ điều kiện | 88 | 88 | 88 |
| NDCG@12 trước và sau ưu tiên | 0,1219 → 0,1328 | 0,1219 → 0,1328 | 0,1219 → 0,1328 |
| Tài khoản tìm được ít nhất một phim phù hợp ở K = 12 | 50 → 51 | 50 → 51 | 50 → 51 |
| Trung vị độ tương đồng lớn nhất | 0,7701 | 0,7701 | 0,7700 |
| Phim đứng đầu ít nhất một lần | 2.325 | 2.325 | 2.329 |
| Cặp gần nhất hai chiều | 617 | 617 | 618 |
| Số vị trí trùng ở C.4 | 171/384 | 171/384 | 171/384 |
| Danh sách cùng hạng nhất ở C.4 | 15/32 | 15/32 | 15/32 |
| Trung vị thời gian xử lý C.3 trên Windows | 100,24 ms | 100,34 ms | 85,95 ms |
| P95 thời gian xử lý C.3 trên Windows | 125,78 ms | 124,71 ms | 116,35 ms |

Các số đo thời gian chạy lại dùng Python 3.12.14 trên Windows, NumPy 2.3.5 và `OPENBLAS_NUM_THREADS=1`. Đây là kết quả của một lần đo cho mỗi bộ dữ liệu. Thời gian phụ thuộc máy, tải hệ thống và thư viện toán học, nên không dùng các giá trị này làm ngưỡng kiểm thử.

Cả hai lần chạy đều khớp 80 giá trị Precision, Recall, NDCG, Hit Rate và MAP của Bảng 6.1–6.2 ở độ chính xác trình bày, cùng các mức thay đổi trong Bảng 6.3. Bảng 6.4 và hai phim đầu của từng trường hợp ở Bảng 6.5 giữ nguyên tên và điểm. Số ứng viên ở Bảng 6.5 tăng 5 với bộ mới. Kết quả Bảng 6.6 khớp thứ hạng đã nộp và cả bốn danh sách phản hồi API trong ZIP.

### Chạy với dữ liệu lịch sử

Nếu có lịch sử Git chứa `ad3e044`, có thể trích riêng dữ liệu vào thư mục tạm để giữ nguyên mã nguồn và danh mục hiện tại. Chạy từ thư mục gốc bằng PowerShell trong môi trường Python đã cài thư viện.

```powershell
$sample = Join-Path ([System.IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $sample | Out-Null
$archive = Join-Path $sample 'dataset.zip'
git archive --format=zip --output=$archive ad3e044 data.sql movie-data-prep/embeddings
Expand-Archive -LiteralPath $archive -DestinationPath $sample
$previous = $env:EMBEDDINGS_DIR
try {
    $env:EMBEDDINGS_DIR = Join-Path $sample 'movie-data-prep/embeddings'
    python -X utf8 evaluation/run_all.py --dump (Join-Path $sample 'data.sql')
} finally {
    $env:EMBEDDINGS_DIR = $previous
}
```

**Lưu ý về mã thoát của bộ cũ.** Trình kiểm tra C.1 yêu cầu danh mục SQL và chỉ mục khớp nhau. Với bộ `ad3e044`, bước này báo `FAILED` vì 33 phim chỉ có trong chỉ mục, đúng với hiện trạng đã mô tả ở C.1. Vì vậy `run_all.py` trả mã 1 trên bộ cũ dù các phép xếp hạng đã chạy xong. Bộ `71f4a70` có đủ 4.855 mã ở cả hai nguồn và vượt qua kiểm tra này.
