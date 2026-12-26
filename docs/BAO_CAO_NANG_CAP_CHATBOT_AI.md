# Trợ lý hội thoại MovieLoom

Trợ lý giúp người xem tìm phim theo yêu cầu, tra cứu thông tin và so sánh phim trong danh mục. AI Service kết hợp tìm kiếm theo ngữ nghĩa với tìm kiếm theo từ khóa trước khi tạo câu trả lời. Quy trình này độc lập với [hàng gợi ý cá nhân trên trang chủ](BAO_CAO_HYBRID_RECOMMENDATION.md) và [kiểm duyệt nhận xét](BAO_CAO_DANH_GIA_VAN_BAN.md).

## 1. Từ câu hỏi đến AI Service

1. [ChatBot.jsx](../frontend-web/src/components/ChatBot.jsx) gửi `POST /api/v1/recommendation/chat` qua API Gateway, kèm nội dung câu hỏi, lịch sử chưa tóm tắt và bản tóm tắt trước đó nếu có. Giao diện đề nghị 3 phim qua `topK`.
2. [RecommendationController](../movie-service/src/main/java/com/moviestream/movie_service/controller/RecommendationController.java) thuộc Movie Service tiếp nhận yêu cầu. Nếu xác định được thành viên, dịch vụ lấy tối đa 50 tương tác qua `GET /internal/users/{id}/profile?limit=50` và kết hợp với lịch sử trong yêu cầu.
3. Movie Service chuyển dữ liệu sang dạng AI Service sử dụng, chẳng hạn `topK` thành `top_k`, rồi gửi `POST /api/v1/recommend`. Nếu bên gọi bỏ qua `topK`, Movie Service dùng 5. Nếu câu hỏi nêu số lượng cụ thể và hệ thống nhận diện được, nhánh gợi ý giới hạn số lượng đó trong khoảng 1–10.
4. [AI Service](../ai-service/main.py) phân tích câu hỏi, tìm phim khi cần và trả lời kèm dữ liệu phim, loại yêu cầu cùng thông tin để tiếp tục hội thoại.

Ví dụ, với câu hỏi “Gợi ý ba phim khoa học viễn tưởng sau năm 2015”, hệ thống cần nhận diện thể loại, số lượng và mốc năm. Nếu người xem hỏi tiếp “Phim thứ hai do ai đạo diễn?”, hệ thống cần đối chiếu vị trí với danh sách đã trả ở lượt trước.

## 2. Quản lý lịch sử hội thoại

Giao diện lưu phiên trong `sessionStorage` dưới khóa `movieloom_chatbot_session_v1`. Khi gửi yêu cầu, giao diện bỏ lời chào, tin báo lỗi và phần lịch sử đã được tóm tắt. [ContextManager](../ai-service/context_manager.py) chuẩn hóa lịch sử và giữ các tham chiếu đến phim.

| Thành phần | Giới hạn mặc định |
|---|---:|
| Số tin nhắn lưu cho giao diện, gồm lời chào | 40 |
| Số tin nhắn lịch sử gửi và tiếp nhận mỗi lần | 20 |
| Số tin nhắn gần nhất được giữ chi tiết khi tạo ngữ cảnh | 6 |
| Độ dài mỗi tin nhắn trong phần lịch sử | 500 ký tự |
| Độ dài bản tóm tắt | 1.000 ký tự |
| Số phim tham chiếu trong một lượt | 10 |

Các lượt cũ hơn có thể được gộp vào bản tóm tắt. Phần lịch sử này phục vụ câu hỏi nối tiếp. Hồ sơ tương tác của tài khoản được tải riêng, nên xóa phiên trò chuyện không đồng nghĩa với xóa lịch sử xem phim.

## 3. Xác định mục đích câu hỏi

Gemini 2.5 Flash hỗ trợ phân tích câu hỏi thành thông tin có cấu trúc. Nếu không dùng được kết quả từ Gemini, hệ thống có bộ quy tắc cục bộ để nhận diện yêu cầu.

