# Cách MovieLoom chọn và xếp hạng phim

MovieLoom giải quyết hai câu hỏi khác nhau. Trang chi tiết tìm phim giống bộ phim đang xem. Trang chủ dự đoán người dùng sẽ quan tâm đến phim nào dựa trên nội dung phim, điểm chấm của cộng đồng và vé đã xác nhận. [Trợ lý hội thoại](BAO_CAO_NANG_CAP_CHATBOT_AI.md) xử lý yêu cầu bằng ngôn ngữ tự nhiên theo một quy trình riêng.

## 1. Chuẩn bị dữ liệu phim

[prepare_data.py](../movie-data-prep/prepare_data.py) ghép dữ liệu phim TMDB với thông tin diễn viên và đoàn làm phim theo mã phim. Chương trình loại bản ghi thiếu tên hoặc mô tả cần thiết, rồi tổng hợp tên, tên gốc, ngôn ngữ, quốc gia, hãng sản xuất, thể loại, từ khóa, đạo diễn, diễn viên và nội dung phim.

Mô hình `paraphrase-multilingual-MiniLM-L12-v2` biểu diễn mỗi phim bằng một véc-tơ 384 chiều. Chương trình chuẩn hóa độ dài véc-tơ về 1 và xây dựng chỉ mục FAISS `IndexFlatIP`. Với hai véc-tơ đơn vị, tích vô hướng bằng độ tương đồng cosin.

| Tệp trong `movie-data-prep/embeddings` | Mục đích |
|---|---|
| `movies_metadata.pkl` | Tra cứu thông tin phim và ánh xạ mã phim với vị trí véc-tơ |
| `movie_vectors.npy` | Lưu ma trận véc-tơ phim |
| `faiss_index.bin` | Tìm các véc-tơ có tích vô hướng cao nhất với véc-tơ truy vấn |

Ba tệp phải cùng phiên bản và cùng thứ tự phim. Việc cập nhật `data.sql` không tự tạo lại các tệp này. Phim ngoài bộ CSV, kể cả phim sắp chiếu, có thể được bổ sung qua chức năng đồng bộ AI. Quyền đặt vé được kiểm tra riêng theo ngày phát hành.

### Hai đại lượng bổ trợ

- **Điểm đánh giá đã hiệu chỉnh B** giúp giảm ảnh hưởng của điểm cao khi phim có ít lượt bình chọn. Gọi R là điểm TMDB, v là số lượt bình chọn, C là trung bình điểm của danh mục và m là phân vị 70% của số lượt bình chọn. Khi chuẩn bị dữ liệu, `B = (v × R + m × C) / (10 × (v + m))`. Nếu mẫu số bằng 0, dùng R/10. Khi đọc thông tin phim, giá trị B bị thiếu hoặc không hợp lệ được thay bằng 0,5.
- **Độ phổ biến P** được tính bằng `ln(1 + p) / ln(1 + p_max)` với p là độ phổ biến của phim và p_max là mức cao nhất của danh mục. Phép biến đổi logarit giảm ảnh hưởng của các phim có độ phổ biến vượt trội.

Cả hai đại lượng được giới hạn trong đoạn [0, 1].

## 2. Gợi ý theo nội dung

[content_based.py](../recommend-service/content_based.py) sử dụng véc-tơ của phim đang mở khi tìm phim tương tự. Hàm mặc định tính độ tương đồng trên ma trận véc-tơ và loại chính phim đó. Tùy chọn lọc sơ bộ bằng FAISS mặc định tắt.

Khi cá nhân hóa, hệ thống thay véc-tơ phim gốc bằng véc-tơ sở thích. Hệ thống cộng các véc-tơ có sẵn theo trọng số dưới đây rồi chuẩn hóa tổng về độ dài 1 nếu tổng khác 0.

| Tín hiệu | Trọng số trong hồ sơ | Có tiếp tục gợi ý chính phim đó? |
|---|---:|---|
| Điểm chấm r từ 6 đến 10 | (r − 5) / 5 | Không |
| Điểm chấm dưới 6 | Không cộng vào hồ sơ | Không |
| Mỗi lần đặt vé đã xác nhận | 1,25 | Không |

