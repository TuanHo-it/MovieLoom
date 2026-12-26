# Báo cáo chức năng đánh giá văn bản của MovieLoom

## Chức năng trên trang phim

Khách truy cập có thể đọc các nhận xét **đã được duyệt**. Người dùng đã đăng nhập có thể viết, sửa hoặc xóa **một nhận xét cho mỗi phim**, với nội dung từ 1 đến 1.000 ký tự sau khi bỏ khoảng trắng ở hai đầu. Tác giả xem được nội dung và trạng thái của nhận xét mình đã gửi. Một thẻ nhận xét công khai hiển thị tên tác giả, thời gian, điểm chấm nếu có và huy hiệu **Đã mua vé** nếu đơn vé đáp ứng điều kiện xác minh. Danh sách mặc định hiển thị 10 nhận xét mỗi trang. [Giao diện nhận xét](../frontend-web/src/components/MovieReviewsSection.jsx) · [API nhận xét](../interaction-service/src/main/java/com/moviestream/interaction_service/controller/MovieReviewController.java)

## Luồng lưu vào `movie_reviews`

`movie_reviews` nằm trong cơ sở dữ liệu **`movieloom_interaction_db`** của Interaction Service. Ràng buộc duy nhất trên cặp `(user_id, movie_id)` giúp mỗi người có tối đa một nhận xét cho mỗi phim, kể cả khi hai yêu cầu lưu đến gần như cùng lúc. [Schema MySQL](../migrations/interaction/V1__init_interaction_schema.sql)

| Trường | Ý nghĩa |
|---|---|
| `id` | Mã của nhận xét |
| `user_id`, `movie_id` | Tài khoản viết nhận xét và phim được nhận xét |
| `comment` | Văn bản nhận xét |
| `created_at`, `updated_at` | Thời điểm viết và thời điểm cập nhật văn bản |
| `moderation_status`, `moderation_reason` | Trạng thái kiểm duyệt và lý do từ chối của bộ lọc, AI Service hoặc quản trị viên nếu có |
| `revision` | Số phiên bản dùng để kiểm tra quản trị viên đang duyệt đúng nội dung đã đọc |

1. Khi người dùng chọn **Gửi nhận xét**, **Cập nhật nhận xét** hoặc **Xóa nhận xét**, giao diện mở hộp xác nhận. Chọn **Quay lại** hoặc nhấn **Esc** để đóng hộp thoại, giữ nội dung đang nhập và không gửi yêu cầu.
2. Khi người dùng xác nhận, giao diện gửi yêu cầu kèm JWT qua Gateway đến Interaction Service. Nút thao tác bị khóa trong lúc chờ phản hồi để tránh gửi lặp do bấm nhiều lần.
3. Interaction Service xác định tài khoản từ JWT, kiểm tra độ dài nhận xét và xác minh phim. Nếu nội dung sau khi bỏ khoảng trắng ở hai đầu trùng với bản đã lưu, hệ thống giữ nguyên kết quả duyệt và số phiên bản.
4. Với nội dung mới hoặc đã sửa, Interaction Service áp dụng bộ lọc cục bộ trước khi quyết định có gửi đến AI Service hay không. Hệ thống lưu nội dung và quyết định kiểm duyệt trong cùng một lần ghi. Khi sửa nội dung, số phiên bản tăng lên. Khi xóa, hệ thống chỉ xóa nhận xét của tài khoản đang đăng nhập cho phim đã chọn.

[Xử lý nhận xét](../interaction-service/src/main/java/com/moviestream/interaction_service/service/MovieReviewService.java) · [Lưu và xóa nhận xét](../interaction-service/src/main/java/com/moviestream/interaction_service/repository/MovieReviewRepository.java) · [Kiểm duyệt](../interaction-service/src/main/java/com/moviestream/interaction_service/service/ReviewModerationClient.java)