| Chế độ | Ví dụ | Cách xử lý |
|---|---|---|
| `chat` | “Chào bạn” | Trả lời hội thoại, không bắt buộc cung cấp danh sách phim. |
| `recommend` | “Tìm phim giống Inception” | Tìm phim gần với yêu cầu, loại phim gốc khi tìm phim tương tự và xếp hạng ứng viên. |
| `movie_qa` | “Phim đầu tiên dài bao lâu?” | Xác định một phim từ câu hỏi hoặc lịch sử, rồi tra thông tin có sẵn. |
| `compare` | “So sánh hai phim vừa gợi ý” | Xác định tối đa ba phim, còn phụ thuộc `top_k` và số phim nhận diện được. |

Với câu hỏi về phim cụ thể, hệ thống ưu tiên dữ liệu của phim được nhắc đến. Với yêu cầu “phim khác”, hệ thống có thể loại các mã đã gợi ý trong ngữ cảnh.

## 4. Cá nhân hóa theo lịch sử tương tác

Movie Service và AI Service sử dụng hai cách tính trọng số cho hai mục đích riêng.

| Tương tác | Xác định thể loại yêu thích tại Movie Service | Véc-tơ sở thích tại AI Service |
|---|---:|---|
| `like` | 2 | Trọng số dương 1,0 |
| `watch` | 1 | Trọng số dương 0,6 |
| `dislike` | 0 | Đưa vào nhóm phim không thích |

Khi cần suy ra thể loại yêu thích, Movie Service lấy trọng số dương cao nhất của mỗi phim, cộng theo thể loại rồi chọn tối đa ba thể loại. AI Service áp dụng phương pháp Rocchio với các phim tra được véc-tơ. Hệ thống lấy trung bình có trọng số của nhóm tích cực, trừ 0,30 lần véc-tơ trung bình của nhóm không thích rồi chuẩn hóa nếu có thể.

- Với yêu cầu tìm phim tương tự và xác định được phim gốc, hệ thống kết hợp 60% véc-tơ phim gốc với 40% véc-tơ truy vấn.
- Khi áp dụng được hồ sơ sở thích, hệ thống kết hợp 70% véc-tơ truy vấn hiện tại với 30% véc-tơ hồ sơ.
- Phim trong lịch sử thường được loại khỏi tập ứng viên. Khi người xem hỏi đích danh một phim, hệ thống có thể giữ lại phim đó để trả lời.

## 5. Tìm phim và sắp xếp kết quả

### 5.1. Kết hợp ngữ nghĩa và từ khóa

FAISS tìm các phim gần với véc-tơ truy vấn. [rag_engine.py](../ai-service/rag_engine.py) bổ sung BM25 để tìm theo từ khóa với `k1 = 1,5` và `b = 0,75`. Thông thường hệ thống xét tối đa 250 kết quả mỗi nguồn. Khi có điều kiện như năm, ngôn ngữ, trạng thái sắp chiếu hoặc điểm tối thiểu, phạm vi tìm kiếm có thể mở rộng ra toàn bộ chỉ mục.

Hệ thống kết hợp **thứ hạng** hai danh sách bằng phương pháp Reciprocal Rank Fusion (RRF). Gọi r₁ và r₂ là thứ hạng bắt đầu từ 1. Một phim nhận `0,72 / (60 + r₁)` từ FAISS và `0,28 / (60 + r₂)` từ BM25. Nguồn không chứa phim đóng góp 0. Tổng được chuẩn hóa bằng giá trị tối đa lý thuyết 1/61.

Khi có kết quả từ khóa, độ phù hợp S bằng 70% điểm ngữ nghĩa cộng 30% điểm RRF đã chuẩn hóa. Khi không có kết quả từ khóa, S chỉ dùng điểm ngữ nghĩa.

### 5.2. Tính điểm theo loại yêu cầu

B là điểm đánh giá đã hiệu chỉnh, P là độ phổ biến chuẩn hóa và G bằng 1 nếu trùng thể loại yêu thích, bằng 0 trong các trường hợp còn lại. Các hệ số dưới đây áp dụng trong nhánh gợi ý.