Một phim có thể đóng góp cả điểm chấm và vé. Hệ thống loại tất cả các phim đã chấm hoặc đã đặt khỏi danh sách ứng viên cá nhân. Ngưỡng 6 để tạo hồ sơ khác với ngưỡng 7 dùng để xác định phim phù hợp trong bộ kiểm tra.

Gọi S là độ tương đồng cosin sau khi giới hạn trong đoạn [0, 1]. Điểm nội dung được tính như sau.

| Trường hợp | Điểm CB |
|---|---|
| Có véc-tơ phim gốc hoặc hồ sơ sở thích hợp lệ | 0,70 × S + 0,20 × B + 0,10 × P |
| Chưa lập được hồ sơ sở thích | 0,70 × B + 0,30 × P |

## 3. Dự đoán điểm người dùng có thể chấm

[collaborative.py](../recommend-service/collaborative.py) áp dụng lọc cộng tác theo phim. Hệ thống dự đoán số điểm mà một thành viên có thể chấm cho phim chưa xem theo các bước sau.

1. Với hai phim, tìm những thành viên đã chấm cả hai. Cần ít nhất hai người cùng chấm để tính độ tương đồng.
2. Trừ điểm trung bình riêng của mỗi thành viên khỏi điểm người đó chấm cho từng phim rồi tính cosin giữa hai dãy đã hiệu chỉnh. Cách này giảm ảnh hưởng của xu hướng chấm cao hoặc thấp ở từng người.
3. Với phim cần dự đoán, lấy các phim mà thành viên đã chấm và có độ tương đồng dương với phim đó. Tính trung bình có trọng số của **điểm chấm gốc**, với trọng số là độ tương đồng.
4. Giới hạn điểm dự đoán trong khoảng 1–10. Khi kết hợp, chuyển về thang [0, 1] theo `CF = (điểm dự đoán − 1) / 9`.

Khi có điểm cá nhân và trọng số cộng tác dương, [hybrid.py](../recommend-service/hybrid.py) lấy tối đa 60 dự đoán. Với phim chưa có dự đoán trong danh sách này, hệ thống dùng điểm trung bình của thành viên, mặc định 6,5 nếu không tra được. Khi chưa có điểm chấm, giá trị dự phòng là 6 và trọng số cộng tác mặc định bằng 0.

## 4. Kết hợp kết quả và ưu tiên theo vé

Điểm kết hợp `H = α × CB + (1 − α) × CF`. Nếu không truyền hệ số riêng, số phim đã chấm quyết định α.

| Số phim đã chấm | Trọng số nội dung α | Trọng số cộng tác |
|---|---:|---:|
| 0 | 1,00 | 0,00 |
| 1–4 | 0,70 | 0,30 |
| 5–14 | 0,50 | 0,50 |
| Từ 15 | 0,35 | 0,65 |

Khi bật ưu tiên theo vé, hệ thống nhân H với **1,2 đúng một lần** nếu phim có cùng đạo diễn hoặc có phần giao giữa các từ trong trường thể loại với phim đã đặt. Mã nguồn chuyển thể loại về chữ thường, thay dấu phẩy bằng khoảng trắng rồi tách từ. Vì vậy, một thể loại gồm nhiều từ có thể khớp một phần. Hệ số không cộng dồn theo số lần khớp.

Ví dụ, một thành viên đã chấm 6 phim. Với S = 0,8, B = 0,75 và P = 0,6, điểm CB là 0,77. Điểm dự đoán 8,2/10 cho CF = 0,8. Khi α = 0,5, H bằng 0,785. Nếu trùng đạo diễn, điểm xếp hạng cuối cùng là 0,942.

Danh sách được sắp xếp giảm dần theo `final_score` đã làm tròn bốn chữ số thập phân. Điểm sau khi nhân có thể lớn hơn 1. Trường `match_percentage` được giới hạn ở 100% và không biểu thị xác suất người dùng thích phim.

## 5. Từ API đến giao diện