```mermaid
sequenceDiagram
    actor U as Người dùng
    participant W as Trang chi tiết phim
    participant G as API Gateway
    participant I as Interaction Service
    participant A as AI Service
    participant D as MySQL movie_reviews
    U->>W: Viết hoặc sửa nhận xét
    W-->>U: Mở hộp xác nhận
    alt Quay lại hoặc Esc
        W-->>U: Giữ nội dung đang nhập
    else Xác nhận gửi
        W->>G: PUT nhận xét kèm JWT
        G->>I: Chuyển tiếp yêu cầu
        I->>I: Xác thực tài khoản, kiểm tra nội dung và phim
        I->>D: Tra cứu nhận xét theo tài khoản và phim
        D-->>I: Nhận xét hiện có nếu có
        alt Nội dung không đổi
            Note over I: Giữ nguyên trạng thái và phiên bản
        else Viết mới hoặc sửa nội dung
            I->>I: Kiểm tra liên kết và ký tự lặp
            alt Vi phạm quy tắc cục bộ
                I->>I: Đặt trạng thái REJECTED và ghi lý do
            else Qua bộ lọc cục bộ
                I->>A: POST /internal/reviews/moderate
                alt Có kết quả hợp lệ
                    A-->>I: APPROVED, REJECTED hoặc PENDING
                else Dịch vụ gián đoạn hoặc hết thời gian chờ
                    I->>I: Đặt trạng thái PENDING
                end
            end
            I->>D: Lưu nội dung, trạng thái và lý do nếu có
            D-->>I: Hoàn tất lưu
        end
        I-->>G: 204 No Content
        G-->>W: Xác nhận đã lưu
        W->>G: Tải lại danh sách và nhận xét của tác giả
        W-->>U: Hiển thị công khai ngay (nếu APPROVED) hoặc báo trạng thái/lý do
    end
```

| Thao tác | API |
|---|---|
| Xem danh sách công khai và nhận xét của mình nếu đã đăng nhập | `GET /api/v1/ratings/movie/{movieId}/reviews?page=0&size=10` |
| Viết hoặc sửa | `PUT /api/v1/ratings/movie/{movieId}/reviews` với trường `comment` |
| Xóa nhận xét của mình | `DELETE /api/v1/ratings/movie/{movieId}/reviews` |

## Kiểm duyệt tự động và duyệt thủ công

1. **Lọc cục bộ.** Interaction Service từ chối nhận xét chứa liên kết thuộc diện bị chặn hoặc cùng một ký tự lặp liên tiếp ít nhất 10 lần. Hệ thống lưu `REJECTED` kèm lý do và không gửi nội dung này đến AI Service.
2. **Kiểm duyệt theo ngữ cảnh.** Với nội dung qua bộ lọc, Interaction Service gửi nhận xét và mã phim đến AI Service bằng yêu cầu nội bộ có `X-Internal-Secret`. Nếu tra cứu được phim, AI Service bổ sung tên phim và thể loại để Gemini 2.5 Flash đánh giá theo ngữ cảnh. Kết quả gồm duyệt (`APPROVED`), từ chối (`REJECTED`) hoặc chờ quản trị viên xem xét (`PENDING`).
3. **Khi dịch vụ gián đoạn.** Interaction Service chờ tối đa 2 giây để kết nối và 12 giây để đọc phản hồi. Nếu kết nối thất bại, hết thời gian chờ hoặc không thể sử dụng Gemini, nhận xét được lưu ở trạng thái `PENDING`.

[AdminReviewController](../interaction-service/src/main/java/com/moviestream/interaction_service/controller/AdminReviewController.java) cung cấp hai thao tác cho quản trị viên.

| Thao tác | Yêu cầu | Điều kiện |
|---|---|---|
| Xem hàng chờ | `GET /api/v1/admin/reviews?status=PENDING&page=0&size=10` | Mặc định tải 10 nhận xét đang chờ duyệt ở trang đầu. |
| Ra quyết định | `PUT /api/v1/admin/reviews/{id}` | Gửi `revision`, `status` và `reason`. Trạng thái đích là `APPROVED` hoặc `REJECTED`. Lý do từ chối dài tối đa 500 ký tự. |

Nếu phiên bản đã thay đổi, máy chủ trả HTTP 409. Quản trị viên cần tải lại và đọc nội dung mới trước khi quyết định.