| Yêu cầu | Điểm trước khi giới hạn ở 1 |
|---|---|
| Phim sắp chiếu | 0,70 × S + 0,30 × P |
| Tìm phim chất lượng cao nói chung, có hồ sơ | 0,25 × S + 0,45 × B + 0,20 × P + 0,10 × G |
| Tìm phim chất lượng cao nói chung, chưa có hồ sơ | 0,15 × S + 0,55 × B + 0,20 × P + 0,10 × G |
| Gợi ý thông thường | 0,50 × S + 0,25 × B + 0,15 × P + 0,10 × G, cộng 0,35 nếu khớp người được nhắc đến |

Hệ thống kiểm tra điều kiện lọc và có thể nới ngưỡng điểm khi chưa đủ kết quả. Để hạn chế danh sách gồm nhiều phim quá giống nhau, thuật toán MMR lần lượt ưu tiên phim có điểm phù hợp cao và ít trùng về nội dung với những phim đã chọn. Mức ưu tiên mặc định cho độ phù hợp là 0,70. Phim được hỏi đích danh có thể được đưa lên đầu.

## 6. Tạo câu trả lời và đánh giá

AI Service cung cấp thông tin phim đã truy xuất cho bước tạo câu trả lời. Khi không gọi được Gemini, hệ thống có thể tổng hợp câu trả lời cục bộ từ dữ liệu đã tìm thấy. Khả năng trả lời còn phụ thuộc vào việc nhận diện đúng tên phim và mức đầy đủ của thông tin phim.

[Tài liệu đánh giá](TIEU_CHI_DANH_GIA_CHATBOT_AI.md) trình bày riêng kết quả kiểm tra ý định, truy xuất, nội dung phản hồi và thời gian xử lý. Việc tìm thấy phim đúng không bảo đảm câu trả lời đã nêu đủ thông tin người xem cần.

## 7. Đồng bộ danh mục phim

Thao tác **Đồng bộ AI** gọi `POST /api/v1/recommendation/sync-ai`. Movie Service đọc danh mục trong MySQL và gửi dữ liệu đến `POST /api/v1/movies/sync` của AI Service. Danh mục đồng bộ có thể bao gồm phim sắp chiếu.

1. AI Service bỏ qua mã trùng trong cùng yêu cầu, tra mã đã có và tạo véc-tơ cho phim mới. Phim đã có được cập nhật thông tin và chỉ cần mã hóa lại khi nội dung dùng để tạo véc-tơ thay đổi.
2. Khi có thay đổi, AI Service lưu `movies_metadata.pkl`, `movie_vectors.npy` và `faiss_index.bin`. Trong [Docker Compose](../docker-compose.yml), AI Service có quyền ghi thư mục dùng chung, Recommendation Service chỉ đọc.
3. AI Service thông báo cho Recommendation Service qua `/api/v1/recommend/sync/reload`. Nếu thông báo thất bại, cần kiểm tra nhật ký và trạng thái nạp lại trước khi kết luận hai dịch vụ đang dùng cùng dữ liệu.

Số phim Movie Service gửi đi có thể lớn hơn số phim thực sự được thêm. Cần phân biệt `synced_movies` với `added_count` và `updated_count`. Việc đồng bộ chỉ mục không nhập lại `data.sql` hoặc thay đổi đơn vé.

### Kiểm tra sau khi đồng bộ

Với Docker Compose cục bộ và cổng mặc định, hai lệnh sau chỉ truy vấn tình trạng dịch vụ.

```powershell
Invoke-RestMethod -Uri 'http://localhost:8000/api/v1/health' |
    Select-Object status, movies_loaded, index_total
Invoke-RestMethod -Uri 'http://localhost:8001/api/v1/recommend/health' |
    Select-Object artifacts_loaded, total_movies, cf_cache_loaded
```

Đối chiếu `movies_loaded` và `index_total` của AI Service với `total_movies` của Recommendation Service. Trường `artifacts_loaded` cần có giá trị `true`. Số lượng bằng nhau chưa chứng minh từng véc-tơ giống nhau, nhất là khi chỉ sửa nội dung một phim. Nên đối chiếu thêm nhật ký nạp lại và thử tìm phim vừa cập nhật. Trường `cf_cache_loaded` phản ánh dữ liệu chấm điểm phục vụ lọc cộng tác.
