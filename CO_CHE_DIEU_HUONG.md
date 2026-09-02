# TÀI LIỆU KỸ THUẬT: CƠ CHẾ ĐIỀU HƯỚNG ĐẶT VÉ & KHÁM PHÁ NỀN TẢNG PHÁT HÀNH (AFFILIATE & WATCH PROVIDERS ENGINE)

---

## 1. Định Vị Chức Năng Trong Đề Tài MovieLoom

* **Bản chất hệ thống**: MovieLoom được thiết kế dưới dạng **Movie Discovery Platform** (Nền tảng khám phá, tra cứu metadata điện ảnh và gợi ý phim cá nhân hóa dựa trên AI/RecSys)[cite: 1].
* **Không làm trung gian bán vé (Non-ticketing Agency)**: Hệ thống tập trung tối ưu thuật toán gợi ý, mô hình Two-Stage Recommendation kết hợp LLM và kiến trúc tải cao (Kafka, Redis)[cite: 1]; hệ thống không trực tiếp thu tiền vé, không quản lý sơ đồ phòng chiếu và không lưu trữ nội dung phim[cite: 1].
* **Khép kín vòng lặp trải nghiệm người dùng (User Conversion Loop)**:
  
  $$\text{Khám phá / Gợi ý (Discovery/RecSys)} \longrightarrow \text{Xem Trailer (YouTube Embed)} \longrightarrow \text{Điều hướng Đặt vé / Xem phim (Call to Action)}$$[cite: 1]

---

## 2. Chi Tiết Hai Cơ Chế Kỹ Thuật

### 2.1. Cơ Chế 1: Smart Deeplink Engine (Điều Hướng Đặt Vé Cụm Rạp)

Do các đơn vị chiếu rạp tại Việt Nam (CGV, Galaxy Cinema, Lotte Cinema...) không cung cấp Public API cho lập trình viên tự do, hệ thống sử dụng giải pháp **sinh liên kết động (Dynamic Deeplinking)** thông qua module `ticketLinks.js`:

1. **Chuẩn hóa chuỗi (Slugify Transformation)**:
   * Tiêu đề phim (ví dụ: *"Interstellar"* hoặc *"Spider-Man: No Way Home"*) được đưa qua bộ chuẩn hóa chuỗi.
   * Ký tự có dấu tiếng Việt được đưa về dạng không dấu (`normalize('NFD')`), ký tự đặc biệt được lược bỏ, các khoảng trắng được nối lại bằng dấu gạch ngang (`-`).
   * Ví dụ: `"Interstellar"` $\longrightarrow$ `"interstellar"`.
