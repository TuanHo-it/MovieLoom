# Đặt vé giả lập và thanh toán qua VNPay Sandbox

MovieLoom mô phỏng việc chọn suất, giữ ghế, lập đơn và ghi nhận kết quả thanh toán. Lịch chiếu do Ticket Service tạo. VNPay hoạt động trong môi trường thử nghiệm. Các vé hiển thị trong MovieLoom không có giá trị sử dụng tại rạp.

## 1. Thành phần và đường đi của yêu cầu

[BookingModal](../frontend-web/src/components/BookingModal.jsx) gọi API Gateway. [BookingProxyController](../backend-service/src/main/java/com/moviestream/backend_service/controller/BookingProxyController.java) thuộc Identity Service nhận các yêu cầu có tiền tố `/api/v1/booking` và chuyển tiếp theo bảng dưới đây.

| Phương thức và phần đường dẫn sau tiền tố | Dịch vụ xử lý | Mục đích |
|---|---|---|
| `GET /cinemas`, `GET /cinemas/{id}` | Ticket Service | Tra cứu danh sách rạp hoặc thông tin một rạp |
| `GET /showtimes?cinemaId=…&movieId=…&date=…` | Ticket Service | Lấy suất còn mở theo rạp, phim và ngày |
| `GET /showtimes/{id}/seats` | Ticket Service | Xem sơ đồ ghế của suất đã chọn |
| `POST /bookings` | Ticket Service | Kiểm tra suất, giá và ghế rồi lập đơn |
| `GET /bookings/my`, `DELETE /bookings/{id}` | Ticket Service | Xem vé của tài khoản hoặc hủy đơn đủ điều kiện |
| `POST /payments/create-url` | Payment Service | Yêu cầu liên kết thanh toán cho đơn hiện có |
| `GET /payments/vnpay-return` | Payment Service | Xử lý thông tin trả về qua trình duyệt |

VNPay Sandbox còn có thể thông báo kết quả trực tiếp cho máy chủ qua `GET /api/v1/payments/vnpay-ipn`. [API Gateway](BAO_CAO_KIEN_TRUC_API_GATEWAY.md) chuyển tuyến này đến Payment Service. Đường dẫn dùng `payments` ngay sau `/api/v1`, không có đoạn `booking`.

## 2. Tạo lịch và chọn ghế

[showtimes.js](../ticket-service/data/showtimes.js) kiểm tra `GET /api/v1/movies/{movieId}/bookable` tại Movie Service trước khi sử dụng lịch, kể cả khi lịch đã được lưu tạm. Mọi phim công khai đủ điều kiện phát hành đều có thể được lập lịch giả lập. Số phim hiển thị trong hàng gợi ý không giới hạn số phim có thể đặt vé.

- Nếu phim chưa được phép đặt, danh sách suất rỗng. Nếu không xác minh được với Movie Service, Ticket Service báo lỗi tạm thời HTTP 503. Thời gian chờ truy vấn là 3 giây.
- Lịch bao gồm hôm nay và sáu ngày tiếp theo theo giờ Việt Nam (UTC+7). Trong ngày hiện tại, hệ thống chỉ giữ các suất có giờ bắt đầu muộn hơn thời điểm tra cứu.
- Bộ nhớ tạm lưu tối đa 128 lịch theo cặp rạp và phim. Khi ngày đầu của lịch khác ngày hiện tại, hệ thống tạo lại lịch.
- [API sơ đồ ghế](../ticket-service/routes/showtimes.js) mô phỏng khoảng 30% ghế bận, cố định theo suất. Dịch vụ hợp nhất các ghế này với ghế đã ghi trong cơ sở dữ liệu ở trạng thái `PENDING_PAYMENT` hoặc `CONFIRMED`. Nếu truy vấn ghế lỗi, sơ đồ có thể chỉ còn phần mô phỏng. Kết quả kiểm tra khi ghi đơn mới quyết định có giữ được ghế hay không.

## 3. Lập đơn và kiểm tra giá

Thành viên đăng nhập trước khi lập đơn. [lookupShowtime và validateAndPriceSeats](../ticket-service/services/showtimeService.js) đối chiếu mã suất với lịch đang mở, kiểm tra từ 1 đến 8 ghế khác nhau, tính hợp lệ của hàng và cột, loại ghế, đơn giá và tổng tiền. Máy chủ tự tính lại số tiền bằng đồng Việt Nam.

