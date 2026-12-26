# Điều hướng từ trang chi tiết phim

[MovieDetailPage.jsx](../frontend-web/src/pages/MovieDetailPage.jsx) hiển thị nhóm **Khám phá & Đặt vé**. Người xem có thể đặt vé giả lập trong MovieLoom hoặc mở một trang bên ngoài để tra cứu. Trong các lựa chọn dưới đây, chỉ quy trình **Đặt vé ngay** có thể tạo đơn trong MovieLoom.

| Thao tác | Điều kiện hiển thị | Kết quả |
|---|---|---|
| Đặt vé ngay | Phim được phép đặt vé giả lập | Mở [BookingModal](../frontend-web/src/components/BookingModal.jsx) để chọn rạp, suất và ghế. |
| Tìm suất chiếu rạp | Có trang chi tiết phim | Mở kết quả tìm kiếm Google theo tên phim. |
| Vé CGV | Có trang chi tiết phim | Mở địa chỉ dự đoán từ tên phim trên trang CGV. |
| Xem trên nền tảng số | TMDB trả về đường dẫn phù hợp | Mở trang thông tin về nền tảng cung cấp phim. |

Phim sắp chiếu vẫn có thể có liên kết bên ngoài. Những liên kết này không xác nhận rạp đang bán vé và không làm thay đổi quyền đặt vé giả lập.

## 1. Tra cứu lịch chiếu

[ticketLinks.js](../frontend-web/src/utils/ticketLinks.js) tạo hai địa chỉ từ tên phim.

- Với Google, hàm loại khoảng trắng ở hai đầu tên phim và mã hóa bằng `encodeURIComponent`. Cụm từ tìm kiếm bắt đầu bằng “lịch chiếu phim”.
- Với CGV, hàm chuyển tên phim thành chữ thường, chuẩn hóa Unicode NFD, bỏ dấu kết hợp, loại ký tự ngoài tập cho phép và thay cụm khoảng trắng bằng dấu gạch nối. Chẳng hạn, “Avengers: Endgame” tạo đường dẫn `/default/avengers-endgame.html`.

Tên phim trên CGV có thể khác tên trong danh mục, đặc biệt với tên tiếng Việt có chữ “đ” bị loại khi lọc ký tự. Giao diện không xác nhận trước sự tồn tại của trang đích. Người xem có thể dùng liên kết tìm kiếm nếu địa chỉ CGV không phù hợp.

## 2. Nền tảng phát phim và video giới thiệu

Khi có `VITE_TMDB_API_KEY`, trình duyệt truy vấn `GET /3/movie/{id}/watch/providers` trên TMDB. Giao diện ưu tiên `results.VN`, sau đó dùng `results.US` nếu không có đối tượng Việt Nam. Nếu đối tượng đã chọn thiếu `link`, nút **Xem trên nền tảng số** không xuất hiện. Kết quả của Hoa Kỳ không bảo đảm phim có thể xem tại Việt Nam.

Ba liên kết bên ngoài mở trong thẻ trình duyệt mới với `rel="noopener noreferrer"`. Video giới thiệu được phát ngay trên trang bằng trình phát YouTube khi phim có mã video. Nếu thiếu mã, giao diện dùng ảnh phim.

## 3. Kiểm tra khi thay đổi giao diện

1. Với phim đã phát hành, mở cửa sổ đặt vé và kiểm tra lịch giả lập. Với phim sắp chiếu, kiểm tra thông báo thay cho nút đặt vé.
2. Thử tên có dấu tiếng Việt, dấu câu và khoảng trắng. Đối chiếu hai liên kết do `generateBookingLinks` tạo với tên phim gốc.
3. Kiểm tra lần lượt trường hợp có liên kết Việt Nam, chỉ có liên kết Hoa Kỳ và không có liên kết. Việc thiếu dữ liệu nhà cung cấp không được cản trở xem thông tin phim.
4. Kiểm tra rằng thao tác mở liên kết ngoài không gửi yêu cầu tạo đơn. Xem thêm [quy trình đặt vé và thanh toán](BAO_CAO_TINH_NANG_DAT_VE_VA_THANH_TOAN_VNPAY.md).