Quản trị viên mở **Trang quản trị → Duyệt nhận xét** để xử lý các nhận xét trong hàng chờ **Chờ duyệt**, **Ẩn nhận xét** ở danh sách **Đã duyệt**, hoặc bấm **Duyệt lại** ở mục **Từ chối** nếu muốn khôi phục một nhận xét từng bị từ chối. Chỉ tài khoản có quyền `ADMIN` được truy cập hàng chờ và ra quyết định kiểm duyệt. Mỗi quyết định gửi kèm `revision`. Nếu tác giả vừa sửa nội dung hoặc một quản trị viên khác đã xử lý, server trả **409 Conflict** để người duyệt tải lại phiên bản hiện tại. [Màn hình kiểm duyệt](../frontend-web/src/components/admin/ReviewModerationTab.jsx) · [API quản trị](../interaction-service/src/main/java/com/moviestream/interaction_service/controller/AdminReviewController.java) · [Quyền quản trị](../interaction-service/src/main/java/com/moviestream/interaction_service/config/SecurityConfig.java)

| Trạng thái lưu trữ | Tác giả nhìn thấy | Khách và người dùng khác nhìn thấy |
|---|---|---|
| **Chờ duyệt** (`PENDING`) | Nội dung đã gửi và thông báo chờ duyệt | Chưa thấy nhận xét trong danh sách công khai |
| **Đã duyệt** (`APPROVED`) | Trạng thái đã duyệt và nhận xét trong danh sách công khai | Thấy nhận xét trên trang phim, kèm huy hiệu **Đã mua vé** nếu đủ điều kiện |
| **Bị từ chối** (`REJECTED`) | Nội dung và lý do từ chối nếu có. Tác giả có thể sửa để gửi lại | Không thấy nhận xét. Nhận xét từng được duyệt sẽ bị gỡ khỏi danh sách nếu quản trị viên chọn ẩn |

Một nhận xét đã duyệt sẽ được đưa qua luồng kiểm duyệt tự động một lần nữa khi tác giả sửa nội dung. Gửi lại đúng nội dung cũ giữ nguyên trạng thái hiện tại mà không gọi lại dịch vụ AI. Điểm chấm, trạng thái vé và dữ liệu benchmark nằm ngoài luồng kiểm duyệt này. [Truy vấn lưu và duyệt nhận xét](../interaction-service/src/main/java/com/moviestream/interaction_service/repository/MovieReviewRepository.java) · [Điều kiện lấy danh sách công khai](../interaction-service/src/main/java/com/moviestream/interaction_service/service/MovieReviewService.java)

## Cách hiện huy hiệu **Đã mua vé**

Huy hiệu được kiểm tra **khi tải danh sách nhận xét**. Interaction Service tra tên và email của các tác giả theo lô từ Identity Service. Sau đó, Interaction Service gửi mã phim cùng danh sách định danh của các tác giả trên trang đó sang Ticket Service trong một yêu cầu nội bộ có `X-Internal-Secret`. Ticket Service đối chiếu các đơn vé có cùng mã phim và trạng thái **`CONFIRMED`**. [Tra thông tin tác giả](../backend-service/src/main/java/com/moviestream/backend_service/controller/InternalUserController.java) · [Xác minh vé](../ticket-service/routes/internal.js)

Ví dụ, tác giả có mã `12`. Nếu Ticket Service tìm thấy đơn đã xác nhận cho phim đang xem và người đặt được ghi bằng mã `12` hoặc email của tài khoản đó, Interaction Service trả `verifiedBuyer: true`. Giao diện dùng giá trị này để hiện huy hiệu cạnh tên tác giả. Email chỉ dùng giữa các dịch vụ để đối chiếu dữ liệu đặt vé cũ. Danh sách công khai trả tên hiển thị và trạng thái huy hiệu. [Đối chiếu định danh](../interaction-service/src/main/java/com/moviestream/interaction_service/service/MovieReviewService.java) · [Hiển thị huy hiệu](../frontend-web/src/components/MovieReviewsSection.jsx)

Nếu Ticket Service tạm thời không phản hồi, danh sách vẫn hiển thị và giao diện tạm ẩn huy hiệu. Khi Identity Service không phản hồi, tên hiển thị dùng dạng `Thành viên #12`. Việc đối chiếu bằng mã tài khoản vẫn có thể xác minh các đơn vé lưu theo ID. [Xử lý khi dịch vụ phụ thuộc gián đoạn](../interaction-service/src/main/java/com/moviestream/interaction_service/service/ReviewDirectoryClient.java)