2. **Xây dựng URL đích theo định dạng rạp**:
   * **CGV Deeplink**: Ghép trực tiếp slug chuẩn hóa vào cấu trúc đường dẫn phim của CGV Việt Nam:
     $$\text{URL} = \text{https://www.cgv.vn/default/} + \text{movieSlug} + \text{.html}$$
     Người dùng click vào sẽ chuyển hướng trực tiếp đến trang thông tin và lịch chiếu của bộ phim đó trên hệ thống website CGV.
   * **Galaxy Cinema Search Link**: Tự động mã hóa tên phim và truyền vào tham số truy vấn tìm kiếm của Galaxy:
     $$\text{URL} = \text{https://www.galaxycine.vn/tim-kiem/?q=} + \text{safeTitle}$$
   * **Google Movies Showtimes**: Tận dụng Google Search Engine để xác định vị trí địa lý của người dùng và hiển thị lịch chiếu ở cụm rạp gần nhất:
     $$\text{URL} = \text{https://www.google.com/search?q=lịch+chiếu+phim+} + \text{safeTitle}$$

---

### 2.2. Cơ Chế 2: Tích Hợp TMDB Watch Providers (Nền Tảng Trực Tuyến)

Bên cạnh phim rạp, hệ thống liên kết dữ liệu với dịch vụ JustWatch thông qua API của The Movie Database (TMDB)[cite: 1]:

1. **Luồng dữ liệu (Data Pipeline)**:
   * Trên trang chi tiết `MovieDetailPage.jsx`, ứng dụng đọc mã định danh phim (`id`)[cite: 3].
   * Gửi request bất đồng bộ tới endpoint của TMDB:
     $$\text{GET } \text{https://api.themoviedb.org/3/movie/\{id\}/watch/providers?api_key=\{VITE\_TMDB\_API\_KEY\}}$$
2. **Phân vùng địa lý (Localization Handling)**:
   * Hệ thống kiểm tra ưu tiên mã vùng `results.VN` (Việt Nam) để tìm các nền tảng phân phối chính ngạch như Netflix, Apple TV, Google TV.
   * Nếu không có dữ liệu tại Việt Nam, hệ thống sử dụng vùng mặc định `results.US`.
3. **Hiển thị theo điều kiện (Conditional Rendering)**:
   * Nếu TMDB trả về liên kết xem trực tuyến hợp lệ, nút **"Xem trên nền tảng số"** sẽ tự động hiển thị kèm icon.
   * Nếu phim chưa phát hành trực tuyến hoặc không có dữ liệu, khối nút này được ẩn đi nhằm giữ giao diện tối giản, sạch sẽ.

---

## 3. Lợi Ích Kỹ Thuật Của Giải Pháp

* **Đảm bảo tính tách biệt và độc lập dịch vụ (Decoupling)**: Không phải tạo bảng quản lý ghế/suất chiếu trong cơ sở dữ liệu MySQL, không tạo áp lực tranh chấp bản ghi (Concurrency Concurrency Lock) lên Spring Boot backend[cite: 1].
* **Tuân thủ bản quyền & giới hạn đề tài**: Nhất quán với định hướng đề tài đã nêu: MovieLoom chỉ khai thác metadata, nhúng trailer công khai từ YouTube và kết nối các nền tảng bên ngoài, không lưu trữ hay stream phim trực tiếp[cite: 1].
* **Gia tăng tính thực tiễn**: Tương tự cách tiếp cận của các website dữ liệu điện ảnh hàng đầu thế giới như Letterboxd hay Rotten Tomatoes.

---

## 4. Kịch Bản Bảo Vệ Đồ Án Trước Hội Đồng

* **Câu hỏi thường gặp từ Thầy/Cô**:
  > *"Tại sao hệ thống không tự code luôn module chọn ghế, quản lý phòng chiếu và tích hợp cổng thanh toán VNPay/Momo để bán vé trực tiếp?"*

* **Cách trả lời phản biện tối ưu**:
  > *"Dạ thưa Thầy/Cô, trọng tâm nghiên cứu cốt lõi của đề tài **MovieLoom** là **Hệ thống gợi ý phim cá nhân hóa Two-Stage** (Candidate Retrieval qua FAISS Vector kết hợp Ranking Hybrid) và khả năng hiểu ngữ cảnh hội thoại với LLM[cite: 1].  
  > Trên thực tế, các nền tảng điện ảnh chuẩn quốc tế như **Letterboxd, IMDb, Rotten Tomatoes** đều định vị là nền tảng Khám phá (Discovery Platform) chứ không trực tiếp bán vé. Đồng thời, các chuỗi rạp chiếu phim thương mại (CGV, Galaxy) đều bảo mật dữ liệu suất chiếu thông qua các cổng B2B kín chứ không mở Public API tự do.  
  > Vì vậy, nhóm lựa chọn giải pháp **Smart Deeplink & Watch Providers Integration**: sau khi hệ thống AI gợi ý phim[cite: 1], người dùng sẽ nhận được liên kết điều hướng trực tiếp tới trang đặt vé của cụm rạp hoặc nền tảng số có bản quyền. Hướng tiếp cận này vừa khép kín được hành trình trải nghiệm người dùng, vừa đảm bảo tính tập trung, đúng chiều sâu nghiên cứu của đề tài vào bài toán Recommendation System & Trí tuệ nhân tạo[cite: 1]."*