[RecommendationController](../movie-service/src/main/java/com/moviestream/movie_service/controller/RecommendationController.java) xử lý yêu cầu từ giao diện. Recommendation Service nhận mã người dùng, dùng 0 cho khách và khai thác điểm chấm từ Interaction Service cùng lịch sử vé đã xác nhận từ Ticket Service khi có tài khoản.

| Nơi sử dụng | Yêu cầu đến Movie Service | Giới hạn topK |
|---|---|---|
| Trang chủ | `GET /api/v1/recommendation/hybrid?topK=12` | 1–50 |
| Trang chi tiết | `GET /api/v1/recommendation/similar/{movieId}?topK=12` | 1–100 |

[HybridRecommendationRow](../frontend-web/src/components/HybridRecommendationRow.jsx) sử dụng luồng sau khi tải gợi ý cho một thành viên.

```mermaid
sequenceDiagram
    participant M as Movie Service
    participant R as Recommendation Service
    participant I as Interaction Service
    participant U as Identity Service
    participant T as Ticket Service
    M->>R: GET /api/v1/recommend/hybrid/{user_id}?top_k=17
    R->>I: GET /internal/ratings/user/{id}
    I-->>R: Điểm chấm theo mã phim
    R->>U: GET /internal/users/{id}
    U-->>R: Thông tin đối chiếu tài khoản
    R->>T: GET /internal/bookings/confirmed-movies
    T-->>R: Mã phim có đơn đã xác nhận
    R->>R: Lập hồ sơ, loại phim đã tương tác và xếp hạng
    R-->>M: Tối đa 17 ứng viên
    M->>M: Đối chiếu với danh mục và lấy tối đa 12 phim
```

Ngoài điểm của người đang xem, lọc cộng tác cần dữ liệu chấm của những thành viên khác. [Recommendation Service](../recommend-service/main.py) định kỳ làm mới dữ liệu này sau mỗi 5 phút. [MovieRatingService](../interaction-service/src/main/java/com/moviestream/interaction_service/service/MovieRatingService.java) có thể yêu cầu làm mới sớm qua `POST /api/v1/cf/refresh` sau khi thay đổi điểm. Đây là dữ liệu chấm điểm, tách biệt với thao tác nạp lại véc-tơ phim.

Cả hai tuyến mặc định lấy 10 phim khi thiếu `topK`. Movie Service yêu cầu thêm tối đa 5 phim trong giới hạn của mỗi tuyến, loại mã trùng, đối chiếu với phim công khai trong MySQL rồi lấy đủ số lượng được yêu cầu nếu có thể. Ngày phát hành, trạng thái và số liệu bình chọn được đối chiếu với danh mục hiện tại. Số 12 là kích thước danh sách gợi ý trên giao diện.

Khi dịch vụ trả một danh sách rỗng hợp lệ, Movie Service giữ kết quả rỗng. Nếu không gọi được dịch vụ hoặc phản hồi thiếu danh sách cần thiết, luồng gợi ý kết hợp dùng nhóm phim phổ biến. Luồng tìm phim tương tự ưu tiên thể loại đầu tiên của phim gốc rồi dùng phim phổ biến khi thiếu ứng viên. Phim gốc không xuất hiện trong danh sách tương tự.

## 6. Phân biệt điểm xếp hạng với điểm trên giao diện

[MovieScore](../frontend-web/src/components/MovieScore.jsx) dùng điểm danh mục TMDB. [Trang chi tiết](../frontend-web/src/pages/MovieDetailPage.jsx) tính điểm tổng hợp theo công thức `(điểm TMDB × lượt TMDB + điểm trung bình thành viên × lượt chấm thành viên) / tổng số lượt`. Nếu chưa có lượt chấm, trang hiển thị “Chưa có”. Phim sắp chiếu hiển thị dấu gạch ngang ở vị trí này.

[Kết quả đánh giá trên 100 tài khoản](BAO_CAO_BENCHMARK_RECSYS_100_USER.md) đo khả năng đưa phim được người dùng chấm cao vào những vị trí đầu. Điểm trên giao diện và độ chính xác của danh sách là hai đại lượng khác nhau.