| Loại phòng hoặc vị trí | Đơn giá mỗi ghế |
|---|---:|
| IMAX | 150.000 |
| 4DX | 130.000 |
| VIP | 120.000 |
| PREMIUM | 110.000 |
| Phòng thường, hàng cuối | 150.000 |
| Phòng thường, hàng áp cuối | 120.000 |
| Các hàng còn lại của phòng thường | Giá cơ sở của suất |

[Ticket Service](../ticket-service/routes/bookings.js) lấy khóa MySQL theo mã suất bằng `GET_LOCK`. **5 giây là thời gian tối đa chờ lấy khóa.** Khoảng thời gian này không quy định đơn sẽ giữ ghế trong bao lâu. Nếu không lấy được khóa, dịch vụ trả HTTP 503.

Sau khi lấy khóa, dịch vụ mở giao dịch, kiểm tra xung đột bằng `SELECT … FOR UPDATE` và trả HTTP 409 nếu ghế đang được giữ hoặc đã được xác nhận. Nếu hợp lệ, dịch vụ ghi `bookings` và `booking_seats` trong cùng giao dịch, sau đó giải phóng khóa.

| Tình huống | Trạng thái đơn | Trạng thái thanh toán |
|---|---|---|
| Vừa tạo đơn VNPay | `PENDING_PAYMENT` | `UNPAID` |
| Ticket Service xác nhận thanh toán thành công | `CONFIRMED` | `PAID` |
| Hủy đơn đang chờ theo yêu cầu hợp lệ | `CANCELLED` | `FAILED` |
| Quản trị viên tạo đơn bằng phương thức `DIRECT` | `CONFIRMED` | `PAID` |

Sau khi lưu đơn VNPay, Ticket Service đề nghị Payment Service tạo liên kết qua `POST /internal/payments/create-url`. Nếu chưa nhận được liên kết, đơn vẫn tồn tại. Thành viên có thể yêu cầu thanh toán lại từ [trang vé của tôi](../frontend-web/src/pages/MyTicketsPage.jsx) mà không lập lại đơn. Khi hủy đơn hợp lệ, các ghế tương ứng cũng chuyển sang `CANCELLED`.

## 4. Khởi tạo và xác minh giao dịch

Sơ đồ mô tả luồng thành công khi IPN đến trước phản hồi trả về trình duyệt. Các bước xác minh được trình bày ngay sau sơ đồ.

```mermaid
sequenceDiagram
    actor U as Thành viên
    participant W as Frontend Web
    participant B as Identity Service
    participant T as Ticket Service
    participant P as Payment Service
    participant V as VNPay Sandbox
    U->>W: Xác nhận ghế
    W->>B: POST /api/v1/booking/bookings
    B->>T: POST /bookings
    T->>T: Kiểm tra ghế và ghi đơn chờ thanh toán
    T->>P: POST /internal/payments/create-url
    P->>T: Tra cứu đơn
    T-->>P: Trạng thái và số tiền
    P-->>T: Liên kết thanh toán
    T-->>B: Đơn và liên kết
    B-->>W: Kết quả lập đơn
    W->>V: Mở trang thanh toán
    V->>P: IPN qua API Gateway
    P->>T: Xác nhận đã thanh toán
    T-->>P: Đơn được xác nhận
    P-->>V: RspCode 00
    V-->>W: Chuyển về trang kết quả
    W->>B: GET /api/v1/booking/payments/vnpay-return
    B->>P: Kiểm tra kết quả trả về
    P-->>B: Kết quả đã ghi nhận
    B-->>W: Trạng thái thanh toán
    W-->>U: Hiển thị kết quả
```

[Payment Service](../payment-service/services/paymentService.js) đọc thông tin đơn từ Ticket Service, kiểm tra quyền thanh toán và trạng thái đơn. Mỗi lần khởi tạo mới có bản ghi `INITIATED` trong `payment_transactions`. Mã lần thanh toán được dùng làm `vnp_TxnRef` để đối chiếu phản hồi với đơn tương ứng.