## Quan hệ giữa nhận xét, điểm đánh giá và hệ gợi ý

| Dữ liệu | Nơi lưu và cách sử dụng |
|---|---|
| Điểm chấm 1–10 | `movie_ratings`. Trang phim đọc điểm để hiển thị cạnh nhận xét. Recommendation Service dùng điểm làm đầu vào của hệ gợi ý. |
| Văn bản và ngày sửa nhận xét | `movie_reviews`. Interaction Service dùng để lưu và hiển thị nhận xét trên trang phim. |
| Đơn vé đã xác nhận | `bookings` của Ticket Service. Luồng nhận xét đọc trạng thái đơn để hiện huy hiệu. Luồng Hybrid lấy tín hiệu đặt vé qua API riêng. |

Ví dụ, một người chấm phim **8/10 ngày 27/6** rồi **sửa nhận xét ngày 1/7**. Hệ thống lưu câu chữ mới, thời điểm sửa và kết quả kiểm duyệt mới vào `movie_reviews`. Chương trình đánh giá chia tập huấn luyện và tập kiểm tra dựa trên thời điểm của bản ghi **điểm chấm** trong `movie_ratings`, nên lượt chấm 8/10 vẫn mang ngày 27/6. [Nguồn dữ liệu của phép đánh giá](../evaluation/evaluate_recsys_benchmark.py)

Tương tự, khi xóa nhận xét, điểm 8/10 vẫn còn và vẫn được tính vào điểm trung bình. Việc đọc đơn vé để hiện huy hiệu cũng không tạo đơn vé mới hoặc đổi tín hiệu đặt vé mà Hybrid sử dụng. Vì vậy, các thao tác nhận xét không kích hoạt làm mới Collaborative Filtering và không bổ sung văn bản vào dữ liệu xếp hạng. [API điểm chấm](../interaction-service/src/main/java/com/moviestream/interaction_service/controller/MovieRatingController.java) · [API dữ liệu điểm cho hệ gợi ý](../interaction-service/src/main/java/com/moviestream/interaction_service/controller/InternalRatingController.java)

## Kết quả kiểm thử đã ghi nhận

Các kết quả dưới đây thuộc lần nghiệm thu chức năng nhận xét trước đây. Số 3.100 là tổng số bản ghi điểm tại thời điểm đối chiếu trên máy thử nghiệm. [Phép đánh giá hệ gợi ý trên 100 tài khoản](BAO_CAO_BENCHMARK_RECSYS_100_USER.md) sử dụng nguồn và phạm vi dữ liệu riêng.

- Đã kiểm tra qua Gateway trên Docker trên máy cục bộ với hai tài khoản thử. Tài khoản chưa có vé đăng nhận xét và không có huy hiệu. Tài khoản có vé xác nhận nhận được huy hiệu cho phim đó.
- Đã kiểm tra viết, sửa, xóa, giới hạn độ dài, quyền sở hữu và phân trang. Đối chiếu MySQL trước và sau nghiệm thu cho thấy **3.100 bản ghi điểm và thời điểm cập nhật điểm giữ nguyên**.
- Đã kiểm tra trên trình duyệt rằng hủy xác nhận giữ nội dung bản nháp, bấm lặp chỉ gửi một yêu cầu và có thể xác nhận sửa hoặc xóa.
- Đã kiểm tra qua Gateway rằng chỉ nhận xét đã duyệt xuất hiện công khai. Tài khoản thường bị từ chối khi gọi API duyệt, tác giả thấy lý do từ chối và quản trị viên nhận lỗi 409 khi duyệt phiên bản cũ. Màn hình hàng chờ, nút duyệt và biểu mẫu từ chối cũng đã được kiểm tra trên trình duyệt.
- Interaction Service đạt **19 bài kiểm thử** sau khi bổ sung kiểm duyệt tự động bằng AI và cơ chế duyệt lại. Identity Service đạt **13 bài kiểm thử**, Ticket Service đạt **52 bài kiểm thử** ở lần nghiệm thu chức năng nhận xét. Giao diện được biên dịch thành công.
