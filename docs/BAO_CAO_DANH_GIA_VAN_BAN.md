# Báo cáo chức năng đánh giá văn bản của MovieLoom

## Chức năng trên trang phim

Khách truy cập có thể đọc các nhận xét **đã được duyệt**. Người dùng đã đăng nhập có thể viết, sửa hoặc xóa **một nhận xét cho mỗi phim**, với nội dung từ 1 đến 1.000 ký tự sau khi bỏ khoảng trắng ở hai đầu. Tác giả xem được nội dung và trạng thái của nhận xét mình đã gửi. Một thẻ nhận xét công khai hiển thị tên tác giả, thời gian, điểm chấm nếu có và huy hiệu **Đã mua vé** nếu đơn vé đáp ứng điều kiện xác minh. Danh sách mặc định hiển thị 10 nhận xét mỗi trang. [Giao diện nhận xét](../frontend-web/src/components/MovieReviewsSection.jsx) · [API nhận xét](../interaction-service/src/main/java/com/moviestream/interaction_service/controller/MovieReviewController.java)

## Luồng lưu vào `movie_reviews`

`movie_reviews` nằm trong schema **`movieloom_interaction_db`** của Interaction Service. Ràng buộc duy nhất trên cặp `(user_id, movie_id)` giúp mỗi người có tối đa một nhận xét cho mỗi phim, kể cả khi hai yêu cầu lưu đến gần như cùng lúc. [Schema MySQL](../migrations/interaction/V1__init_interaction_schema.sql)

| Trường | Ý nghĩa |
|---|---|
| `id` | Mã của nhận xét |
| `user_id`, `movie_id` | Tài khoản viết nhận xét và phim được nhận xét |
| `comment` | Văn bản nhận xét |
| `created_at`, `updated_at` | Thời điểm viết và thời điểm cập nhật văn bản |
| `moderation_status`, `moderation_reason` | Trạng thái kiểm duyệt và lý do từ chối nếu quản trị viên có nhập |
| `revision` | Số phiên bản dùng để kiểm tra quản trị viên đang duyệt đúng nội dung đã đọc |

1. Khi người dùng chọn **Gửi nhận xét**, **Cập nhật nhận xét** hoặc **Xóa nhận xét**, giao diện mở hộp xác nhận. Chọn **Quay lại** hoặc nhấn **Esc** để đóng hộp thoại, giữ nội dung đang nhập và không gửi yêu cầu.
2. Khi người dùng xác nhận, giao diện gửi yêu cầu kèm JWT qua Gateway đến Interaction Service. Nút thao tác bị khóa trong lúc chờ phản hồi để tránh gửi lặp do bấm nhiều lần.
3. Interaction Service lấy mã tài khoản từ JWT đã xác minh chữ ký. Với thao tác lưu, service kiểm tra phim và độ dài nội dung. Lần lưu đầu tạo một dòng **Chờ duyệt**. Khi nội dung thay đổi, service cập nhật `updated_at`, giữ `created_at` và đưa cùng dòng về **Chờ duyệt**. Với thao tác xóa, service tìm đúng dòng theo cặp mã tài khoản và mã phim. [Hộp xác nhận](../frontend-web/src/components/MovieReviewsSection.jsx) · [Xử lý viết và xóa](../interaction-service/src/main/java/com/moviestream/interaction_service/service/MovieReviewService.java) · [Câu lệnh lưu và xóa](../interaction-service/src/main/java/com/moviestream/interaction_service/repository/MovieReviewRepository.java)

```mermaid
sequenceDiagram
    actor U as Người dùng
    participant W as Trang chi tiết phim
    participant G as API Gateway
    participant I as Interaction Service
    participant D as MySQL movie_reviews
    U->>W: Viết hoặc sửa nhận xét
    W-->>U: Mở hộp xác nhận
    alt Quay lại hoặc Esc
        W-->>U: Giữ nội dung đang nhập
    else Xác nhận gửi
        W->>G: PUT nhận xét kèm JWT
        G->>I: Chuyển tiếp yêu cầu
        I->>I: Xác thực tài khoản và kiểm tra nội dung
        I->>D: Lưu nhận xét mới hoặc đã sửa ở trạng thái PENDING
        D-->>I: Hoàn tất lưu
        I-->>G: 204 No Content
        G-->>W: Xác nhận đã lưu
        W->>G: Tải lại danh sách và nhận xét của tác giả
        W-->>U: Hiển thị trạng thái Chờ duyệt
    end
```