[Tiện ích VNPay](../payment-service/utils/vnpay.js) tạo yêu cầu phiên bản 2.1.0, nhân số tiền đồng Việt Nam với 100 theo quy ước của trường `vnp_Amount` và ký bằng HMAC-SHA512. Khi nhận kết quả, dịch vụ xác minh chữ ký và đối chiếu số tiền với đơn trước khi cập nhật.

- **Return** đi qua trình duyệt để thông báo kết quả cho thành viên. **IPN** là thông báo từ cổng thanh toán đến máy chủ. Cả hai luồng đều có thể xử lý giao dịch và có thể đến theo thứ tự khác nhau.
- Thành công đòi hỏi cả `vnp_ResponseCode` và `vnp_TransactionStatus` bằng `00`. Payment Service ghi nhận giao dịch rồi gọi `POST /internal/bookings/{id}/confirm-payment` của Ticket Service.
- Khi nhận thất bại rõ ràng, dịch vụ kiểm tra kết quả đã ghi trước khi xử lý đơn. Phản hồi thất bại đến muộn không được ghi đè giao dịch thành công. Khi thiếu trạng thái hoặc kết quả chưa rõ, cần chờ xác minh thêm.

### Đọc phản hồi IPN

HTTP 200 cho biết máy chủ đã trả lời IPN. Kết quả nghiệp vụ cần được đọc từ `RspCode`, nội dung phản hồi và trạng thái giao dịch.

| RspCode | Ý nghĩa trong mã xử lý |
|---|---|
| `00` | Đã tiếp nhận và xử lý thông báo, kể cả trường hợp đang chờ xác minh |
| `01` | Thiếu hoặc không tìm được tham chiếu phù hợp, hoặc giao dịch không thuộc đơn |
| `02` | Đơn hoặc giao dịch đã được xử lý, đã hủy hoặc mã giao dịch đã được sử dụng |
| `04` | Số tiền không khớp |
| `97` | Chữ ký không hợp lệ |
| `99` | Không thể xử lý do lỗi lưu trữ hoặc dịch vụ phụ thuộc |

## 5. Đối soát giữa Payment Service và Ticket Service

Hai dịch vụ ghi vào hai cơ sở dữ liệu riêng. Trạng thái `SUCCESS` trong Payment Service có thể xuất hiện trước khi Ticket Service xác nhận vé. Mã giao dịch của cổng và trạng thái đã lưu giúp nhận diện thông báo lặp.

1. Nếu xác nhận vé tạm thời thất bại, Payment Service thử lại với các khoảng chờ 1, 2 và 4 giây.
2. [Tác vụ định kỳ](../payment-service/server.js) chạy mỗi 60 giây. Mỗi lượt chọn tối đa 20 giao dịch `SUCCESS` hoặc `FAILED` có `ticket_synced = FALSE` và `sync_retry_count < 10`, ưu tiên giao dịch cũ.
3. Nếu tiền đã được ghi nhận nhưng đơn đã hủy, dịch vụ đánh dấu cần xem xét hoàn tiền thủ công bằng `sync_retry_count = 999` cùng lý do. Dấu này loại giao dịch khỏi vòng thử lại thông thường. Hệ thống chưa tự hoàn tiền qua cổng.

## 6. Đối chiếu khi kiểm thử

[Bộ kiểm thử Ticket Service](../ticket-service/test/ticket-security.test.js) và [bộ kiểm thử Payment Service](../payment-service/test/payment-service.test.js) sử dụng cơ sở dữ liệu kiểm thử riêng. Khi kiểm tra luồng hoàn chỉnh, cần đối chiếu cả đơn, ghế và lần thanh toán theo cùng mã đơn.

- Kiểm tra phim sắp chiếu, suất đã qua giờ, ghế trùng, quá 8 ghế và tổng tiền sai.
- Thử hai yêu cầu cùng chọn một ghế trong cùng suất. Chỉ một đơn được giữ ghế.
- Kiểm tra tạo lại liên kết cho đơn chưa thanh toán, thông báo lặp, Return và IPN đến khác thứ tự.
- Kiểm tra lỗi tạm thời khi xác nhận vé và tình huống đơn bị hủy trước khi nhận thông báo thành công. Phân biệt giao dịch chờ đồng bộ với giao dịch cần xử lý thủ công.