| Thao tác | API |
|---|---|
| Xem danh sách công khai và nhận xét của mình nếu đã đăng nhập | `GET /api/v1/ratings/movie/{movieId}/reviews?page=0&size=10` |
| Viết hoặc sửa | `PUT /api/v1/ratings/movie/{movieId}/reviews` với trường `comment` |
| Xóa nhận xét của mình | `DELETE /api/v1/ratings/movie/{movieId}/reviews` |

## Kiểm duyệt trước khi hiển thị

Quản trị viên mở **Trang quản trị → Duyệt nhận xét** để đọc nội dung trong hàng chờ. Khi bấm **Duyệt**, nhận xét xuất hiện công khai ở lần tải danh sách tiếp theo. Quản trị viên cũng có thể **Từ chối**, nhập lý do nếu cần, hoặc **Ẩn nhận xét** đã công khai. Chỉ tài khoản có quyền `ADMIN` được truy cập hàng chờ và ra quyết định kiểm duyệt. Mỗi quyết định gửi kèm `revision`. Nếu tác giả vừa sửa nội dung hoặc một quản trị viên khác đã xử lý, server trả **409 Conflict** để người duyệt tải lại phiên bản hiện tại. [Màn hình kiểm duyệt](../frontend-web/src/components/admin/ReviewModerationTab.jsx) · [API quản trị](../interaction-service/src/main/java/com/moviestream/interaction_service/controller/AdminReviewController.java) · [Quyền quản trị](../interaction-service/src/main/java/com/moviestream/interaction_service/config/SecurityConfig.java)

| Trạng thái lưu trong DB | Tác giả nhìn thấy | Khách và người dùng khác nhìn thấy |
|---|---|---|
| **Chờ duyệt** (`PENDING`) | Nội dung đã gửi và thông báo chờ duyệt | Chưa thấy nhận xét trong danh sách công khai |
| **Đã duyệt** (`APPROVED`) | Trạng thái đã duyệt và nhận xét trong danh sách công khai | Thấy nhận xét trên trang phim, kèm huy hiệu **Đã mua vé** nếu đủ điều kiện |
| **Bị từ chối** (`REJECTED`) | Nội dung và lý do từ chối nếu có. Tác giả có thể sửa để gửi lại | Không thấy nhận xét. Nhận xét từng được duyệt sẽ bị gỡ khỏi danh sách nếu quản trị viên chọn ẩn |

Một nhận xét đã duyệt quay lại **Chờ duyệt** khi tác giả sửa nội dung, nên phiên bản vừa sửa chỉ xuất hiện công khai sau lần duyệt mới. Gửi lại đúng nội dung cũ giữ nguyên trạng thái hiện tại. Điểm chấm, trạng thái vé và dữ liệu benchmark nằm ngoài luồng kiểm duyệt này. [Truy vấn lưu và duyệt nhận xét](../interaction-service/src/main/java/com/moviestream/interaction_service/repository/MovieReviewRepository.java) · [Điều kiện lấy danh sách công khai](../interaction-service/src/main/java/com/moviestream/interaction_service/service/MovieReviewService.java)

## Cách hiện huy hiệu **Đã mua vé**

Huy hiệu được kiểm tra **khi tải danh sách nhận xét**. Interaction Service tra tên và email của các tác giả theo lô từ dịch vụ tài khoản. Sau đó, service gửi mã phim cùng danh sách định danh của các tác giả trên trang đó sang Ticket Service trong một yêu cầu nội bộ có `X-Internal-Secret`. Ticket Service đối chiếu các đơn vé có cùng mã phim và trạng thái **`CONFIRMED`**. [Tra thông tin tác giả](../backend-service/src/main/java/com/moviestream/backend_service/controller/InternalUserController.java) · [Xác minh vé](../ticket-service/routes/internal.js)

Ví dụ, tác giả có mã `12`. Nếu Ticket Service tìm thấy đơn đã xác nhận cho phim đang xem và người đặt được ghi bằng mã `12` hoặc email của tài khoản đó, Interaction Service trả `verifiedBuyer: true`. Giao diện dùng giá trị này để hiện huy hiệu cạnh tên tác giả. Email chỉ dùng giữa các service để đối chiếu dữ liệu đặt vé cũ. Danh sách công khai trả tên hiển thị và trạng thái huy hiệu. [Đối chiếu định danh](../interaction-service/src/main/java/com/moviestream/interaction_service/service/MovieReviewService.java) · [Hiển thị huy hiệu](../frontend-web/src/components/MovieReviewsSection.jsx)

Nếu Ticket Service tạm thời không phản hồi, danh sách vẫn hiển thị và giao diện tạm ẩn huy hiệu. Khi dịch vụ tài khoản không phản hồi, tên hiển thị dùng dạng `Thành viên #12`. Việc đối chiếu bằng mã tài khoản vẫn có thể xác minh các đơn vé lưu theo ID. [Xử lý khi dịch vụ phụ thuộc gián đoạn](../interaction-service/src/main/java/com/moviestream/interaction_service/service/ReviewDirectoryClient.java)

## Vì sao điểm chấm và ReSys giữ nguyên?

| Dữ liệu | Nơi lưu và cách sử dụng |
|---|---|
| Điểm chấm 1–10 | `movie_ratings`. Trang phim đọc điểm để hiển thị cạnh nhận xét. Recommend Service dùng điểm làm đầu vào của hệ gợi ý. |
| Văn bản và ngày sửa nhận xét | `movie_reviews`. Interaction Service dùng để lưu và hiển thị nhận xét trên trang phim. |
| Đơn vé đã xác nhận | `bookings` của Ticket Service. Luồng nhận xét đọc trạng thái đơn để hiện huy hiệu. Luồng Hybrid lấy tín hiệu đặt vé qua API riêng. |

Ví dụ, một người chấm phim **8/10 ngày 27/6** rồi **sửa nhận xét ngày 1/7**. Hệ thống lưu câu chữ và thời điểm sửa vào `movie_reviews`, đồng thời đưa nhận xét về **Chờ duyệt**. Benchmark chia train/test dựa trên thời điểm của bản ghi **điểm chấm** trong `movie_ratings`, nên lượt chấm 8/10 vẫn mang ngày 27/6. [Nguồn dữ liệu của benchmark](../evaluate_recsys_benchmark.py#L87)

Tương tự, khi xóa nhận xét, điểm 8/10 vẫn còn và vẫn được tính vào điểm trung bình. Việc đọc đơn vé để hiện huy hiệu cũng không tạo đơn vé mới hoặc đổi tín hiệu đặt vé mà Hybrid sử dụng. Vì vậy, các thao tác nhận xét không kích hoạt làm mới Collaborative Filtering và không bổ sung văn bản vào dữ liệu xếp hạng. [API điểm chấm](../interaction-service/src/main/java/com/moviestream/interaction_service/controller/MovieRatingController.java) · [API dữ liệu điểm cho ReSys](../interaction-service/src/main/java/com/moviestream/interaction_service/controller/InternalRatingController.java)

## Kết quả kiểm thử

- Đã kiểm tra qua Gateway trên Docker local với hai tài khoản thử. Tài khoản chưa có vé đăng nhận xét và không có huy hiệu. Tài khoản có vé xác nhận nhận được huy hiệu cho phim đó.
- Đã kiểm tra viết, sửa, xóa, giới hạn độ dài, quyền sở hữu và phân trang. Đối chiếu MySQL trước và sau nghiệm thu cho thấy **3.100 bản ghi điểm và thời điểm cập nhật điểm giữ nguyên**.
- Đã kiểm tra trên trình duyệt rằng hủy xác nhận giữ nội dung bản nháp, bấm lặp chỉ gửi một yêu cầu và có thể xác nhận sửa hoặc xóa.
- Đã kiểm tra qua Gateway rằng chỉ nhận xét đã duyệt xuất hiện công khai. Tài khoản thường bị từ chối khi gọi API duyệt, tác giả thấy lý do từ chối và quản trị viên nhận lỗi 409 khi duyệt phiên bản cũ. Màn hình hàng chờ, nút duyệt và form từ chối cũng đã được kiểm tra trên trình duyệt.
- Interaction Service đạt **16 test** sau khi bổ sung kiểm duyệt. Identity Service đạt **13 test**, Ticket Service đạt **52 test** ở lần nghiệm thu chức năng nhận xét. Frontend build thành công.
