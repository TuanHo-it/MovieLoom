# BÁO CÁO KỸ THUẬT: KIẾN TRÚC VÀ CHỨC NĂNG TICKET SERVICE & PAYMENT SERVICE
## TÀI LIỆU TRÌNH BÀY & BẢO VỆ ĐỒ ÁN TỐT NGHIỆP — HỆ THỐNG ĐẶT VÉ XEM PHIM MOVIELOOM

---

**Dự án:** Nền tảng Đặt vé Xem phim Trực tuyến MovieLoom (Cinema Platform)  
**Phân hệ chuyên sâu:** Phân tách Microservices: Ticket Service & Payment Service  
**Vai trò:** Báo cáo Kiến trúc Kỹ thuật, Mô tả Chức năng Thực tế và Tài liệu Hướng dẫn Thuyết trình Bảo vệ Đồ án  
**Tác giả:** Đội ngũ Kỹ sư Phát triển Hệ thống MovieLoom  
**Cập nhật lần cuối:** 16/11/2026  
**Workspace:** `E:\2627-HK1\DATN`  
**Hiện trạng kiểm thử theo báo cáo tự động:** **109/109 Automated Tests Pass** (Ticket Service: 44/44 tests, Payment Service: 65/65 tests trên môi trường test database `movieloom_test_db`)

---

# MỤC LỤC

- [CHƯƠNG 1: TỔNG QUAN TICKET SERVICE & PAYMENT SERVICE](#chương-1-tổng-quan-ticket-service--payment-service)
  - [1.1. Bối cảnh & Vai trò của Ticket Service trong MovieLoom](#11-bối-cảnh--vai-trò-của-ticket-service-trong-movieloom)
  - [1.2. Bối cảnh & Vai trò của Payment Service trong Quy trình Thanh toán](#12-bối-cảnh--vai-trò-của-payment-service-trong-quy-trình-thanh-toán)
  - [1.3. Lý do Tách Rời Hai Microservice (Architectural Rationale)](#13-lý-do-tách-rời-hai-microservice-architectural-rationale)
  - [1.4. Nguyên tắc Thiết kế: Single Responsibility, Single Processor & Data Ownership](#14-nguyên-tắc-thiết-kế-single-responsibility-single-processor--data-ownership)
  - [1.5. Mô hình Phối hợp Hệ thống: Frontend — Gateway — Ticket — Payment — MySQL](#15-mô-hình-phối-hợp-hệ-thống-frontend--gateway--ticket--payment--mysql)
  - [1.6. Sơ đồ Kiến trúc Hệ thống (Mermaid Architecture Diagram)](#16-sơ-đồ-kiến-trúc-hệ-thống-mermaid-architecture-diagram)
- [CHƯƠNG 2: CHỨC NĂNG CỦA TICKET SERVICE (PORT 8002)](#chương-2-chức-năng-của-ticket-service-port-8002)
  - [2.1. Quản lý Rạp chiếu phim (Cinemas Management)](#21-quản-lý-rạp-chiếu-phim-cinemas-management)
  - [2.2. Quản lý Phòng chiếu và Suất chiếu (Showtimes & Halls Management)](#22-quản-lý-phòng-chiếu-và-suất-chiếu-showtimes--halls-management)
  - [2.3. Xem Sơ đồ Ghế và Trạng thái Ghế Suất chiếu (Seat Map & Status Inspection)](#23-xem-sơ-đồ-ghế-và-trạng-thái-ghế-suất-chiếu-seat-map--status-inspection)
  - [2.4. Tạo Đơn Đặt vé và Giữ Ghế (Booking Creation & Seat Allocation)](#24-tạo-đơn-đặt-vé-và-giữ-ghế-booking-creation--seat-allocation)
  - [2.5. Xem và Tra cứu Đơn Đặt vé (Booking Retrieval & History)](#25-xem-và-tra-cứu-đơn-đặt-vé-booking-retrieval--history)
  - [2.6. Hủy Đơn Đặt vé và Giải phóng Ghế (Booking Cancellation & Seat Release)](#26-hủy-đơn-đặt-vé-và-giải-phóng-ghế-booking-cancellation--seat-release)
  - [2.7. Xác nhận Thanh toán Nội bộ từ Payment Service (Internal Payment Confirmation API)](#27-xác-nhận-thanh-toán-nội-bộ-từ-payment-service-internal-payment-confirmation-api)
  - [2.8. Quản trị Đơn vé & Thống kê Doanh thu (Admin Operations & Revenue KPIs)](#28-quản-trị-đơn-vé--thống-kê-doanh-thu-admin-operations--revenue-kpis)
  - [2.9. Cơ chế Giữ Ghế, Hạn sử dụng và Chống Đặt trùng Ghế (Double Booking Prevention)](#29-cơ-chế-giữ-ghế-hạn-sử-dụng-và-chống-đặt-trùng-ghế-double-booking-prevention)
- [CHƯƠNG 3: CHỨC NĂNG CỦA PAYMENT SERVICE (PORT 8004)](#chương-3-chức-năng-của-payment-service-port-8004)
  - [3.1. Khởi tạo Giao dịch Thanh toán (Payment Initialization)](#31-khởi-tạo-giao-dịch-thanh-toán-payment-initialization)
  - [3.2. Tạo URL Thanh toán VNPay Sandbox v2.1.0 (VNPay URL Building & HMAC Signing)](#32-tạo-url-thanh-toán-vnpay-sandbox-v210-vnpay-url-building--hmac-signing)
  - [3.3. Xử lý VNPay Return URL Callback (Return URL Processing)](#33-xử-lý-vnpay-return-url-callback-return-url-processing)
  - [3.4. Xử lý Webhook VNPay IPN Server-to-Server (Instant Payment Notification)](#34-xử-lý-webhook-vnpay-ipn-server-to-server-instant-payment-notification)
  - [3.5. Quản lý Lịch sử Giao dịch và Sổ cái Tài chính (Payment Ledger Management)](#35-quản-lý-lịch-sử-giao-dịch-và-sổ-cái-tài-chính-payment-ledger-management)
  - [3.6. Xử lý Thanh toán Thành công (Success Flow & Ticket Confirmation)](#36-xử-lý-thanh-toán-thành-công-success-flow--ticket-confirmation)
  - [3.7. Xử lý Thanh toán Thất bại & Người dùng Hủy (Failure Flow & Cancellation Safety)](#37-xử-lý-thanh-toán-thất-bại--người-dùng-hủy-failure-flow--cancellation-safety)
  - [3.8. Cơ chế Idempotency và Chống Xử lý Trùng lặp (Idempotent Payment Processing)](#38-cơ-chế-idempotency-và-chống-xử-lý-trùng-lặp-idempotent-payment-processing)
  - [3.9. Khôi phục Sự cố và Đối soát Tự động (Failure Recovery & Reconciliation Worker)](#39-khôi-phục-sự-cố-và-đối-soát-tự-động-failure-recovery--reconciliation-worker)
  - [3.10. Quản lý Khoản Thanh toán Bổ sung và Đối soát Hoàn tiền Thủ công (Manual Review & Refund Flags)](#310-quản-lý-khoản-thanh-toán-bổ-sung-và-đối-soát-hoàn-tiền-thủ-công-manual-review--refund-flags)
- [CHƯƠNG 4: QUY TRÌNH TÍCH HỢP LIÊN DỊCH VỤ TICKET & PAYMENT](#chương-4-quy-trình-tích-hợp-liên-dịch-vụ-ticket--payment)
  - [4.1. Kịch bản 1: Đặt vé và Thanh toán Thành công (Happy Path)](#41-kịch-bản-1-đặt-vé-và-thanh-toán-thành-công-happy-path)
  - [4.2. Kịch bản 2: Người dùng Chủ động Hủy Thanh toán trên Cổng VNPay](#42-kịch-bản-2-người-dùng-chủ-động-hủy-thanh-toán-trên-cổng-vnpay)
  - [4.3. Kịch bản 3: Thanh toán Thành công nhưng Ticket Service Tạm thời Offline (Outage Recovery)](#43-kịch-bản-3-thanh-toán-thành-công-nhưng-ticket-service-tạm-thời-offline-outage-recovery)
  - [4.4. Kịch bản 4: Hai Lượt Thanh toán Đồng thời trên Cùng Một Đơn vé (Multiple Attempts Race)](#44-kịch-bản-4-hai-lượt-thanh-toán-đồng-thời-trên-cùng-một-đơn-vé-multiple-attempts-race)
  - [4.5. Kịch bản 5: Đơn vé Đã Hủy nhưng Nhận Callback SUCCESS Đến Muộn (Late Payment Protection)](#45-kịch-bản-5-đơn-vé-đã-hủy-nhưng-nhận-callback-success-đến-muộn-late-payment-protection)
- [CHƯƠNG 5: CƠ SỞ DỮ LIỆU VÀ MÁY TRẠNG THÁI](#chương-5-cơ-sở-dữ-liệu-và-máy-trạng-thái)
  - [5.1. Phân định Quyền Sở hữu Dữ liệu (Database Ownership & Schema Details)](#51-phân-định-quyền-sở-hữu-dữ-liệu-database-ownership--schema-details)
  - [5.2. Máy Trạng thái Chuẩn Hóa Nghiệp vụ (State Machine & Transition Rules)](#52-máy-trạng-thái-chuẩn-hóa-nghiệp-vụ-state-machine--transition-rules)
  - [5.3. Sơ đồ Chuyển dịch Trạng thái (Mermaid State Diagram)](#53-sơ-đồ-chuyển-dịch-trạng-thái-mermaid-state-diagram)
  - [5.4. Luồng Dữ liệu Toàn diện (Data Flow Diagram)](#54-luồng-dữ-liệu-toàn-diện-data-flow-diagram)
- [CHƯƠNG 6: CƠ CHẾ BẢO MẬT VÀ TOÀN VẸN GIAO DỊCH](#chương-6-cơ-chế-bảo-mật-và-toàn-vẹn-giao-dịch)
  - [6.1. Xác thực Phân tán JWT và Phân quyền RBAC (Role-Based Access Control)](#61-xác-thực-phân-tán-jwt-và-phân-quyền-rbac-role-based-access-control)
  - [6.2. Kiểm soát Quyền Sở hữu Đơn vé & Chống Khai thác IDOR](#62-kiểm-soát-quyền-sở-hữu-đơn-vé--chống-khai-thác-idor)
  - [6.3. Xác thực Giao tiếp Nội bộ với X-Internal-Secret (Fail-Closed)](#63-xác-thực-giao-tiếp-nội-bộ-với-x-internal-secret-fail-closed)
  - [6.4. Định giá Vé Phía Máy chủ (Server-side Pricing) và Chống Gian lận Giá](#64-định-giá-vé-phía-máy-chủ-server-side-pricing-và-chống-gian-lận-giá)
  - [6.5. Bảo mật Chữ ký Số Cổng Thanh toán VNPay (HMAC-SHA512)](#65-bảo-mật-chữ-ký-số-cổng-thanh-toán-vnpay-hmac-sha512)
  - [6.6. Chống Double Booking tại Tầng CSDL (MySQL Named Locks & FOR UPDATE)](#66-chống-double-booking-tại-tầng-csdl-mysql-named-locks--for-update)
  - [6.7. Ràng buộc Toàn vẹn Tài chính (Idempotency, Terminal Shield & Bound Attempt Protection)](#67-ràng-buộc-toàn-vẹn-tài-chính-idempotency-terminal-shield--bound-attempt-protection)
  - [6.8. Phân tích Rủi ro Kỹ thuật & Giới hạn Biên của Hệ thống](#68-phân-tích-rủi-ro-kỹ-thuật--giới-hạn-biên-của-hệ-thống)
- [CHƯƠNG 7: DANH SÁCH API VÀ KẾT QUẢ KIỂM THỬ THỰC TẾ](#chương-7-danh-sách-api-và-kết-quả-kiểm-thử-thực-tế)
  - [7.1. Danh mục API Chi tiết của Ticket Service](#71-danh-mục-api-chi-tiết-của-ticket-service)
  - [7.2. Danh mục API Chi tiết của Payment Service](#72-danh-mục-api-chi-tiết-của-payment-service)
  - [7.3. Tổng hợp Kết quả Kiểm thử Tự động (109/109 Tests Pass)](#73-tổng-hợp-kết-quả-kiểm-thử-tự-động-109109-tests-pass)
  - [7.4. Kịch bản Demo Chức năng Trực tiếp Cho Buổi Bảo vệ (9 Bước)](#74-kịch-bản-demo-chức-năng-trực-tiếp-cho-buổi-bảo-vệ-9-bước)
- [CHƯƠNG 8: TỔNG KẾT VÀ NỘI DUNG THUYẾT TRÌNH BẢO VỆ ĐỒ ÁN](#chương-8-tổng-kết-và-nội-dung-thuyết-trình-bảo-vệ-đồ-án)
  - [8.1. Bảng So sánh Toàn diện: Ticket Service vs Payment Service](#81-bảng-so-sánh-toàn-diện-ticket-service-vs-payment-service)
  - [8.2. 6 Điểm Nổi bật Kỹ thuật Đắt giá Nhất Khi Trình bày Trước Hội đồng](#82-6-điểm-nổi-bật-kỹ-thuật-đắt-giá-nhất-khi-trình-bày-trước-hội-đồng)
  - [8.3. Hạn chế Kỹ thuật và Hướng Phát triển Mở rộng (Future Work)](#83-hạn-chế-kỹ-thuật-và-hướng-phát-triển-mở-rộng-future-work)
  - [8.4. Dàn ý Thuyết trình Bảo vệ Đồ án Tốt nghiệp (10–15 Phút)](#84-dàn-ý-thuyết-trình-bảo-vệ-đồ-án-tốt-nghiệp-1015-phút)
  - [8.5. 5 Câu hỏi Hóc búa của Hội đồng Giám khảo & Câu trả lời Mẫu Chuẩn Kỹ thuật](#85-5-câu-hỏi-hóc-búa-của-hội-đồng-giám-khảo--câu-trả-lời-mẫu-chuẩn-kỹ-thuật)

---

# CHƯƠNG 1: TỔNG QUAN TICKET SERVICE & PAYMENT SERVICE

## 1.1. Bối cảnh & Vai trò của Ticket Service trong MovieLoom

Trong nền tảng thương mại điện tử đặt vé rạp chiếu phim MovieLoom, **Ticket Service (Port 8002)** đóng vai trò là dịch vụ nghiệp vụ cốt lõi (Core Domain Service) quản lý toàn bộ vòng đời của rạp, suất chiếu, ghế ngồi và đơn đặt vé của khách hàng.

Nhiệm vụ chính của Ticket Service:
1. **Quản lý danh mục rạp chiếu & phòng chiếu:** Cung cấp thông tin địa lý, danh sách cụm rạp, các loại phòng chiếu hiện đại (STANDARD, VIP, SWEETBOX, IMAX, 4DX, PREMIUM) cùng kích thước sơ đồ ghế tương ứng.
2. **Cung cấp lịch chiếu & suất chiếu:** Định vị suất chiếu theo phim, ngày chiếu và khung giờ chiếu hợp lệ.
3. **Quản lý sơ đồ ghế & kiểm soát ghế trống thời gian thực:** Hiển thị vị trí ghế, giá niêm yết theo từng hạng ghế, tính toán trạng thái ghế (ghế trống, ghế đang chờ thanh toán, ghế đã bán) nhằm ngăn chặn việc đặt trùng lặp.
4. **Tạo và quản lý đơn đặt vé (Booking Lifecycle):** Khởi tạo đơn đặt vé với cơ chế khóa đồng thời (concurrency locking), áp dụng định giá chuẩn hóa từ máy chủ (Server-side Pricing), quản lý trạng thái vé (`PENDING_PAYMENT`, `CONFIRMED`, `CANCELLED`).
5. **Cung cấp dữ liệu quản trị & báo cáo doanh thu:** Cho phép ban quản trị rạp chiếu tra cứu, lọc danh sách vé và tổng hợp chỉ số tài chính (KPIs) dựa trên doanh thu thực tế đã thanh toán.

## 1.2. Bối cảnh & Vai trò của Payment Service trong Quy trình Thanh toán

**Payment Service (Port 8004)** được thiết kế chuyên biệt như một **Bộ xử lý thanh toán tài chính độc quyền (Single Payment Processor)** cho toàn bộ hệ sinh thái MovieLoom. Dịch vụ này phụ trách kết nối, giao tiếp và đồng bộ với cổng thanh toán điện tử VNPay (phiên bản Sandbox v2.1.0).

Nhiệm vụ chính của Payment Service:
1. **Khởi tạo giao dịch & sinh URL thanh toán có chữ ký số:** Tiếp nhận yêu cầu thanh toán cho đơn vé, tạo bản ghi lượt thanh toán (`payment attempt`), sinh tham số và ký số mật mã theo chuẩn HMAC-SHA512 để điều hướng khách hàng sang cổng VNPay an toàn.
2. **Tiếp nhận & thẩm tra callback từ VNPay:** Xử lý cả hai kênh callback của VNPay gồm: **Return URL** (khi trình duyệt người dùng quay lại ứng dụng) và **IPN Webhook** (kênh thông báo tự động Server-to-Server ngầm định).
3. **Bảo toàn sổ cái giao dịch tài chính (Financial Ledger):** Sở hữu độc quyền bảng `payment_transactions`, ghi nhận trung thực mọi biến động tiền tệ từ lúc khởi tạo (`INITIATED`), thanh toán thành công (`SUCCESS`) đến khi thất bại hoặc người dùng hủy giao dịch (`FAILED`).
4. **Đồng bộ liên dịch vụ & giải phóng ghế:** Thông báo kết quả thanh toán sang Ticket Service thông qua kênh HTTP nội bộ bảo mật (`POST /internal/bookings/:id/confirm-payment`) để hoàn tất xuất vé hoặc giải phóng ghế.
5. **Chống xử lý trùng (Idempotency) & bảo vệ giao dịch:** Ngăn chặn các cuộc tấn công phát lại (replay attack), xử lý an toàn các callback đồng thời, bảo vệ trạng thái kết thúc (`Terminal SUCCESS Shield`), và tự động kích hoạt cơ chế đối soát (`Reconciliation Worker`) khi dịch vụ đặt vé gặp sự cố mạng tạm thời.

## 1.3. Lý do Tách Rời Hai Microservice (Architectural Rationale)

Trước giai đoạn tái cấu trúc, nghiệp vụ thanh toán nằm gộp trong Ticket Service. Việc tách Payment Service thành một microservice độc lập xuất phát từ 4 động lực kiến trúc then chốt:

1. **Cô lập ranh giới bảo mật tài chính (Security Boundary):**
   - Khóa bí mật giao dịch VNPay (`VNPAY_HASH_SECRET`, `VNPAY_TMN_CODE`) là tài nguyên đặc biệt nhạy cảm. Khi tách riêng, chỉ Payment Service nắm giữ bí mật này. Ticket Service, Gateway và Frontend hoàn toàn không có quyền tiếp cận khóa bí mật, giảm thiểu tối đa diện tích bề mặt tấn công (attack surface).
2. **Tách biệt tải đọc/ghi và tần suất truy cập (Scalability & Traffic Segregation):**
   - Người dùng xem rạp, duyệt lịch chiếu, kiểm tra sơ đồ ghế với tần suất gấp hàng chục lần so với số lượt thực tế bấm thanh toán. Tách hai service cho phép mở rộng (scale) độc lập: Ticket Service mở rộng để chịu tải đọc sơ đồ ghế, trong khi Payment Service được tối ưu cho các giao dịch tài chính yêu cầu độ trễ thấp và tính toàn vẹn cao.
3. **Cô lập sự cố & tăng cường tính sẵn sàng (Fault Isolation & High Availability):**
   - Nếu cổng thanh toán VNPay gặp trục trặc, bảo trì định kỳ hoặc kết nối mạng ra Internet bị nghẽn, sự cố này chỉ ảnh hưởng cục bộ tới Payment Service. Người dùng vẫn duyệt phim, xem lịch chiếu và khởi tạo đơn đặt vé bình thường trên Ticket Service mà không bị sập toàn bộ hệ thống.
4. **Độc lập chu kỳ triển khai & tuân thủ kiểm toán (Independent Deployment & Audit Compliance):**
   - Logic tài chính và đối soát có chu kỳ cập nhật khác với giao diện chọn ghế hay khuyến mãi. Sổ cái giao dịch tài chính (`payment_transactions`) cần được lưu trữ nghiêm ngặt phục vụ kiểm toán kế toán, tách biệt hoàn toàn khỏi dữ liệu vé thường xuyên bị hủy hoặc hết hạn.

## 1.4. Nguyên tắc Thiết kế: Single Responsibility, Single Processor & Data Ownership

Hệ thống tuân thủ triệt để 3 nguyên tắc vàng trong kiến trúc Microservices:

| Nguyên tắc | Định nghĩa trong MovieLoom | Cách thức áp dụng cụ thể |
|---|---|---|
| **Single Responsibility** | Mỗi microservice chỉ giải quyết một bài toán nghiệp vụ duy nhất. | - Ticket Service chỉ tập trung quản lý ghế, suất chiếu và trạng thái đơn vé.<br>- Payment Service chỉ tập trung xử lý giao dịch tiền tệ và cổng VNPay. |
| **Single Processor** | Duy nhất một thành phần trong toàn bộ hệ sinh thái được phép thực hiện một tác vụ nghiệp vụ đặc thù. | - **Payment Service là Bộ xử lý thanh toán DUY NHẤT:** Chỉ Payment Service ký HMAC-SHA512, sinh URL VNPay, thẩm tra callback và ghi nhận giao dịch.<br>- Ticket Service không tự sinh URL VNPay cục bộ, không giữ secret key, và đóng vai trò Compatibility Proxy chuyển tiếp `/payments/*` sang Payment Service. |
| **Data Ownership** | Mỗi bảng CSDL thuộc quyền sở hữu độc quyền của đúng một microservice. Dịch vụ khác không được phép đọc/ghi trực tiếp qua SQL. | - **Ticket Service sở hữu độc quyền:** `bookings`, `booking_seats`.<br>- **Payment Service sở hữu độc quyền:** `payment_transactions`.<br>- Mọi tương tác thay đổi trạng thái vé hoặc kiểm tra thông tin vé bắt buộc phải thông qua API nội bộ (`/internal/bookings/*`) có xác thực token bí mật `X-Internal-Secret`. |

## 1.5. Mô hình Phối hợp Hệ thống: Frontend — Gateway — Ticket — Payment — MySQL

1. **Frontend-Web (Port 5173 - React / Vite):**
   - Cung cấp giao diện trực quan cho người dùng: chọn phim, chọn rạp, chọn suất chiếu, click ghế trên sơ đồ rạp và chuyển hướng sang cổng thanh toán VNPay Sandbox.
2. **Spring Cloud Gateway (Port 8080):**
   - Đóng vai trò Reverse Proxy & API Gateway tập trung.
   - Định tuyến `/cinemas/**`, `/showtimes/**`, `/bookings/**`, `/api/v1/tickets/**` -> **Ticket Service (8002)**.
   - Định tuyến `/payments/**`, `/api/v1/payments/**` -> **Payment Service (8004)**.
   - Xử lý CORS tập trung và chuyển tiếp client IP thực tế (`X-Forwarded-For`).
3. **Ticket Service (Port 8002 - Node.js Express):**
   - Xử lý nghiệp vụ chọn rạp, suất chiếu, định giá ghế, khóa ghế và lưu đơn vé.
   - Khi cần tạo URL thanh toán, gửi request HTTP nội bộ sang Payment Service.
   - Khi nhận callback thanh toán từ Payment Service, cập nhật trạng thái đơn vé và ghế trong một local transaction CSDL nguyên tử.
4. **Payment Service (Port 8004 - Node.js Express):**
   - Tạo URL thanh toán VNPay Sandbox có chữ ký số HMAC-SHA512.
   - Nhận Return URL và IPN webhook từ VNPay, xác thực chữ ký và số tiền.
   - Gọi Ticket Service qua API nội bộ để cập nhật trạng thái vé và giải phóng ghế khi thất bại.
   - Chạy nền tiến trình đối soát tự động (`Reconciliation Worker`).
5. **Cơ sở dữ liệu MySQL (`movieloom_db` / `movieloom_test_db`):**
   - Lưu trữ bền vững dữ liệu với phân định schema rành mạch.

---

## 1.6. Sơ đồ Kiến trúc Hệ thống (Mermaid Architecture Diagram)

```mermaid
flowchart TD
    subgraph Clients["Tầng Client & Cổng Giao tiếp"]
        FE["Frontend Web (React/Vite)\nhttp://localhost:5173"]
        VNPAY["Cổng Thanh toán VNPay Sandbox\nhttps://sandbox.vnpayment.vn"]
    end

    subgraph GatewayLayer["Tầng API Gateway"]
        GW["Spring Cloud Gateway\nhttp://localhost:8080"]
    end

    subgraph Microservices["Tầng Dịch vụ Nghiệp vụ (Microservices)"]
        direction TB
        
        subgraph TicketMS["Ticket Service (Port 8002)"]
            TS_Cinemas["Routes: /cinemas\nTra cứu Rạp & Phòng chiếu"]
            TS_Showtimes["Routes: /showtimes\nLịch chiếu & Sơ đồ Ghế"]
            TS_Bookings["Routes: /bookings\nTạo vé, Hủy vé, Tra cứu vé"]
            TS_Admin["Routes: /admin\nThống kê & Quản trị vé"]
            TS_Internal["Routes: /internal\nXác nhận vé & Thông tin đơn"]
            TS_Proxy["Routes: /payments\nCompatibility Adapter Proxy"]
        end

        subgraph PaymentMS["Payment Service (Port 8004)"]
            PS_CreateUrl["POST /payments/create-url\nKhởi tạo Giao dịch & Attempt"]
            PS_Return["GET /payments/vnpay-return\nXử lý Return Callback"]
            PS_Ipn["GET /payments/vnpay-ipn\nXử lý Server Webhook IPN"]
            PS_Recon["POST /payments/reconcile\nĐối soát Tự động & Quét lỗi"]
            PS_Internal["Routes: /internal\nTra cứu Giao dịch Tài chính"]
            PS_VnpayUtil["Utils: vnpay.js\nKý & Kiểm tra HMAC-SHA512"]
        end
    end

    subgraph DatabaseLayer["Tầng Lưu trữ Bền vững (MySQL Database)"]
        DB_Ticket[("Bảng sở hữu bởi Ticket Service\n- bookings\n- booking_seats")]
        DB_Payment[("Bảng sở hữu bởi Payment Service\n- payment_transactions")]
    end

    %% Client calls Gateway
    FE -->|/cinemas, /showtimes, /bookings| GW
    FE -->|POST /payments/create-url| GW
    FE -->|Chuyển hướng thanh toán| VNPAY
    VNPAY -->|Redirect Return URL qua trình duyệt| FE
    FE -->|GET /payments/vnpay-return| GW
    VNPAY -->|Webhook IPN Server-to-Server (GET /payments/vnpay-ipn)| GW

    %% Gateway routes
    GW -->|/cinemas/**, /showtimes/**, /bookings/**| TicketMS
    GW -->|POST /payments/create-url| PS_CreateUrl
    GW -->|GET /payments/vnpay-return| PS_Return
    GW -->|GET /payments/vnpay-ipn| PS_Ipn
    GW -->|POST /payments/reconcile| PS_Recon

    %% Compatibility Proxy
    TS_Proxy -.->|Chuyển tiếp yêu cầu thanh toán /payments/*| PaymentMS

    %% Inter-service HTTP Communication
    TS_Bookings ==>|POST /internal/payments/create-url\nX-Internal-Secret| PS_CreateUrl
    PS_CreateUrl -.->|GET /internal/bookings/:id\nX-Internal-Secret| TS_Internal
    PS_Return ==>|POST /internal/bookings/:id/confirm-payment\nX-Internal-Secret| TS_Internal
    PS_Ipn ==>|POST /internal/bookings/:id/confirm-payment\nX-Internal-Secret| TS_Internal
    PS_Recon ==>|POST /internal/bookings/:id/confirm-payment\nX-Internal-Secret| TS_Internal

    %% Database connections
    TicketMS -->|Độc quyền đọc/ghi| DB_Ticket
    PaymentMS -->|Độc quyền đọc/ghi| DB_Payment
```

---

# CHƯƠNG 2: CHỨC NĂNG CỦA TICKET SERVICE (PORT 8002)

## 2.1. Quản lý Rạp chiếu phim (Cinemas Management)
- **Mục đích nghiệp vụ:** Cung cấp thông tin các rạp chiếu phim trong hệ thống MovieLoom, hỗ trợ người dùng tìm rạp theo thành phố hoặc quận/huyện để chuẩn bị chọn suất chiếu.
- **Người sử dụng:** Khách hàng (khách vãng lai hoặc đã đăng nhập), Frontend Web.
- **API Endpoints:**
  - `GET /cinemas`: Lấy danh sách rạp, hỗ trợ lọc theo tham số query `city` (ví dụ: `?city=Hà+Nội`).
  - `GET /cinemas/:id`: Lấy chi tiết thông tin của 1 rạp cụ thể kèm danh sách phòng chiếu (`halls`).
- **Xử lý kỹ thuật:**
  - Nguồn dữ liệu: Quản lý tại [ticket-service/data/cinemas.js](../ticket-service/data/cinemas.js) và bộ điều hướng [ticket-service/routes/cinemas.js](../ticket-service/routes/cinemas.js).
  - Trả về danh sách rạp gồm các trường: `id`, `name`, `brand` (CGV, BHD, Lotte...), `address`, `city`, `district`, `phone`, và số lượng phòng chiếu `hallCount`.

## 2.2. Quản lý Phòng chiếu và Suất chiếu (Showtimes & Halls Management)
- **Mục đích nghiệp vụ:** Cho phép người dùng tra cứu lịch chiếu phim theo rạp, theo phim và ngày chiếu.
- **API Endpoints:**
  - `GET /showtimes?cinemaId=xxx&movieId=yyy&date=YYYY-MM-DD`: Tra cứu suất chiếu.
- **Quy chuẩn mã suất chiếu (Showtime ID Format):**
  - Hệ thống áp dụng cấu trúc mã hóa chuẩn:  
    `st_{cinemaId}_{hallId}_{movieId}_{date}_{slotRaw}`  
    *Ví dụ thực tế:* `st_cgv-vincom-ba-trieu_hall-1_550_2026-11-20_1400` đại diện cho: Rạp CGV Vincom Bà Triệu, Phòng chiếu Hall 1, Mã phim 550, Ngày 20/11/2026, Suất 14:00.
- **Kiểm soát tính hợp lệ phía máy chủ:**
  - Quản lý tại [ticket-service/services/showtimeService.js](../ticket-service/services/showtimeService.js).
  - Kiểm tra khung giờ hợp lệ (`VALID_SLOTS`) theo từng loại phòng:
    - `IMAX`: 10:00, 13:00, 16:30, 20:00.
    - `VIP`: 11:30, 14:30, 18:00, 21:00.
    - `STANDARD`: 09:30, 11:45, 14:00, 16:15, 18:30, 20:45, 22:15.
  - Kiểm tra thời gian thực: Chặn đặt vé cho các suất chiếu ở quá khứ (`date < today` hoặc ngày hôm nay nhưng `slot < nowTime`).

## 2.3. Xem Sơ đồ Ghế và Trạng thái Ghế Suất chiếu (Seat Map & Status Inspection)
- **Mục đích nghiệp vụ:** Hiển thị sơ đồ ghế của phòng chiếu tương ứng với suất chiếu, phân loại màu sắc giữa ghế còn trống và ghế đã có người giữ.
- **API Endpoint:** `GET /showtimes/:id/seats`.
- **Cơ chế xác định trạng thái ghế:**
  1. Dịch mã `showtimeId` để xác định cấu hình phòng chiếu (`rows`, `cols`, `hallType`, giá vé cơ sở).
  2. **Truy vấn CSDL thực tế:** Thực hiện truy vấn vào bảng `booking_seats` của MySQL:
     ```sql
     SELECT seat_code FROM booking_seats 
     WHERE showtime_id = ? AND status IN ('CONFIRMED', 'PENDING_PAYMENT')
     ```
  3. Mọi ghế có mặt trong kết quả truy vấn trên đều được đánh dấu là `status: "BOOKED"`.
  4. Hệ thống kết hợp thuật toán giả lập nền (Seed-based Simulation ~30%) để tạo cảm giác rạp chiếu sống động khi chạy môi trường demo.
  5. Trả về mảng danh sách ghế với đầy đủ thông tin: `code` (ví dụ `A1`, `B5`), `row`, `col`, `type` (STANDARD, VIP, SWEETBOX, IMAX, 4DX), `price`, và `status` (`AVAILABLE` hoặc `BOOKED`).

> **Lưu ý kỹ thuật quan trọng về Trạng thái Ghế giữa API và Database (Fix 6):**  
> - **Tầng hiển thị / API (`GET /showtimes/:id/seats`):** Trả về hai giá trị `AVAILABLE` (ghế còn trống) hoặc `BOOKED` (ghế không khả dụng). Giá trị `BOOKED` là trạng thái hiển thị được tính toán động (dynamic presentation status), đại diện cho tất cả các ghế đang có mặt trong bảng `booking_seats` với trạng thái `PENDING_PAYMENT` hoặc `CONFIRMED` (cùng các ghế mô phỏng nền ~30%).  
> - **Tầng lưu trữ CSDL (Bảng `booking_seats`):** **Không lưu trữ chuỗi `'BOOKED'`**, mà tuân thủ nghiêm ngặt máy trạng thái nghiệp vụ chuẩn gồm 3 giá trị: `PENDING_PAYMENT` (đang tạm giữ chờ thanh toán), `CONFIRMED` (đã thanh toán thành công) và `CANCELLED` (đã hủy / giải phóng ghế).

## 2.4. Tạo Đơn Đặt vé và Giữ Ghế (Booking Creation & Seat Allocation)
- **Mục đích nghiệp vụ:** Cho phép người dùng đăng nhập chọn ghế, khóa giữ ghế và nhận liên kết thanh toán VNPay.
- **API Endpoint:** `POST /bookings` (Yêu cầu JWT Bearer Token).
- **Quy trình 10 bước xử lý chuẩn xác:**
  1. **Xác thực danh tính (Authentication):** Middleware `requireAuth` giải mã JWT Token, trích xuất `userId` và `role`.
  2. **Kiểm tra IDOR (Insecure Direct Object Reference):** Nếu client gửi `userId` trong body khác với `userId` trong token và không phải quyền `ADMIN`, hệ thống từ chối ngay với HTTP 403 Forbidden.
  3. **Kiểm soát phương thức thanh toán:** Khách hàng thông thường chỉ được phép chọn `paymentMethod: 'VNPAY'` (trạng thái vé ban đầu: `PENDING_PAYMENT / UNPAID`). Phương thức `DIRECT` (xác nhận ngay `CONFIRMED / PAID`) chỉ dành riêng cho quyền `ADMIN` tại quầy.
  4. **Tra cứu suất chiếu đáng tin cậy (`lookupShowtime`):** Xác minh suất chiếu tồn tại, đúng cấu hình phòng chiếu và chưa qua giờ chiếu.
  5. **Định giá ghế phía máy chủ (`validateAndPriceSeats`):**
     - Giới hạn tối đa 8 ghế cho 1 đơn đặt vé.
     - Kiểm tra không có ghế trùng lặp trong mảng yêu cầu.
     - Kiểm tra tọa độ hàng (A-Z) và cột nằm trong giới hạn phòng chiếu.
     - Tính toán đơn giá chính thức phía máy chủ theo từng loại ghế (STANDARD, VIP, SWEETBOX, IMAX, 4DX).
     - Phát hiện can thiệp giá (`Price Tampering`): Nếu tổng tiền client gửi lên khác tổng tiền máy chủ tính toán, từ chối với HTTP 400 Bad Request.
  6. **Khóa đồng thời phòng ngừa Double Booking (MySQL GET_LOCK):**
     - Lấy khóa định danh suất chiếu: `SELECT GET_LOCK('st_lock_{showtimeId}', 5)`. Khóa này đảm bảo tại một thời điểm chỉ có 1 request được kiểm tra và ghi nhận ghế cho suất chiếu đó.
  7. **Khóa bản ghi ghế (Row-Level Locking `FOR UPDATE`):**
     - Mở Transaction MySQL, thực hiện truy vấn:
       ```sql
       SELECT seat_code FROM booking_seats 
       WHERE showtime_id = ? AND seat_code IN (?) AND status IN ('CONFIRMED', 'PENDING_PAYMENT') 
       FOR UPDATE
       ```
     - Nếu phát hiện bất kỳ ghế nào đã bị đặt, Rollback ngay và trả về HTTP 409 Conflict cùng danh sách ghế bị xung đột.
  8. **Ghi bản ghi đơn vé & chi tiết ghế:**
     - Sinh mã đơn vé có entropy cao: `BK{Date.now().toString(36)}{randomHex}` (ví dụ: `BKMWI3ZBREFEF03B`).
     - Sinh mã QR vé: `MLOOM-{bookingId}`.
     - `INSERT INTO bookings`: Lưu thông tin vé với `status = 'PENDING_PAYMENT'`, `payment_status = 'UNPAID'`.
     - `INSERT INTO booking_seats`: Ghi nhận từng ghế với `status = 'PENDING_PAYMENT'`.
     - `COMMIT` transaction và giải phóng Named Lock (`RELEASE_LOCK`).
  9. **Yêu cầu tạo URL thanh toán từ Payment Service:**
     - Ticket Service gọi sang Payment Service qua API nội bộ:
       `POST http://localhost:8004/internal/payments/create-url` với Header `X-Internal-Secret`.
     - Payment Service tạo attempt, lưu `INITIATED`, ký HMAC-SHA512 và trả về `paymentUrl`.
  10. **Phản hồi cho Client:**
      - Trả về HTTP 201 Created kèm đối tượng `booking` và `paymentUrl`.
      - **Khả năng chịu lỗi (Fault-Tolerance):** Nếu Payment Service tạm thời offline, Ticket Service vẫn bảo lưu đơn vé ở trạng thái `PENDING_PAYMENT`, trả về `paymentUrl: null` cùng cờ `canRetryPayment: true` để người dùng có thể tạo lại link thanh toán sau. Ticket Service **không tự ý ký URL cục bộ**.

## 2.5. Xem và Tra cứu Đơn Đặt vé (Booking Retrieval & History)
- **Mục đích nghiệp vụ:** Cho phép người dùng theo dõi lịch sử vé đã đặt, xem mã QR vé để vào rạp chiếu; cho phép quản trị viên tra cứu vé khách hàng.
- **API Endpoints:**
  - `GET /bookings`: Lấy danh sách vé. Người dùng thông thường chỉ xem được vé của chính mình. Admin có thể xem toàn bộ hoặc lọc theo `?userId=xxx`.
  - `GET /bookings/:id`: Xem chi tiết 1 đơn vé. Kiểm tra quyền sở hữu nghiêm ngặt: chỉ chủ đơn vé hoặc Admin mới có quyền truy cập (chống IDOR).
- **Hàm chuyển đổi dữ liệu (`mapBookingRow`):**
  - Chuyển đổi các cột snake_case từ CSDL MySQL sang định dạng camelCase chuẩn cho Frontend.
  - Parse chuỗi JSON `seats` thành mảng đối tượng ghế hoàn chỉnh.

## 2.6. Hủy Đơn Đặt vé và Giải phóng Ghế (Booking Cancellation & Seat Release)
- **Mục đích nghiệp vụ:** Cho phép người dùng hủy đơn vé đang chờ thanh toán nếu đổi ý, hoặc quản trị viên hủy đơn vé theo yêu cầu.
- **API Endpoint:** `DELETE /bookings/:id` (Yêu cầu JWT Bearer Token).
- **Ràng buộc máy trạng thái (Strict State Machine):**
  - **Chặn hủy vé đã thanh toán:** Nếu `booking.payment_status === 'PAID'` hoặc `booking.status === 'CONFIRMED'`, hệ thống từ chối hủy với HTTP 400 và yêu cầu liên hệ quầy vé của rạp (do hệ thống thương mại trực tuyến cần quy trình đối soát hoàn tiền đặc thù).
  - Nếu vé đã `CANCELLED` trước đó, trả về HTTP 400 thông báo vé đã hủy.
- **Xử lý giao dịch CSDL nguyên tử:**
  - Mở Transaction và khóa `FOR UPDATE` bản ghi booking.
  - Cập nhật `bookings`: `status = 'CANCELLED', payment_status = 'FAILED', cancelled_at = NOW()`.
  - Cập nhật `booking_seats`: `status = 'CANCELLED' WHERE booking_id = ?`. Hành động này ngay lập tức đưa các ghế trở lại trạng thái khả dụng cho người dùng khác đặt.

## 2.7. Xác nhận Thanh toán Nội bộ từ Payment Service (Internal Payment Confirmation API)
- **Mục đích nghiệp vụ:** Điểm tiếp nhận kết quả thanh toán chính thức từ Payment Service sau khi đã thẩm tra chữ ký số VNPay.
- **API Endpoint:** `POST /internal/bookings/:id/confirm-payment`.
- **Cơ chế bảo mật:** Yêu cầu header `X-Internal-Secret` khớp với cấu hình hệ thống (Fail-Closed).
- **Quy trình xử lý giao dịch CSDL nguyên tử cục bộ (Local Atomic Database Transaction):**
  1. Khóa bản ghi `SELECT * FROM bookings WHERE id = ? FOR UPDATE`.
  2. **Kiểm tra Idempotent:** Nếu đơn vé đã ở trạng thái `payment_status === 'PAID'`, trả về ngay HTTP 200 `{ isAlreadyConfirmed: true }`, không ghi đè CSDL.
  3. **Bảo vệ vé đã hủy:** Nếu `status === 'CANCELLED'`, từ chối cập nhật với HTTP 400 `{ isCancelled: true }`. Không hồi sinh đơn vé đã bị hủy.
  4. **Đối chiếu số tiền:** Xác thực số tiền thanh toán thực nhận `totalAmount` khớp chính xác với giá trị đơn vé trong CSDL.
  5. **Nhánh Xác nhận Thành công (`PAID` & `CONFIRMED`):**
     - Kiểm tra tính duy nhất của mã giao dịch ngân hàng `paymentTransactionNo` (chống dùng trùng mã giao dịch giữa hai đơn vé khác nhau).
     - Cập nhật `bookings`: `status = 'CONFIRMED', payment_status = 'PAID', payment_transaction_no = ?, payment_bank_code = ?, payment_time = ?`.
     - Cập nhật toàn bộ ghế liên quan trong `booking_seats`: `status = 'CONFIRMED'`.
  6. **Nhánh Hủy Đơn Vé (`FAILED` & `CANCELLED`):**
     - Cập nhật `bookings`: `status = 'CANCELLED', payment_status = 'FAILED', cancelled_at = ?`.
     - Cập nhật `booking_seats`: `status = 'CANCELLED'`, giải phóng ghế.

## 2.8. Quản trị Đơn vé & Thống kê Doanh thu (Admin Operations & Revenue KPIs)
- **File triển khai:** [ticket-service/routes/admin.js](../ticket-service/routes/admin.js) (Toàn bộ router bảo vệ bằng middleware `requireAdmin`).
- **Các chức năng chính:**
  1. `GET /admin/bookings`: Phân trang dữ liệu, tìm kiếm đa trường (mã vé, tên phim, tên rạp, email người dùng, mã giao dịch), lọc theo `status`, `paymentStatus`, `cinemaId`.
  2. `GET /admin/stats`: Tính toán doanh thu và chỉ số KPI.
     - **Nguyên tắc kế toán nghiêm ngặt:** Doanh thu thực nhận chỉ được tính trên các đơn vé có đồng thời: `payment_status = 'PAID' AND status = 'CONFIRMED'`.
     - Thống kê biểu đồ doanh thu theo ngày (14 ngày gần nhất).
     - Thống kê doanh thu theo từng cụm rạp và top phim ăn khách.
  3. `PUT /admin/bookings/:id/status`: Cập nhật trạng thái vé có kiểm soát máy trạng thái (`validateBookingTransition`). Chặn Admin tự ý đánh dấu thanh toán thành công cho đơn vé VNPay mà không thông qua IPN/Return có chữ ký số.

## 2.9. Cơ chế Giữ Ghế, Hạn sử dụng và Chống Đặt trùng Ghế (Double Booking Prevention)

Trong môi trường thực tế, vấn đề đặt trùng ghế (Double Booking) là thách thức kỹ thuật lớn của hệ thống rạp chiếu phim khi nhiều người dùng cùng nhắm vào các vị trí ghế đẹp (hàng VIP, Sweetbox) trong cùng thời điểm.

Ticket Service giải quyết bài toán này qua cơ chế phối hợp 3 lớp:
1. **Lớp 1: Khóa định danh ứng dụng (MySQL Named Lock):**
   - Sử dụng hàm `GET_LOCK('st_lock_{showtimeId}', 5)` với thời gian timeout 5 giây. Khóa này tuần tự hóa (serialize) các request đặt vé cùng một suất chiếu, ngăn ngừa xung đột tranh chấp ở cấp độ ứng dụng.
2. **Lớp 2: Khóa dữ liệu hàng CSDL (Row-Level Locking `FOR UPDATE`):**
   - Đọc trạng thái ghế trong Transaction với điều kiện `status IN ('CONFIRMED', 'PENDING_PAYMENT') FOR UPDATE`. Nếu ghế đang được giữ bởi bất kỳ ai (dù mới chỉ đang chờ thanh toán), request sau lập tức bị phát hiện xung đột.
3. **Lớp 3: Giải phóng ghế và quản lý hạn giữ ghế:**
   - Khi ghế ở trạng thái `PENDING_PAYMENT`, ghế được xem là "tạm giữ" trong CSDL `booking_seats`.
   - **Phân biệt rành mạch giữa Booking Expiry và Cửa sổ Payment Attempt (Fix 2):**
     - **Booking `PENDING_PAYMENT` giữ ghế:** Ghế đã được lưu trong `booking_seats` với trạng thái `PENDING_PAYMENT` sẽ không thể bị đặt bởi khách hàng khác chừng nào trạng thái chưa chuyển sang `CANCELLED`.
     - **Cửa sổ 15 phút của Payment Attempt:** Trong Payment Service (`classifyOtherAttempts()`), một lượt thanh toán (`payment attempt`) có trạng thái `INITIATED` chỉ được coi là còn hoạt động (active) nếu được tạo trong vòng 15 phút (`ACTIVE_PAYMENT_ATTEMPT_MS = 15 * 60 * 1000`). Mục đích của cửa sổ này là bảo vệ người dùng không bị hủy đơn vé oan nếu họ bấm hủy ở một tab cũ nhưng vẫn đang tiếp tục thanh toán trên một tab mới tạo trong vòng 15 phút.
     - **Giới hạn thực tế mã nguồn (Không có job tự động hết hạn booking sau 15 phút):** Cửa sổ 15 phút của attempt trong Payment Service **không đồng nghĩa** với việc Ticket Service đã triển khai cơ chế tự động hủy booking sau 15 phút. Hiện tại, mã nguồn Ticket Service **chưa triển khai background cron/job** tự động quét để chuyển đơn vé `PENDING_PAYMENT` sang `CANCELLED` sau 15 phút.
     - **Cơ chế giải phóng ghế thực tế:** Do đó, ghế **chỉ được giải phóng** khi có sự kiện cụ thể kích hoạt:
       - Khách hàng bấm hủy trên ứng dụng (`DELETE /bookings/:id`).
       - Khách hàng hủy giao dịch trên cổng VNPay (`vnp_ResponseCode = '24'`), Payment Service gọi sang Ticket Service hủy vé (khi không còn attempt active nào khác).
       - Tiến trình đối soát của Payment Service (`Reconciliation Worker`) xử lý hoặc quản trị viên hủy qua Admin API.
       - **Ghế không tự động được giải phóng chỉ sau khi trôi qua 15 phút nếu không có các sự kiện trên.**

---

# CHƯƠNG 3: CHỨC NĂNG CỦA PAYMENT SERVICE (PORT 8004)

## 3.1. Khởi tạo Giao dịch Thanh toán (Payment Initialization)
- **Mục đích nghiệp vụ:** Nhận yêu cầu thanh toán từ Client hoặc Ticket Service, thẩm định thông tin đơn vé từ nguồn dữ liệu gốc đáng tin cậy trước khi phát hành giao dịch thanh toán.
- **Endpoint:** `POST /payments/create-url` (Public client) hoặc `POST /internal/payments/create-url` (Nội bộ Ticket Service).
- **Quy trình thẩm định an toàn:**
  1. Kiểm tra tham số đầu vào bắt buộc: `bookingId`.
  2. Sử dụng `ticketClient.getBooking(bookingId)` gọi sang Ticket Service qua cổng nội bộ 8002 để lấy thông tin đơn vé chính xác.
  3. Kiểm tra quyền sở hữu: Người yêu cầu phải là chủ đơn vé hoặc có vai trò `ADMIN`.
  4. Kiểm tra máy trạng thái đơn vé:
     - Nếu booking có `status === 'CANCELLED'`, từ chối tạo link thanh toán (HTTP 400).
     - Nếu booking đã `PAID` hoặc `CONFIRMED`, từ chối tạo link thanh toán (HTTP 400).

## 3.2. Tạo URL VNPay Sandbox v2.1.0 (VNPay URL Building & HMAC Signing)
- **Quy trình triển khai trong [paymentService.js](../payment-service/services/paymentService.js):**
  1. **Sinh mã Attempt ID duy nhất:** `txnId = generateTransactionId()` có tiền tố chuẩn `TX...` (ví dụ `TXMWI3ZDAL876C74`).
  2. **Lưu vết khởi tạo bền vững (Durable INITIATED Record):**
     - Thực hiện câu lệnh SQL:
       ```sql
       INSERT INTO payment_transactions
       (id, booking_id, user_id, amount, payment_method, status, created_at)
       VALUES (?, ?, ?, ?, 'VNPAY', 'INITIATED', NOW())
       ```
     - Bản ghi này đánh dấu một lượt thanh toán chính thức đã được mở ra trong sổ cái tài chính.
  3. **Định danh an toàn (`vnp_TxnRef = paymentAttemptId`):**
     - Gán giá trị `vnp_TxnRef` của VNPay bằng chính `txnId` nội bộ này, thay vì sử dụng trực tiếp `bookingId`. Điều này giúp phân biệt rõ ràng từng lần bấm thanh toán khác nhau của người dùng.
  4. **Ký số mật mã HMAC-SHA512 (`utils/vnpay.js`):**
     - Sắp xếp toàn bộ tham số VNPay theo thứ tự từ điển (alphabetical order).
     - Tạo chuỗi query string chuẩn hóa và băm bằng thuật toán HMAC-SHA512 với khóa bí mật `VNPAY_HASH_SECRET`.
     - Đính kèm mã băm vào trường `vnp_SecureHash` và tạo thành URL hoàn chỉnh trả về cho người dùng.

## 3.3. Xử lý VNPay Return URL Callback (Return URL Processing)
- **Mục đích nghiệp vụ:** Xử lý kết quả tức thì khi người dùng hoàn tất (hoặc hủy) thanh toán trên cổng VNPay và trình duyệt chuyển hướng quay lại MovieLoom.
- **Endpoint:** `GET /payments/vnpay-return`.
- **Các bước thực thi chi tiết:**
  1. **Thẩm tra chữ ký số (Checksum Verification):** Tách `vnp_SecureHash`, tái băm toàn bộ tham số gửi kèm và so sánh bằng thuật toán an toàn. Nếu sai lệch chữ ký, từ chối ngay lập tức với HTTP 400.
  2. **Phân giải định danh (`resolveAttemptAndBooking`):** Dựa vào `vnp_TxnRef` để tìm ra đúng `attemptId` và `bookingId`. Hỗ trợ cơ chế tương thích ngược (Legacy URLs có `vnp_TxnRef = bookingId`).
  3. **Đối chiếu số tiền (`Amount Verification`):** Kiểm tra `vnp_Amount / 100` khớp chính xác với `totalAmount` của đơn vé. Nếu sai lệch, từ chối giao dịch.
  4. **Xử lý theo trạng thái giao dịch:**
     - **Nếu thành công (`vnp_ResponseCode === '00'` và `vnp_TransactionStatus === '00'`):**
       - Lưu bản ghi giao dịch sang `SUCCESS` trong `payment_transactions`.
       - Gọi `ticketClient.confirmPayment()` sang Ticket Service để xác nhận vé `CONFIRMED / PAID`.
     - **Nếu thất bại hoặc người dùng hủy (`vnp_ResponseCode === '24'`):**
       - Lưu bản ghi giao dịch sang `FAILED` trong `payment_transactions`.
       - Kiểm tra an toàn: Nếu đơn vé vẫn còn lượt thanh toán khác đang hoạt động (`INITIATED` < 15 phút), **chặn hủy vé**. Nếu không còn attempt nào khác, gọi Ticket Service hủy vé và giải phóng ghế.

## 3.4. Xử lý Webhook VNPay IPN Server-to-Server (Instant Payment Notification)
- **Mục đích nghiệp vụ:** Kênh nhận thông báo kết quả thanh toán trực tiếp giữa máy chủ VNPay và máy chủ MovieLoom, đảm bảo dữ liệu không bị thất thoát ngay cả khi người dùng tắt trình duyệt trước khi Return URL kịp tải.
- **Endpoint:** `GET /payments/vnpay-ipn`.
- **So sánh Return URL và IPN:**

| Đặc tính so sánh | Return URL Callback (`/vnpay-return`) | IPN Webhook Server-to-Server (`/vnpay-ipn`) |
|---|---|---|
| **Phương thức truyền** | Qua chuyển hướng trình duyệt của người dùng (Browser Redirect). | Gọi trực tiếp từ hệ thống backend VNPay sang backend MovieLoom. |
| **Độ tin cậy** | Phụ thuộc vào kết nối mạng của client; người dùng có thể tắt tab bất ngờ. | Cực kỳ tin cậy; VNPay tự động retry nhiều lần nếu server chưa nhận được. |
| **Mục đích chính** | Cập nhật giao diện người dùng tức thì (hiển thị trang thanh toán thành công). | Đảm bảo tính toàn vẹn dữ liệu sổ cái và trạng thái vé trong CSDL. |
| **Định dạng phản hồi** | Trả về JSON hiển thị UI kết quả cho Frontend (HTTP 200/400/500). | Trả về mã phản hồi nghiệp vụ chuẩn VNPay: `{ RspCode, Message }`. |

- **Bảng mã phản hồi IPN chuẩn hóa của Payment Service:**
  - `RspCode: '00'`: Giao dịch thành công (Confirm Success).
  - `RspCode: '01'`: Không tìm thấy đơn vé hoặc sai lệch chủ sở hữu (Order not found).
  - `RspCode: '02'`: Đơn vé hoặc giao dịch đã được xác nhận trước đó (Order already confirmed / Idempotent).
  - `RspCode: '04'`: Số tiền không hợp lệ (Invalid amount).
  - `RspCode: '97'`: Chữ ký số không hợp lệ (Checksum failed).
  - `RspCode: '99'`: Lỗi CSDL nội bộ, cho phép VNPay retry sau (Database error).

## 3.5. Quản lý Lịch sử Giao dịch và Sổ cái Tài chính (Payment Ledger Management)
- Sổ cái `payment_transactions` được thiết kế phục vụ truy vết kế toán và bảo toàn dữ liệu tài chính.
- Các trường trọng yếu:
  - `id`: Mã attempt nội bộ (`TX...`).
  - `booking_id`: Liên kết đơn vé.
  - `amount`: Số tiền giao dịch.
  - `payment_transaction_no`: Mã giao dịch do cổng VNPay cấp (có ràng buộc `UNIQUE KEY`).
  - `status`: Vòng đời trạng thái: `INITIATED` -> `SUCCESS` hoặc `FAILED`.
  - `ticket_synced`: Đánh dấu đã đồng bộ trạng thái vé thành công sang Ticket Service hay chưa.
  - `sync_retry_count`: Số lần thử đồng bộ lại khi gặp sự cố mạng.
  - `raw_vnpay_params`: Lưu toàn bộ payload JSON từ cổng thanh toán để phục vụ đối soát pháp lý khi xảy ra tranh chấp.

## 3.6. Xử lý Thanh toán Thành công (Success Flow & Ticket Confirmation)
1. Thẩm tra chữ ký và dữ liệu hợp lệ.
2. Cập nhật bản ghi `payment_transactions` sang `status = 'SUCCESS'`, `ticket_synced = FALSE`.
3. Gửi HTTP Request sang Ticket Service:
   `POST /internal/bookings/:id/confirm-payment` kèm `paymentStatus: 'PAID', bookingStatus: 'CONFIRMED'`.
4. Nếu Ticket Service phản hồi thành công:
   - Đánh dấu `ticket_synced = TRUE` trong CSDL của Payment Service.
   - Trả kết quả thành công cho người dùng.

## 3.7. Xử lý Thanh toán Thất bại & Người dùng Hủy (Failure Flow & Cancellation Safety)
- Khi người dùng bấm "Hủy giao dịch" tại cổng VNPay (`vnp_ResponseCode = '24'`) hoặc giao dịch bị ngân hàng từ chối:
  1. Ghi nhận giao dịch thất bại bền vững vào bảng `payment_transactions` với `status = 'FAILED'`.
  2. **Khiên bảo vệ lượt thanh toán khác (`classifyOtherAttempts`):**
     - Đọc CSDL kiểm tra xem đơn vé có giao dịch `SUCCESS` nào khác không, hoặc còn attempt nào khác đang hoạt động (`INITIATED` tạo trong vòng 15 phút) không.
     - Nếu **CÒN** attempt active khác: **Không gửi lệnh hủy đơn vé**. Trả về thông báo thành công cho callback nhưng giữ nguyên vé để khách hàng tiếp tục thanh toán trên tab mới.
     - Nếu **KHÔNG CÒN** attempt nào khác: Gửi lệnh sang Ticket Service để chuyển booking và ghế sang `CANCELLED / FAILED`, trả ghế trống cho suất chiếu.

## 3.8. Cơ chế Idempotency và Chống Xử lý Trùng lặp (Idempotent Payment Processing)
1. **Ràng buộc khóa duy nhất `payment_transaction_no` (MySQL Unique Key):**
   - Đảm bảo một mã giao dịch từ VNPay không bao giờ bị ghi thành 2 bản ghi khác nhau trong CSDL.
2. **Khiên bảo vệ trạng thái kết thúc (Terminal SUCCESS Shield) & Thứ tự Gán SQL (Fix 1):**
   - Áp dụng kỹ thuật Conditional SQL UPDATE trực tiếp tại tầng CSDL trong `recordPaymentTransaction()`:
     ```sql
     UPDATE payment_transactions
     SET response_code = CASE WHEN status = 'SUCCESS' THEN response_code ELSE ? END,
         transaction_status = CASE WHEN status = 'SUCCESS' THEN transaction_status ELSE ? END,
         raw_vnpay_params = CASE WHEN status = 'SUCCESS' THEN raw_vnpay_params ELSE ? END,
         ticket_synced = CASE WHEN ticket_synced = 1 THEN 1 ELSE ? END,
         sync_retry_count = CASE WHEN status = 'SUCCESS' AND ? = 'FAILED' THEN sync_retry_count ELSE COALESCE(?, sync_retry_count) END,
         last_sync_error = CASE WHEN status = 'SUCCESS' AND ? = 'FAILED' THEN last_sync_error ELSE COALESCE(?, last_sync_error) END,
         status = CASE WHEN status = 'SUCCESS' THEN 'SUCCESS' ELSE ? END,
         updated_at = NOW()
     WHERE id = ?
     ```
   - Một giao dịch đã là `SUCCESS` thì một callback `FAILED` đến sau (do trễ mạng hoặc người dùng click lùi trình duyệt) **không thể downgrade** giao dịch thành `FAILED`.
3. **Phòng ngừa lỗi đánh giá Left-to-Right của MySQL:**
   - Theo chuẩn tài liệu MySQL, trong một câu lệnh `UPDATE` đơn bảng, các biểu thức gán sau mệnh đề `SET` được đánh giá tuần tự từ trái sang phải (Left-to-Right evaluation).
   - Nếu gán `status` ở đầu (`status = CASE WHEN status = 'SUCCESS' THEN 'SUCCESS' ELSE ? END`), khi một bản ghi đang là `FAILED` được cập nhật sang `SUCCESS`, giá trị `status` sẽ đổi thành `'SUCCESS'` ngay lập tức. Các biểu thức phía sau kiểm tra `CASE WHEN status = 'SUCCESS' ...` sẽ nhìn thấy giá trị `'SUCCESS'` mới thay vì giá trị `'FAILED'` ban đầu của hàng dữ liệu trước khi UPDATE, dẫn đến tính toán sai các cột metadata.
   - Do đó, việc đặt toàn bộ các cột metadata (`response_code`, `transaction_status`, `raw_vnpay_params`, `ticket_synced`, `sync_retry_count`, `last_sync_error`) lên trước và đặt `status` ở vị trí cuối cùng đảm bảo tất cả các điều kiện đều được đánh giá dựa trên trạng thái gốc của bản ghi trong CSDL.

## 3.9. Khôi phục Sự cố và Đối soát Tự động (Failure Recovery & Reconciliation Worker)
- **Tình huống sự cố:** Khách hàng thanh toán trừ tiền thành công tại VNPay, Payment Service ghi nhận `SUCCESS`, nhưng đúng lúc này Ticket Service bị sập nguồn hoặc mất mạng cục bộ (`ticket_synced = FALSE`).
- **Giải pháp xử lý:**
  1. **Thử lại tức thì bất đồng bộ (`triggerAsyncRetry`):**
     - Payment Service lập tức kích hoạt tiến trình chạy nền thử lại việc gọi sang Ticket Service theo thuật toán ngắt quãng tăng dần (Exponential Backoff): 2s, 5s, 10s, 30s.
  2. **Tiến trình đối soát định kỳ (`reconcilePendingTransactions` - Fix 5):**
     - Một Worker định kỳ (chạy mỗi **60 giây** trong môi trường runtime theo cấu hình `RECONCILE_INTERVAL_MS = 60 * 1000` tại `payment-service/server.js`, hoặc kích hoạt thủ công qua `POST /payments/reconcile`) quét toàn bộ các giao dịch có `ticket_synced = FALSE`.
     - Worker gọi lại Ticket Service để hoàn tất xác nhận vé và cập nhật `ticket_synced = TRUE`.
     - **Quy tắc an toàn trạng thái:** Nếu đơn vé đã ở trạng thái hủy trước đó ở Ticket Service, tiến trình đối soát **không tự ý hồi sinh vé**, mà đánh dấu giao dịch vào danh sách hoàn tiền thủ công.

## 3.10. Quản lý Khoản Thanh toán Bổ sung và Đối soát Hoàn tiền Thủ công (Manual Review & Refund Flags)
- Trong các tình huống hy hữu (Edge Cases) như:
  - Khách mở 2 tab và thanh toán thành công cả 2 lần cho cùng một đơn vé.
  - Khách thanh toán thành công nhưng đơn vé trước đó đã bị hủy (do khách chủ động hủy hoặc callback trước đó báo thất bại).
  - Cùng một attempt nhận mã giao dịch ngân hàng mới khác với mã ngân hàng cũ.
- **Cách thức xử lý của Payment Service:**
  - Hệ thống ghi nhận trung thực khoản tiền bổ sung vào CSDL, bảo toàn đầy đủ mã giao dịch ngân hàng và tham số VNPay.
  - Đánh dấu bản ghi với cờ nghiệp vụ: `sync_retry_count = 999` kèm mã lỗi rõ ràng:
    - `ADDITIONAL_SUCCESS_AFTER_PAID_REQUIRES_MANUAL_REFUND`
    - `BOOKING_ALREADY_CANCELLED_REQUIRES_MANUAL_REFUND`
    - `ATTEMPT_ALREADY_BOUND_TO_DIFFERENT_TRANSACTION_MANUAL_REFUND`
  - **Lưu ý quan trọng:** Hệ thống **đánh dấu và lưu vết để nhân viên kế toán/CSKH đối soát và chuyển khoản hoàn tiền thủ công cho khách hàng**, hệ thống **không tự ý kích hoạt hoàn tiền tự động qua API** do chính sách đối soát dòng tiền của rạp chiếu phim.

---

# CHƯƠNG 4: QUY TRÌNH TÍCH HỢP LIÊN DỊCH VỤ TICKET & PAYMENT

> **Nguyên tắc Phối hợp Dữ liệu Phân tán (Distributed Consistency Principle - Fix 3):**  
> Ticket Service và Payment Service là hai microservice độc lập, chạy trên 2 tiến trình Node.js riêng biệt và giao tiếp qua mạng nội bộ bằng HTTP REST (bảo vệ bằng header `X-Internal-Secret`). Hệ thống **không sử dụng một transaction MySQL duy nhất bao trùm hai service** (không dùng 2-Phase Commit phân tán). Thay vào đó, tính toàn vẹn được bảo đảm qua:  
> 1. **Giao dịch CSDL nguyên tử cục bộ (Local Atomic Database Transactions):** Mỗi service tự mở database transaction nội bộ khi thao tác với các bảng CSDL mà nó độc quyền sở hữu (`bookings`, `booking_seats` tại Ticket; `payment_transactions` tại Payment).  
> 2. **Tính nhất quán cuối cùng (Eventual Consistency):** Được duy trì thông qua các cơ chế: xác nhận thanh toán idempotent (`confirm-payment`), thử lại bất đồng bộ (Exponential Backoff Retry), và tiến trình đối soát chạy nền (`Reconciliation Worker`).

## 4.1. Kịch bản 1: Đặt vé và Thanh toán Thành công (Happy Path)

```mermaid
sequenceDiagram
    autonumber
    actor User as Khách hàng (Browser)
    participant TS as Ticket Service (8002)
    participant PS as Payment Service (8004)
    participant VN as Cổng VNPay Sandbox
    participant DB as MySQL Database

    User->>TS: 1. POST /bookings (Chọn ghế, suất chiếu)
    Note over TS: 2. GET_LOCK & FOR UPDATE<br/>Kiểm tra ghế trống, tính giá Server
    TS->>DB: 3. INSERT bookings (PENDING_PAYMENT)<br/>INSERT booking_seats (PENDING_PAYMENT)
    TS->>PS: 4. POST /internal/payments/create-url (X-Internal-Secret)
    PS->>DB: 5. INSERT payment_transactions (INITIATED, TX...)
    Note over PS: 6. Ký số HMAC-SHA512 với VNPAY_HASH_SECRET
    PS-->>TS: 7. Trả về paymentUrl
    TS-->>User: 8. HTTP 201 Created + paymentUrl
    User->>VN: 9. Chuyển hướng tới cổng thanh toán VNPay
    Note over VN: 10. Khách hàng nhập OTP / Thẻ ATM<br/>Trừ tiền thành công
    VN-->>User: 11. Redirect về Return URL
    User->>PS: 12. GET /payments/vnpay-return (vnp_TxnRef, vnp_SecureHash...)
    Note over PS: 13. Thẩm tra HMAC-SHA512 & Đối chiếu số tiền
    PS->>DB: 14. UPDATE payment_transactions (status='SUCCESS', ticket_synced=0)
    PS->>TS: 15. POST /internal/bookings/:id/confirm-payment (PAID, CONFIRMED)
    TS->>DB: 16. UPDATE bookings (CONFIRMED, PAID)<br/>UPDATE booking_seats (CONFIRMED)
    TS-->>PS: 17. HTTP 200 OK (Đã xác nhận vé thành công)
    PS->>DB: 18. UPDATE payment_transactions (ticket_synced=1)
    PS-->>User: 19. HTTP 200 OK (Thanh toán thành công, hiển thị vé & QR code)
    VN->>PS: 20. GET /payments/vnpay-ipn (Server Webhook ngầm)
    PS-->>VN: 21. { RspCode: '02', Message: 'Order already confirmed' }
```

## 4.2. Kịch bản 2: Người dùng Chủ động Hủy Thanh toán trên Cổng VNPay

```mermaid
sequenceDiagram
    autonumber
    actor User as Khách hàng (Browser)
    participant PS as Payment Service (8004)
    participant TS as Ticket Service (8002)
    participant VN as Cổng VNPay Sandbox
    participant DB as MySQL Database

    User->>VN: 1. Tại trang VNPay, khách bấm "Hủy giao dịch"
    Note over VN: 2. VNPay sinh mã vnp_ResponseCode = '24'
    VN-->>User: 3. Chuyển hướng về Return URL
    User->>PS: 4. GET /payments/vnpay-return (vnp_ResponseCode='24')
    Note over PS: 5. Thẩm tra chữ ký HMAC-SHA512 thành công
    PS->>DB: 6. UPDATE payment_transactions (status='FAILED')
    Note over PS: 7. classifyOtherAttempts: Kiểm tra xem<br/>còn attempt nào khác đang INITIATED không
    alt Không còn attempt nào khác đang hoạt động
        PS->>TS: 8. POST /internal/bookings/:id/confirm-payment (FAILED, CANCELLED)
        TS->>DB: 9. UPDATE bookings (CANCELLED, FAILED)<br/>UPDATE booking_seats (CANCELLED - Giải phóng ghế)
        TS-->>PS: 10. HTTP 200 OK (Đã hủy đơn và giải phóng ghế)
        PS->>DB: 11. UPDATE payment_transactions (ticket_synced=1)
        PS-->>User: 12. HTTP 200 OK (Thông báo hủy giao dịch, ghế đã trả lại)
    else Vẫn còn attempt khác đang hoạt động (< 15 phút)
        Note over PS: 13. Khiên bảo vệ: Chặn hủy vé để attempt kia tiếp tục
        PS-->>User: 14. HTTP 200 OK (Ghi nhận attempt này thất bại, giữ vé cho attempt khác)
    end
```

## 4.3. Kịch bản 3: Thanh toán Thành công nhưng Ticket Service Tạm thời Offline (Outage Recovery)

```mermaid
sequenceDiagram
    autonumber
    actor User as Khách hàng
    participant PS as Payment Service (8004)
    participant TS as Ticket Service (8002)
    participant DB as MySQL Database
    participant Worker as Reconciliation Worker

    User->>PS: 1. Callback Return URL thành công (vnp_ResponseCode='00')
    PS->>DB: 2. Lưu payment_transactions (status='SUCCESS', ticket_synced=0)
    PS->>TS: 3. POST /internal/bookings/:id/confirm-payment
    Note over TS: 4. Sự cố: Ticket Service mất mạng / sập nguồn (503 / Fetch Error)
    TS--xPS: 5. Không phản hồi / Network Timeout
    Note over PS: 6. Không hoảng loạn, không làm mất giao dịch tài chính!<br/>Kích hoạt triggerAsyncRetry chạy nền
    PS-->>User: 7. HTTP 200 OK: "Thanh toán thành công. Đang đồng bộ xác nhận vé..."
    
    par Luồng Retry Bất đồng bộ
        Note over PS: Thử lại lần 1 (2s), lần 2 (5s)...
    and Luồng Đối soát Định kỳ (Reconciliation)
        Note over TS: 8. Ticket Service khởi động lại bình thường
        Worker->>DB: 9. SELECT WHERE ticket_synced=0 AND status='SUCCESS'
        DB-->>Worker: 10. Trả về giao dịch chưa đồng bộ
        Worker->>TS: 11. POST /internal/bookings/:id/confirm-payment (Thử lại đối soát)
        TS->>DB: 12. UPDATE bookings (CONFIRMED)<br/>UPDATE booking_seats (CONFIRMED)
        TS-->>Worker: 13. HTTP 200 OK (Xác nhận thành công)
        Worker->>DB: 14. UPDATE payment_transactions SET ticket_synced=1
    end
```

## 4.4. Kịch bản 4: Hai Lượt Thanh toán Đồng thời trên Cùng Một Đơn vé (Multiple Attempts Race)

```mermaid
sequenceDiagram
    autonumber
    actor User as Khách hàng
    participant PS as Payment Service (8004)
    participant TS as Ticket Service (8002)
    participant DB as MySQL Database

    Note over User: Khách hàng mở 2 Tab thanh toán:<br/>Tab 1 sinh Attempt A (TX_A), Tab 2 sinh Attempt B (TX_B)
    User->>PS: 1. Tab 1 thanh toán VNPay thành công (TX_A)
    PS->>DB: 2. Lưu TX_A (status='SUCCESS')
    PS->>TS: 3. confirmPayment (TX_A) -> Ticket chuyển CONFIRMED / PAID
    TS-->>PS: 4. Xác nhận vé thành công
    PS->>DB: 5. Cập nhật TX_A ticket_synced=1

    Note over User: Khách hàng lỡ thanh toán tiếp tại Tab 2 (TX_B)
    User->>PS: 6. Tab 2 thanh toán VNPay thành công (TX_B)
    Note over PS: 7. persistSuccessForPaidBooking phát hiện đơn đã PAID!<br/>Bảo toàn giao dịch tài chính bổ sung vào sổ cái!
    PS->>DB: 8. INSERT/UPDATE TX_B (status='SUCCESS', sync_retry_count=999,<br/>last_sync_error='ADDITIONAL_SUCCESS_AFTER_PAID_REQUIRES_MANUAL_REFUND')
    Note over PS: 9. Không gọi confirmPayment lần hai (Chặn Double Ticketing)
    PS-->>User: 10. HTTP 200 OK (Ghi nhận khoản thanh toán bổ sung, gắn cờ hoàn tiền thủ công)
```

## 4.5. Kịch bản 5: Đơn vé Đã Hủy nhưng Nhận Callback SUCCESS Đến Muộn (Late Payment Protection)

```mermaid
sequenceDiagram
    autonumber
    actor User as Khách hàng
    participant PS as Payment Service (8004)
    participant TS as Ticket Service (8002)
    participant DB as MySQL Database

    Note over TS: Đơn vé đã bị hủy (khách chủ động hủy hoặc callback trước thất bại)<br/>bookings.status = 'CANCELLED', ghế đã giải phóng
    User->>PS: 1. Callback VNPay báo SUCCESS gửi tới muộn
    PS->>TS: 2. Tra cứu trạng thái đơn vé: GET /internal/bookings/:id
    TS-->>PS: 3. Trả về booking (status: 'CANCELLED')
    Note over PS: 4. Ràng buộc toàn vẹn:<br/>KHÔNG hồi sinh đơn vé đã hủy!<br/>KHÔNG tự ý cấp lại ghế đã giải phóng!
    PS->>DB: 5. Ghi nhận giao dịch tài chính: status='SUCCESS', sync_retry_count=999,<br/>last_sync_error='BOOKING_ALREADY_CANCELLED_REQUIRES_MANUAL_REFUND'
    PS-->>User: 6. HTTP 400 Bad Request: "Đơn vé đã bị hủy trước đó.<br/>Thanh toán đã được ghi nhận thành công, vui lòng liên hệ CSKH để được hoàn tiền."
```

---

# CHƯƠNG 5: CƠ SỞ DỮ LIỆU VÀ MÁY TRẠNG THÁI

## 5.1. Phân định Quyền Sở hữu Dữ liệu (Database Ownership & Schema Details)

### 5.1.1. Các bảng sở hữu bởi Ticket Service (Port 8002)
Ticket Service sở hữu độc quyền hai bảng lưu trữ nghiệp vụ vé:

1. **Bảng `bookings` (Thông tin Đơn đặt vé):**
   - `id` (VARCHAR(50), Primary Key): Mã đơn vé duy nhất định dạng `BK...`.
   - `user_id` (VARCHAR(191), Indexed): Email hoặc ID người đặt vé.
   - `movie_id`, `movie_title`, `movie_poster`: Thông tin phim được chụp snapshot tại thời điểm đặt (Denormalization để tránh cross-service JOIN).
   - `showtime_id` (VARCHAR(191), Indexed): Mã suất chiếu.
   - `cinema_id`, `cinema_name`, `hall_name`, `hall_type`: Thông tin cụm rạp và phòng chiếu.
   - `booking_date`, `start_time`, `end_time`: Thời gian chiếu.
   - `seats` (JSON): Mảng danh sách ghế đặt kèm loại ghế và giá vé tại thời điểm đặt.
   - `total_amount` (DECIMAL(12,2)): Tổng số tiền đơn vé.
   - `payment_method` (VARCHAR(30)): Mặc định `VNPAY`.
   - `payment_status` (VARCHAR(30)): `UNPAID`, `PAID`, `FAILED`.
   - `payment_transaction_no` (VARCHAR(100), Indexed): Mã giao dịch từ cổng thanh toán.
   - `payment_bank_code` (VARCHAR(50)): Ngân hàng thanh toán (NCB, VCB...).
   - `payment_time` (DATETIME): Thời điểm thanh toán thành công.
   - `status` (VARCHAR(20), Indexed): `PENDING_PAYMENT`, `CONFIRMED`, `CANCELLED`.
   - `booked_at`, `cancelled_at`: Dấu vết thời gian.
   - `qr_code` (VARCHAR(100)): Mã QR soát vé.

2. **Bảng `booking_seats` (Khóa giữ và Kiểm soát Ghế):**
   - `id` (BIGINT, Auto Increment, Primary Key).
   - `booking_id` (VARCHAR(50), Indexed): Mã đơn vé tương ứng.
   - `showtime_id` (VARCHAR(191), Indexed): Mã suất chiếu.
   - `seat_code` (VARCHAR(10)): Mã ghế (ví dụ: `A1`, `B5`).
   - `seat_type` (VARCHAR(30)): `STANDARD`, `VIP`, `SWEETBOX`, `IMAX`, `4DX`.
   - `price` (DECIMAL(12,2)): Giá vé ghế.
   - `status` (VARCHAR(20)): `PENDING_PAYMENT`, `CONFIRMED`, `CANCELLED`.
   - *Index hỗn hợp tối ưu tra cứu:* `idx_showtime_status (showtime_id, status)` và `idx_showtime_seat_status (showtime_id, seat_code, status)`.

### 5.1.2. Bảng sở hữu bởi Payment Service (Port 8004)
Payment Service sở hữu độc quyền bảng sổ cái giao dịch tài chính:

1. **Bảng `payment_transactions` (Sổ cái Giao dịch Tài chính):**
   - `id` (VARCHAR(50), Primary Key): Mã giao dịch / attempt ID nội bộ (`TX...`).
   - `booking_id` (VARCHAR(50), Indexed): Mã đơn vé liên kết sang Ticket Service.
   - `user_id` (VARCHAR(191), Indexed): Người thực hiện thanh toán.
   - `amount` (DECIMAL(12,2)): Số tiền thanh toán.
   - `payment_method` (VARCHAR(30)): `VNPAY`.
   - `payment_transaction_no` (VARCHAR(100), **UNIQUE KEY**): Mã giao dịch ngân hàng do VNPay cấp. Ràng buộc UNIQUE chống trùng lặp mã giao dịch ngân hàng trong CSDL.
   - `payment_bank_code`, `pay_date`, `order_info`: Metadata ngân hàng.
   - `status` (VARCHAR(30), Indexed): `INITIATED`, `SUCCESS`, `FAILED`.
   - `response_code` (VARCHAR(10)): Mã phản hồi từ VNPay (ví dụ: `00`, `24`).
   - `transaction_status` (VARCHAR(10)): Mã trạng thái giao dịch VNPay (ví dụ: `00`, `02`).
   - `raw_vnpay_params` (JSON): Toàn bộ tham số phản hồi nguyên gốc từ VNPay.
   - `ticket_synced` (BOOLEAN, Indexed): Trạng thái đồng bộ sang Ticket Service (`TRUE`/`FALSE`).
   - `sync_retry_count` (INT): Số lần đã thử đồng bộ lại (hoặc `999` nếu cần đối soát thủ công).
   - `last_sync_error` (TEXT): Ghi nhận nguyên nhân lỗi đồng bộ gần nhất.

---

## 5.2. Máy Trạng thái Chuẩn Hóa Nghiệp vụ (State Machine & Transition Rules)

Hệ thống bảo tồn cấu trúc máy trạng thái CSDL chuẩn mực; trong tầng lưu trữ CSDL (`booking_seats` và `bookings`) **chỉ sử dụng 3 trạng thái nghiệp vụ cốt lõi**: `PENDING_PAYMENT`, `CONFIRMED`, `CANCELLED` (lưu ý: giá trị `BOOKED` chỉ là trạng thái hiển thị động tại endpoint `GET /showtimes/:id/seats`, không lưu trong bảng `booking_seats`):

| Nghiệp vụ hệ thống | `bookings.status` | `bookings.payment_status` | `booking_seats.status` | Điều kiện kích hoạt & Dịch vụ quyết định |
|---|---|---|---|---|
| **Khởi tạo đặt vé mới** | `PENDING_PAYMENT` | `UNPAID` | `PENDING_PAYMENT` | Ticket Service tạo đơn vé; ghế được giữ tạm thời, suất chiếu khác không thể đặt trùng. |
| **Thanh toán thành công** | `CONFIRMED` | `PAID` | `CONFIRMED` | Payment Service xác thực callback hợp lệ và thông báo sang Ticket Service qua internal API. |
| **Hủy đơn / Thất bại** | `CANCELLED` | `FAILED` | `CANCELLED` | Khách chủ động hủy hoặc VNPay callback thất bại (khi không còn attempt active khác). Ghế lập tức được giải phóng. |

---

## 5.3. Sơ đồ Chuyển dịch Trạng thái (Mermaid State Diagram)

```mermaid
stateDiagram-v2
    [*] --> PENDING_PAYMENT : Khách hàng chọn ghế & bấm Đặt vé (POST /bookings)
    
    state PENDING_PAYMENT {
        [*] --> UNPAID : bookings.payment_status = UNPAID<br/>booking_seats.status = PENDING_PAYMENT
    }

    PENDING_PAYMENT --> CONFIRMED : Callback VNPay SUCCESS hợp lệ<br/>(POST /internal/.../confirm-payment)
    state CONFIRMED {
        [*] --> PAID : bookings.payment_status = PAID<br/>booking_seats.status = CONFIRMED
    }

    PENDING_PAYMENT --> CANCELLED : Khách hủy đơn vé (DELETE /bookings)<br/>hoặc VNPay FAILED không còn attempt active
    state CANCELLED {
        [*] --> FAILED : bookings.payment_status = FAILED<br/>booking_seats.status = CANCELLED (Ghế trống)
    }

    CONFIRMED --> [*] : Trạng thái kết thúc an toàn (Terminal State)
    CANCELLED --> [*] : Không thể kích hoạt lại (Resurrection Prohibited)
```

---

## 5.4. Luồng Dữ liệu Toàn diện (Data Flow Diagram)

```mermaid
flowchart LR
    subgraph ClientData["Dữ liệu Đầu vào"]
        ReqSeat["Mã ghế [A1, A2]\nShowtime ID\nJWT Token"]
    end

    subgraph TicketProc["Xử lý tại Ticket Service"]
        PriceCheck["Tính giá Server-side\n& Khóa Named Lock"]
        WriteBooking["Ghi bảng bookings\n& booking_seats\n(PENDING_PAYMENT)"]
    end

    subgraph PaymentProc["Xử lý tại Payment Service"]
        InitAttempt["Ghi payment_transactions\n(INITIATED, TX...)"]
        SignHMAC["Ký số HMAC-SHA512\n-> paymentUrl"]
        VerifyCallback["Thẩm tra Checksum VNPay\n-> SUCCESS / FAILED"]
        WriteLedger["Cập nhật payment_transactions\n(SUCCESS, ticket_synced=0)"]
    end

    subgraph SyncStep["Đồng bộ Liên Dịch vụ"]
        InternalCall["POST /confirm-payment\n(X-Internal-Secret)"]
        ConfirmTicket["Cập nhật bookings & seats\n-> CONFIRMED / PAID"]
        MarkSynced["Đánh dấu ticket_synced=1"]
    end

    ReqSeat --> PriceCheck --> WriteBooking
    WriteBooking --> InitAttempt --> SignHMAC
    SignHMAC -.-> VerifyCallback --> WriteLedger
    WriteLedger --> InternalCall --> ConfirmTicket --> MarkSynced
```

---

# CHƯƠNG 6: CƠ CHẾ BẢO MẬT VÀ TOÀN VẸN GIAO DỊCH

## 6.1. Xác thực Phân tán JWT và Phân quyền RBAC (Role-Based Access Control)
- **Độc lập và tự chủ:** Cả Ticket Service và Payment Service đều tích hợp module xác thực JWT tự động tại [ticket-service/middleware/auth.js](../ticket-service/middleware/auth.js) và [payment-service/middleware/auth.js](../payment-service/middleware/auth.js) mà không phụ thuộc runtime vào Identity Service.
- **Tiêu chuẩn kiểm tra mật mã nghiêm ngặt:**
  - Chỉ chấp nhận duy nhất thuật toán `alg: "HS256"`. Chặn đứng tấn công Algorithm Confusion (ví dụ gửi `alg: "none"` hoặc RSA mạo danh).
  - Sử dụng hàm kiểm tra thời gian an toàn `crypto.timingSafeEqual()` để chống tấn công Timing Attack phân tích thời gian so khớp chữ ký.
  - **Bắt buộc có claim `exp`:** Từ chối mọi token thiếu hạn dùng. Token hết hạn lập tức bị từ chối với HTTP 401.
  - Kiểm tra `nbf` (Not Before) và `iat` (Issued At, cho phép dung sai clock skew 60s, từ chối token phát hành trong tương lai xa).
  - Phân quyền RBAC rõ ràng: Phân định quyền giữa người dùng thông thường (`USER`) và quản trị viên (`ADMIN`).

## 6.2. Kiểm soát Quyền Sở hữu Đơn vé & Chống Khai thác IDOR
- Lỗ hổng IDOR (Insecure Direct Object Reference) thường xảy ra khi kẻ tấn công thay đổi `userId` hoặc `bookingId` trong request để xem hoặc hủy vé của người khác.
- **Biện pháp triệt tiêu:**
  - Tại `POST /bookings`: Ép buộc gán `userId` theo danh tính giải mã từ token JWT (`req.user.email` hoặc `req.user.id`). Người dùng thông thường gửi `userId` khác lập tức bị chặn với HTTP 403 Forbidden.
  - Tại `GET /bookings/:id` và `DELETE /bookings/:id`: Trước khi đọc hoặc xóa, luôn so khớp quyền sở hữu: `booking.user_id === req.user.id || booking.user_id === req.user.email`. Chỉ cho phép truy cập nếu là chính chủ hoặc có quyền `ADMIN`.

## 6.3. Xác thực Giao tiếp Nội bộ với X-Internal-Secret (Fail-Closed)
- Các endpoint giao tiếp liên dịch vụ nhạy cảm như:
  - `GET /internal/bookings/:id`
  - `POST /internal/bookings/:id/confirm-payment`
  - `POST /internal/payments/create-url`
- Được bảo vệ bằng middleware kiểm tra Header `X-Internal-Secret`.
- Nếu thiếu header, chuỗi rỗng hoặc sai khác giá trị bí mật `INTERNAL_SECRET`, hệ thống áp dụng nguyên tắc **Fail-Closed**: từ chối truy cập ngay với HTTP 403 Forbidden.
- Loại bỏ hoàn toàn việc tin tưởng các header mạo danh danh tính người dùng (`X-User-*`) từ client bên ngoài.

## 6.4. Định giá Vé Phía Máy chủ (Server-side Pricing) và Chống Gian lận Giá
- Kẻ tấn công có thể chỉnh sửa giá vé trong payload request bằng công cụ như Burp Suite hoặc Postman (ví dụ đổi giá vé từ 120,000 VND thành 1,000 VND).
- **Cơ chế phòng ngừa tại [showtimeService.js](../ticket-service/services/showtimeService.js):**
  - Hệ thống hoàn toàn không tin tưởng đơn giá hay tổng tiền client gửi lên.
  - Máy chủ tự động bóc tách loại phòng chiếu (STANDARD, VIP, SWEETBOX, IMAX, 4DX) và vị trí hàng ghế để tự tính toán đơn giá niêm yết chính thức.
  - Nếu phát hiện client gửi sai đơn giá hoặc tổng tiền, hệ thống từ chối tạo đơn vé ngay với HTTP 400 Bad Request (`Price Tampering Detected`).

## 6.5. Bảo mật Chữ ký Số Cổng Thanh toán VNPay (HMAC-SHA512)
- Toàn bộ giao tiếp với VNPay tuân thủ chuẩn an toàn v2.1.0:
  - Khởi tạo URL: Toàn bộ tham số được chuẩn hóa và ký số HMAC-SHA512 với `VNPAY_HASH_SECRET`.
  - Tiếp nhận Callback (Return / IPN): Bắt buộc kiểm tra chữ ký trước khi thực hiện bất kỳ thao tác đọc/ghi CSDL nào. Kẻ tấn công giả mạo tham số thành công (`vnp_ResponseCode=00`) nhưng không có chữ ký hợp lệ sẽ bị loại bỏ lập tức (`Invalid Checksum`).

## 6.6. Chống Double Booking tại Tầng CSDL (MySQL Named Locks & FOR UPDATE)
- Kết hợp 2 tầng khóa:
  - Khóa Named Lock ứng dụng: `SELECT GET_LOCK('st_lock_{showtimeId}', 5)`.
  - Khóa dòng CSDL: `SELECT ... FROM booking_seats WHERE ... FOR UPDATE`.
- Đảm bảo khi các request đồng thời cùng tranh chấp đặt một vị trí ghế tại cùng thời điểm (đã được kiểm chứng thực tế trong bộ kiểm thử Suite 5 với 2 request đồng thời cạnh tranh cùng một ghế), chỉ duy nhất 1 request giành được quyền ghi nhận và giữ ghế, request còn lại nhận phản hồi HTTP 409 Conflict rõ ràng.

## 6.7. Ràng buộc Toàn vẹn Tài chính (Idempotency, Terminal Shield & Bound Attempt Protection)
1. **Idempotency:** Unique index trên cột `payment_transaction_no` và kiểm tra `payment_status === 'PAID'` ngăn chặn việc ghi nhận giao dịch trùng lặp và cấp vé 2 lần.
2. **Khiên bảo vệ Terminal SUCCESS Shield:** Ngăn chặn callback lỗi đến sau hạ cấp giao dịch thành công.
3. **Bảo vệ liên kết attempt (Immutable Bank Transaction Binding):** Một attempt đã liên kết với mã ngân hàng cũ không thể bị ghi đè bởi mã ngân hàng mới; giao dịch xung đột được tự động chuyển sang sổ cái đối soát thủ công.
4. **Đồng bộ trạng thái đối soát thủ công (`syncBoundAttemptManualDuplicate`):** Tự động cập nhật bản ghi đối soát từ `FAILED` sang `SUCCESS` trong một transaction CSDL nguyên tử khi nhận được callback thanh toán thành công đến sau.

## 6.8. Phân tích Rủi ro Kỹ thuật & Giới hạn Biên của Hệ thống
Mặc dù hệ thống đã đạt mức độ hoàn thiện và an toàn rất cao (thể hiện qua 109 automated tests được báo cáo trên môi trường kiểm thử `movieloom_test_db`), theo tiêu chuẩn của một Senior Architect, cần thẳng thắn chỉ ra các giới hạn kỹ thuật của giải pháp hiện tại:
1. **Phạm vi bảo vệ của SELECT Active Attempt & Giới hạn Expiry (Fix 2 & Fix 3):** Việc kiểm tra attempt active (`INITIATED` < 15 phút) là biện pháp bảo vệ cục bộ (Local Safeguard) hiệu quả ở tầng ứng dụng, nhưng chưa đạt mức độ cô lập phân tán cao hơn (như Distributed Locking qua Redis Redlock hoặc Two-Phase Commit giữa các node microservice phân tán). Đồng thời, cửa sổ 15 phút này thuộc phạm vi Payment Service; Ticket Service hiện chưa có tiến trình nền (background cron) tự động quét hủy đơn vé `PENDING_PAYMENT` sau 15 phút nếu người dùng không tương tác.
2. **Kênh truyền HTTP nội bộ:** Giao tiếp giữa Ticket và Payment hiện tại sử dụng REST over HTTP. Nếu mạng nội bộ gặp độ trễ cao kéo dài, tiến trình retry bất đồng bộ phụ thuộc vào bộ nhớ cục bộ (in-memory `setTimeout`). Về lâu dài trong môi trường Enterprise, kiến trúc nên chuyển sang Message Broker (như Apache Kafka hoặc RabbitMQ) kết hợp Transactional Outbox Pattern để tăng cường khả năng chịu lỗi và tính bền vững.
3. **Quy trình hoàn tiền:** Hệ thống hiện tại dừng lại ở việc đánh dấu cờ kiểm toán (`sync_retry_count: 999`) để nhân viên thủ công xử lý hoàn tiền, chưa tích hợp API hoàn tiền tự động 2 chiều của VNPay.

---

# CHƯƠNG 7: DANH SÁCH API VÀ KẾT QUẢ KIỂM THỬ THỰC TẾ

## 7.1. Danh mục API Chi tiết của Ticket Service (Port 8002)

| Method | Endpoint | Mục đích chức năng | Quyền xác thực | Request Body chính | Response Payload chính | File xử lý |
|---|---|---|---|---|---|---|
| `GET` | `/health` | Kiểm tra trạng thái dịch vụ & kết nối DB | Public | Không | `{ status, database, version }` | `server.js` |
| `GET` | `/cinemas` | Lấy danh sách rạp (lọc `city`) | Public | Query: `?city=...` | `{ total, cinemas: [...] }` | `routes/cinemas.js` |
| `GET` | `/cinemas/:id` | Xem chi tiết 1 rạp & phòng chiếu | Public | Param: `:id` | `{ id, name, halls: [...] }` | `routes/cinemas.js` |
| `GET` | `/showtimes` | Tra cứu suất chiếu theo phim & rạp | Public | Query: `?cinemaId&movieId` | `{ total, showtimes: [...] }` | `routes/showtimes.js` |
| `GET` | `/showtimes/:id/seats` | Xem sơ đồ ghế & trạng thái ghế | Public | Param: `:id` | `{ totalSeats, seats: [...] }` | `routes/showtimes.js` |
| `POST` | `/bookings` | Đặt vé, giữ ghế & lấy paymentUrl | Bearer JWT | `{ showtimeId, seats, totalAmount }` | `{ success, booking, paymentUrl }` | `routes/bookings.js` |
| `GET` | `/bookings` | Lấy danh sách vé đã đặt của user | Bearer JWT | Query: `?userId=...` | `{ total, bookings: [...] }` | `routes/bookings.js` |
| `GET` | `/bookings/:id` | Xem chi tiết 1 đơn vé (chống IDOR) | Bearer JWT | Param: `:id` | Thông tin chi tiết vé & mã QR | `routes/bookings.js` |
| `DELETE` | `/bookings/:id` | Hủy đơn vé chờ thanh toán, trả ghế | Bearer JWT | Param: `:id` | `{ success: true, booking }` | `routes/bookings.js` |
| `GET` | `/internal/bookings/:id` | Lấy thông tin vé phục vụ Payment | `X-Internal-Secret` | Param: `:id` | `{ success: true, booking }` | `routes/internal.js` |
| `POST` | `/internal/bookings/:id/confirm-payment` | Xác nhận thanh toán (CONFIRMED/CANCELLED) | `X-Internal-Secret` | `{ paymentStatus, bookingStatus, totalAmount }` | `{ success, booking, isAlreadyConfirmed }` | `routes/internal.js` |
| `GET` | `/admin/bookings` | Danh sách vé phân trang & tìm kiếm | Bearer JWT (ADMIN) | Query: `?page&limit&search` | `{ page, totalPages, bookings: [...] }` | `routes/admin.js` |
| `GET` | `/admin/stats` | Báo cáo doanh thu & KPIs thực nhận | Bearer JWT (ADMIN) | Không | `{ totalRevenue, revenueByDate, ... }` | `routes/admin.js` |
| `PUT` | `/admin/bookings/:id/status` | Cập nhật trạng thái vé có kiểm soát | Bearer JWT (ADMIN) | `{ status, paymentStatus }` | `{ success: true, booking }` | `routes/admin.js` |
| `ALL` | `/payments/*` | Reverse Proxy tương thích sang Payment | Public / JWT | Dynamic | Chuyển tiếp từ Payment Service | `routes/payments.js` |

## 7.2. Danh mục API Chi tiết của Payment Service (Port 8004)

| Method | Endpoint | Mục đích chức năng | Quyền xác thực | Request Body chính | Response Payload chính | File xử lý |
|---|---|---|---|---|---|---|
| `GET` | `/health` | Kiểm tra dịch vụ & thông tin VNPay | Public | Không | `{ status, vnpay: { tmnCode, mode } }` | `server.js` |
| `POST` | `/payments/create-url` | Khởi tạo attempt & tạo URL VNPay | Bearer JWT | `{ bookingId, returnUrl, bankCode }` | `{ success: true, bookingId, paymentUrl }` | `routes/payments.js` |
| `GET` | `/payments/vnpay-return` | Tiếp nhận Return Callback từ VNPay | Public | Query: `vnp_TxnRef, vnp_SecureHash...` | `{ success, isSuccess, booking, ... }` | `routes/payments.js` |
| `GET` | `/payments/vnpay-ipn` | Webhook Server-to-Server từ VNPay | Public | Query: `vnp_TxnRef, vnp_SecureHash...` | `{ RspCode: '00', Message: '...' }` | `routes/payments.js` |
| `POST` | `/payments/reconcile` | Kích hoạt quét đối soát khôi phục sự cố | Admin / Secret | Không | `{ success: true, message: '...' }` | `routes/payments.js` |
| `POST` | `/internal/payments/create-url` | Ticket Service yêu cầu tạo URL thanh toán | `X-Internal-Secret` | `{ bookingId, userId, role, returnUrl }` | `{ success: true, paymentUrl }` | `routes/internal.js` |
| `GET` | `/internal/transactions/:id` | Tra cứu chi tiết giao dịch tài chính | `X-Internal-Secret` | Param: `:id` | `{ success: true, transaction }` | `routes/internal.js` |
| `GET` | `/internal/transactions/by-booking/:bookingId` | Tra cứu toàn bộ transactions của 1 vé | `X-Internal-Secret` | Param: `:bookingId` | `{ success: true, transactions: [...] }` | `routes/internal.js` |

---

## 7.3. Tổng hợp Kết quả Kiểm thử Tự động (109/109 Tests Pass)

Toàn bộ hệ thống kiểm thử được xây dựng bằng module kiểm thử nguyên bản của Node.js (`node:test`) và assertion nghiêm ngặt (`node:assert/strict`), chạy trên database cô lập `movieloom_test_db`.

```
========================================================================================
                      KẾT QUẢ KIỂM THỬ TỰ ĐỘNG CHÍNH THỨC
========================================================================================
Dịch vụ 1: Ticket Service  (ticket-service/test/ticket-security.test.js)  :  44/44 PASS
Dịch vụ 2: Payment Service (payment-service/test/payment-service.test.js) :  65/65 PASS
----------------------------------------------------------------------------------------
TỔNG CỘNG TOÀN HỆ THỐNG (MÔI TRƯỜNG TEST SUITE)                         : 109/109 PASS
========================================================================================
```

### 7.3.1. Phân nhóm kiểm thử của Ticket Service (44 tests - 6 Suites)
1. **Suite 1: JWT Authentication & Strict Validation (10 tests):** Kiểm tra từ chối token thiếu chữ ký, sai bí mật, hết hạn, thuật toán `alg: none`, iat tương lai, kiểm tra role hợp lệ và chặn mạo danh qua internal headers.
2. **Suite 2: Pricing Integrity, Sanitization & IDOR Protection (10 tests):** Kiểm tra chặn sửa giá vé (Price Tampering), giới hạn 8 ghế, chặn trùng ghế trong request, chặn đặt ghế ngoài biên layout, chặn đặt hộ người khác (IDOR).
3. **Suite 3: VNPay Protocol & Adapter Forwarding (8 tests):** Kiểm tra tính minh bạch của proxy forward `/payments/*` sang cổng 8004.
4. **Suite 4: Booking Cancellation & State Machine (10 tests):** Kiểm tra chặn hủy vé đã thanh toán, chặn kích hoạt lại vé đã hủy, kiểm tra tính toán doanh thu KPI strictly `PAID + CONFIRMED`.
5. **Suite 5: Seat Concurrency & Double-Booking Prevention (2 tests):** Kiểm tra 2 request tranh chấp cùng 1 ghế đồng thời: đúng 1 thành công (201), 1 bị chặn (409 Conflict); giải phóng ghế sau khi hủy vé.
6. **Suite 6: Safe Database Isolation (4 tests):** Kiểm tra fail-fast từ chối kết nối nếu trỏ nhầm database sản xuất.

### 7.3.2. Phân nhóm kiểm thử của Payment Service (65 tests - 12 Suites)
1. **Suite 1: URL Generation & Trusted Pricing (5 tests):** Sinh URL đúng chuẩn HMAC-SHA512, lưu INITIATED, chặn tạo link cho vé người khác hoặc vé không tồn tại.
2. **Suite 2: Signature & Checksum Verification (4 tests):** Từ chối chữ ký giả mạo, sai TMN Code, sai số tiền.
3. **Suite 3: Return URL Callback & Ticket Synchronization (4 tests):** Cập nhật CSDL và đồng bộ sang Ticket Service.
4. **Suite 4: VNPay IPN Webhook Protocol & Idempotency (4 tests):** Kiểm tra phản hồi các mã `RspCode` (00, 01, 02, 04, 97, 99).
5. **Suite 5: Failure Recovery, Outage & Reconciliation (3 tests):** Thử lại bất đồng bộ khi Ticket offline; reconciliation worker khôi phục thành công.
6. **Suite 6: Late Callback & State Machine (2 tests):** Chặn callback thất bại đến muộn ghi đè vé đã thanh toán.
7. **Suite 7: Targeted Regression: State Preservation (7 tests):** Đảm bảo giữ nguyên các trạng thái cũ `PENDING_PAYMENT`, `CONFIRMED`, `CANCELLED`.
8. **Suite 8: Final Payment Consistency Hotfix (7 tests):** Loại bỏ tạo link cục bộ, bảo vệ atomic CSDL.
9. **Suite 9: Last-Mile Consistency Verification (5 tests):** Return FAILED bền vững, Terminal Success Shield bảo vệ giao dịch.
10. **Suite 10: Concurrency & Financial Durability (7 tests):** Giao dịch cho đơn vé đã hủy không hồi sinh vé nhưng lưu trung thực bằng chứng tài chính; conditional update nguyên tử chống MySQL Left-to-Right evaluation bug.
11. **Suite 11: Safe Payment Attempt Identification (Task B - 6 tests):** Định danh attempt duy nhất `vnp_TxnRef = paymentAttemptId`, không sinh bản ghi mồ côi (zero orphan rows), tương thích ngược URL cũ.
12. **Suite 12: Final Attempt Binding Integrity Suite (11 tests):**
    - Kiểm tra bảo vệ mã giao dịch ngân hàng không bị ghi đè (Immutable Binding).
    - Phân loại attempt active (< 15 phút) ngăn chặn hủy vé sai.
    - Idempotent cho callback trùng lặp trên bản ghi đối soát thủ công.
    - **Scenario 12.K (Đỉnh cao toàn vẹn sổ cái - 10 bước):** Khi `BANK_NEW` callback đến lần đầu bị FAILED tạo bản ghi manual review `FAILED`, sau đó callback SUCCESS đến sau kích hoạt cập nhật nguyên tử bản ghi sang `status = 'SUCCESS'`, `response_code = '00'`, CSDL duy trì chính xác 2 bản ghi duy nhất, không double ticketing, không downgrade trạng thái kết thúc.

---

## 7.4. Kịch bản Demo Chức năng Trực tiếp Cho Buổi Bảo vệ (9 Bước)

Để gây ấn tượng mạnh với Hội đồng Giám khảo về tính thực tế và độ tin cậy của đồ án, sinh viên nên thực hiện kịch bản demo trực tiếp theo trình tự 9 bước logic sau:

```
[BƯỚC 1] Đăng nhập tài khoản khách hàng trên Frontend (Nhận JWT Token hợp lệ).
   │
[BƯỚC 2] Vào trang Suất chiếu: Xem danh sách phim và chọn một suất chiếu (ví dụ: CGV Vincom Bà Triệu, 14:00).
   │
[BƯỚC 3] Xem Sơ đồ ghế: Quan sát các ghế đã bán (màu đỏ) và các ghế còn trống (màu trắng/xám).
   │
[BƯỚC 4] Chọn ghế (ví dụ ghế F9): Bấm nút "Đặt vé & Thanh toán".
   │   └─ Mở Tab Network: Thấy POST /bookings gửi lên -> nhận HTTP 201 Created kèm paymentUrl.
   │
[BƯỚC 5] Mở giao diện CSDL MySQL (DBeaver / Navicat):
   │   ├─ Bảng bookings: Xuất hiện đơn vé mới với status = 'PENDING_PAYMENT', payment_status = 'UNPAID'.
   │   ├─ Bảng booking_seats: Ghế F9 có status = 'PENDING_PAYMENT'.
   │   └─ Bảng payment_transactions: Xuất hiện mã attempt TX... với status = 'INITIATED'.
   │
[BƯỚC 6] Trình duyệt tự động chuyển sang Cổng VNPay Sandbox:
   │   └─ Hiển thị đúng số tiền (ví dụ 85.000 VND), nội dung đơn hàng: "Thanh toan ve ... - Ma: BK...".
   │
[BƯỚC 7] Thực hiện thanh toán trên VNPay Sandbox:
   │   └─ Chọn ngân hàng NCB -> Nhập số thẻ test: 9704198526191432198, tên NGUYEN VAN A, OTP 123456.
   │
[BƯỚC 8] VNPay trừ tiền thành công và Redirect về trang Return URL của MovieLoom:
   │   └─ Frontend hiển thị màn hình chúc mừng "Thanh toán vé xem phim thành công!" kèm Mã QR và chi tiết vé.
   │
[BƯỚC 9] Kiểm tra lại CSDL để chứng minh tính nhất quán dữ liệu giữa 2 Microservices qua cơ chế đồng bộ và transaction nguyên tử tại từng dịch vụ:
       ├─ Bảng bookings: Chuyển sang status = 'CONFIRMED', payment_status = 'PAID', có mã giao dịch ngân hàng.
       ├─ Bảng booking_seats: Ghế F9 chuyển sang status = 'CONFIRMED'.
       └─ Bảng payment_transactions: Giao dịch chuyển sang status = 'SUCCESS', ticket_synced = 1.
```

---

# CHƯƠNG 8: TỔNG KẾT VÀ NỘI DUNG THUYẾT TRÌNH BẢO VỆ ĐỒ ÁN

## 8.1. Bảng So sánh Toàn diện: Ticket Service vs Payment Service

| Tiêu chí so sánh | Ticket Service (Port 8002) | Payment Service (Port 8004) |
|---|---|---|
| **Trách nhiệm chính** | Quản lý rạp, phòng chiếu, suất chiếu, sơ đồ ghế, đơn đặt vé và báo cáo doanh thu. | Xử lý giao dịch tài chính, kết nối cổng VNPay Sandbox, ký và xác minh chữ ký số, đối soát dữ liệu. |
| **Quyền sở hữu bảng CSDL** | Sở hữu độc quyền: `bookings`, `booking_seats`. | Sở hữu độc quyền: `payment_transactions`. |
| **Bảo mật & Bí mật hệ thống** | Giữ `JWT_SECRET`, `INTERNAL_SECRET`. Không biết mã bí mật của cổng thanh toán. | Giữ `VNPAY_HASH_SECRET`, `VNPAY_TMN_CODE`, `INTERNAL_SECRET`. |
| **Cơ chế khóa đồng thời** | MySQL Named Lock (`GET_LOCK`) + Transaction `FOR UPDATE` chống Double Booking ghế. | MySQL Unique Key (`payment_transaction_no`) + Conditional SQL Update chống xử lý trùng lặp giao dịch. |
| **Xử lý khi đối tác offline** | Nếu Payment offline, vẫn tạo vé `PENDING_PAYMENT`, trả `paymentUrl: null` để khách lấy lại link sau. | Nếu Ticket offline, vẫn lưu `SUCCESS` an toàn, kích hoạt retry bất đồng bộ và Reconciliation Worker quét lại. |
| **Giao thức giao tiếp liên dịch vụ** | Nhận kết quả qua `POST /internal/bookings/:id/confirm-payment`. Gọi tạo link qua `POST /internal/payments/create-url`. | Gọi Ticket qua `TicketClient` (sử dụng Header `X-Internal-Secret`). |

---

## 8.2. 6 Điểm Nổi bật Kỹ thuật Đắt giá Nhất Khi Trình bày Trước Hội đồng

Khi đứng trước Hội đồng chấm Đồ án tốt nghiệp, sinh viên nên tự tin nhấn mạnh **6 điểm sáng tạo kỹ thuật thực tế** mà hệ thống đã giải quyết:

1. **Kiến trúc Single Processor & Zero Orphan Rows:**
   - Sau khi tách microservice, toàn bộ chữ ký số và giao tiếp VNPay được thu hồi về một mối duy nhất tại Payment Service. Mỗi payment URL phát hành gắn liền với một bản ghi `INITIATED` theo mã attempt (`vnp_TxnRef = paymentAttemptId`), ngăn ngừa hiệu quả việc sinh ra các bản ghi giao dịch mồ côi trong CSDL.
2. **Khóa chống Double Booking 2 tầng (Two-Tier Seat Locking):**
   - Sự kết hợp giữa khóa định danh ứng dụng (`GET_LOCK`) và khóa hàng cơ sở dữ liệu (`FOR UPDATE`) giúp hệ thống bảo vệ toàn vẹn sơ đồ ghế, ngăn ngừa hiệu quả bài toán kinh điển tranh chấp tài nguyên đồng thời trong các hệ thống thương mại điện tử đặt chỗ.
3. **Bảo toàn Sổ cái Tài chính khi đơn vé đã thanh toán trước đó (Task A):**
   - Trong tình huống khách hàng mở 2 tab thanh toán và cả 2 lần đều bị trừ tiền thành công, hệ thống không bỏ qua giao dịch thứ hai mà ghi nhận đầy đủ vào CSDL với cờ kiểm toán `sync_retry_count = 999`, vừa ngăn chặn việc cấp vé lặp lại (No Double Ticketing), vừa lưu vết để hoàn tiền cho khách.
4. **Khiên bảo vệ trạng thái kết thúc (Terminal SUCCESS Shield):**
   - Sử dụng kỹ thuật cập nhật điều kiện trực tiếp tại tầng CSDL (`Conditional SQL UPDATE`) kết hợp phòng ngừa lỗi biên đánh giá từ trái sang phải của MySQL. Một giao dịch đã thành công sẽ không bị callback thất bại đến muộn hạ cấp (downgrade) hay làm sai lệch dữ liệu.
5. **Cơ chế bảo vệ Lượt thanh toán Đang hoạt động (Active Attempt Safety):**
   - Khi một attempt thanh toán bị hủy hoặc thất bại, hệ thống kiểm tra cửa sổ 15 phút của các attempt khác thuộc cùng đơn vé. Nếu khách hàng đang thực hiện thanh toán trên một tab mới tạo trong vòng 15 phút, hệ thống chặn đứng lệnh hủy vé, giúp trải nghiệm mua hàng của người dùng không bị gián đoạn oan uổng.
6. **Khả năng tự phục hồi sự cố mạng (Outage Resilience & Auto-Reconciliation):**
   - Hệ thống duy trì tính bền vững khi dịch vụ liên kết gặp sự cố. Nếu Ticket Service ngắt kết nối đúng lúc khách hàng thanh toán xong, Payment Service bảo toàn dữ liệu và tự động đồng bộ lại thông qua tiến trình Retry Backoff và Reconciliation Worker định kỳ.

---

## 8.3. Hạn chế Kỹ thuật và Hướng Phát triển Mở rộng (Future Work)

Một bài báo cáo tốt nghiệp xuất sắc luôn thể hiện tinh thần khoa học khi thẳng thắn thừa nhận giới hạn hiện tại và đề ra lộ trình nâng cấp:

1. **Chuyển đổi giao tiếp sang Event-Driven Architecture (Message Broker):**
   - Hiện tại hai dịch vụ giao tiếp qua HTTP REST nội bộ. Hướng phát triển tiếp theo là áp dụng **Apache Kafka** hoặc **RabbitMQ** kết hợp **Transactional Outbox Pattern**. Khi Payment nhận tiền thành công, một sự kiện `PaymentCompletedEvent` sẽ được đẩy vào message queue, nâng cao tính chịu lỗi và giảm thiểu việc phụ thuộc vào kết nối HTTP đồng bộ.
2. **Nâng cấp Khóa phân tán cấp độ Cụm (Distributed Lock với Redis Redlock):**
   - Hiện tại Named Lock dựa trên một phiên kết nối MySQL đơn lẻ. Khi mở rộng hệ thống chạy trên cụm nhiều node database (MySQL Cluster / Multi-AZ), cơ chế khóa ghế nên chuyển sang sử dụng Redis Distributed Lock (thuật toán Redlock) để hỗ trợ kiến trúc phân tán nhiều phiên bản (multi-instance).
3. **Tích hợp API Hoàn tiền Hai chiều Tự động (Automated Refund API):**
   - Kết nối trực tiếp với API Refund của cổng VNPay (sử dụng `vnp_Command: 'refund'`) để khi đơn vé bị hủy do sự cố hoặc khách gửi yêu cầu hủy hợp lệ, hệ thống tự động hoàn tiền về tài khoản ngân hàng của khách mà không cần nhân viên kế toán can thiệp thủ công.
4. **Áp dụng Redis Caching cho Danh mục Rạp và Suất chiếu:**
   - Dữ liệu rạp chiếu và lịch chiếu ít biến động trong ngày. Tích hợp Redis Caching với chiến lược Cache-Aside sẽ giúp giảm đáng kể tải truy vấn vào CSDL chính.
5. **Triển khai Scheduled Job tự động hủy Đơn vé quá hạn (Automated Booking Expiration Worker - Fix 2):**
   - Hiện tại việc giải phóng ghế dựa vào các sự kiện chủ động (khách hủy vé, VNPay callback thất bại hoặc tiến trình đối soát). Việc bổ sung một Background Worker định kỳ quét và tự động chuyển các đơn vé `PENDING_PAYMENT` tồn tại quá 15 phút sang `CANCELLED` sẽ hoàn thiện trọn vẹn chu trình quản lý vòng đời đơn vé tự động.

---

## 8.4. Dàn ý Thuyết trình Bảo vệ Đồ án Tốt nghiệp (10–15 Phút)

### Slide 1: Đặt vấn đề & Mục tiêu Đồ án (1.5 phút)
- Giới thiệu MovieLoom: Nền tảng đặt vé xem phim trực tuyến hiện đại.
- Thách thức kỹ thuật: Tải truy cập xem rạp/ghế rất cao, tranh chấp ghế đồng thời (Double Booking), và yêu cầu toàn vẹn dữ liệu tài chính khi tích hợp cổng thanh toán trực tuyến VNPay.

### Slide 2: Kiến trúc Tổng thể & Phân tách Microservices (2 phút)
- Chiếu **Sơ đồ Kiến trúc Hệ thống (Mermaid Diagram)**: Giải thích vai trò của Gateway (8080), Ticket Service (8002), Payment Service (8004) và CSDL MySQL.
- Nêu bật 3 nguyên tắc: Single Responsibility, Single Processor và Data Ownership rành mạch.

### Slide 3: Thiết kế Chuyên sâu Ticket Service (2 phút)
- Cơ chế quản lý suất chiếu và định giá vé Server-side chống gian lận giá.
- Trình bày giải pháp chống Double Booking bằng **MySQL Named Lock (`GET_LOCK`)** kết hợp **`FOR UPDATE`**.
- Chiếu bảng máy trạng thái nghiệp vụ chuẩn: `PENDING_PAYMENT`, `CONFIRMED`, `CANCELLED` (phân biệt với nhãn hiển thị `BOOKED` tại API).

### Slide 4: Thiết kế Chuyên sâu Payment Service & Cổng VNPay (3 phút)
- Quy trình tạo URL VNPay có chữ ký số HMAC-SHA512.
- Cơ chế định danh an toàn: `vnp_TxnRef = paymentAttemptId` giúp quản lý chính xác từng lượt thanh toán và ngăn ngừa bản ghi mồ côi.
- Xử lý đồng thời cả hai kênh: Return URL (hiển thị UI) và IPN Webhook (bảo toàn sổ cái).
- Kỹ thuật Terminal SUCCESS Shield: Cập nhật điều kiện ở tầng CSDL chống hạ cấp giao dịch.

### Slide 5: Quy trình Tích hợp & Xử lý Tình huống Biên (Edge Cases) (2.5 phút)
- Chiếu **Sequence Diagram Kịch bản 1 (Happy Path)** và **Kịch bản 3 (Ticket Service Offline)**.
- Giải thích cơ chế tự phục hồi: Retry Backoff và Reconciliation Worker chạy nền.
- Cơ chế xử lý khi khách thanh toán 2 lần: Lưu sổ cái đầy đủ và gắn cờ hoàn tiền thủ công (`sync_retry_count: 999`), ngăn chặn nguy cơ double ticketing.

### Slide 6: Kết quả Thực nghiệm & Demo Trực tiếp (3 phút)
- Nêu con số định lượng thuyết phục: **109/109 Automated Tests PASS** (theo báo cáo kiểm thử tự động của hệ thống).
- Trình diễn nhanh kịch bản demo 9 bước: Từ chọn ghế trên giao diện -> tạo vé PENDING_PAYMENT -> thanh toán VNPay Sandbox -> CSDL tự động chuyển CONFIRMED / PAID và ghế chuyển CONFIRMED.

### Slide 7: Kết luận & Hướng phát triển (1 phút)
- Tóm tắt đóng góp chính của đồ án.
- Hướng phát triển: Áp dụng Message Queue (Kafka), Redis Distributed Lock, Background Expiration Job và API hoàn tiền tự động.
- Lời cảm ơn Hội đồng và chuyển sang phần Q&A.

---

## 8.5. 5 Câu hỏi Hóc búa của Hội đồng Giám khảo & Câu trả lời Mẫu Chuẩn Kỹ thuật

### Câu hỏi 1: "Tại sao nhóm lại tách riêng Payment Service thay vì để chung trong Ticket Service như kiến trúc Monolith ban đầu? Tách ra có làm tăng độ phức tạp giao tiếp mạng không?"
> **Trả lời mẫu chuẩn:**  
> "Thưa Thầy/Cô, việc tách Payment Service xuất phát từ 3 yêu cầu kiến trúc bắt buộc:  
> 1. **Về bảo mật:** Khóa bí mật `VNPAY_HASH_SECRET` là tài sản nhạy cảm nhất. Tách riêng giúp cô lập hoàn toàn bí mật này trong Payment Service, Ticket Service và Frontend hoàn toàn không thể chạm tới, giảm thiểu tối đa rủi ro lộ khóa.  
> 2. **Về tải hệ thống:** Tần suất người dùng duyệt rạp, xem lịch chiếu và kiểm tra ghế cao gấp hàng chục lần so với số lượt thanh toán thực tế. Tách service giúp mở rộng độc lập Ticket Service để chịu tải đọc sơ đồ ghế mà không gây nghẽn cho dịch vụ tài chính.  
> 3. **Về tính sẵn sàng (Availability):** Khi cổng thanh toán bên thứ ba gặp sự cố hoặc bảo trì, lỗi được cô lập tại Payment Service; khách hàng vẫn có thể tra cứu suất chiếu và giữ chỗ bình thường.  
> Mặc dù độ phức tạp mạng có tăng lên, nhóm đã giải quyết triệt để bằng cơ chế xác thực nội bộ `X-Internal-Secret`, retry có backoff và tiến trình đối soát ngầm `Reconciliation Worker` đảm bảo tính nhất quán cuối cùng (Eventual Consistency) giữa hai dịch vụ."

---

### Câu hỏi 2: "Nếu hai người dùng cùng bấm chọn ghế A1 tại cùng một thời điểm, hệ thống xử lý như thế nào để đảm bảo không bị Double Booking?"
> **Trả lời mẫu chuẩn:**  
> "Thưa Thầy/Cô, nhóm đã áp dụng cơ chế khóa 2 tầng rất chặt chẽ tại hàm `POST /bookings` trong file `ticket-service/routes/bookings.js`:  
> - **Tầng 1 (Ứng dụng):** Sử dụng hàm khóa định danh của MySQL: `SELECT GET_LOCK('st_lock_' + showtimeId, 5)`. Khóa này đóng vai trò như một mutex tuần tự hóa các request đặt vé của cùng một suất chiếu trong tối đa 5 giây.  
> - **Tầng 2 (CSDL):** Mở Transaction và thực hiện câu lệnh `SELECT seat_code FROM booking_seats WHERE showtime_id = ? AND seat_code IN (?) AND status IN ('CONFIRMED', 'PENDING_PAYMENT') FOR UPDATE`.  
> Request nào đến trước mili-giây đầu tiên sẽ đọc thấy ghế trống và thực hiện INSERT với trạng thái `PENDING_PAYMENT`. Request đến sau lập tức đọc thấy ghế đã nằm trong danh sách tạm giữ, Transaction của request sau tự động Rollback và trả về HTTP 409 Conflict thông báo ghế đã có người chọn. Nhờ đó, bài toán Double Booking được xử lý triệt để ngay tại tầng CSDL (đã được xác minh qua bài kiểm thử đồng thời Suite 5)."

---

### Câu hỏi 3: "Điều gì xảy ra nếu khách hàng đã bị trừ tiền trên VNPay, nhưng đúng lúc đó mạng giữa Payment Service và Ticket Service bị đứt hoặc Ticket Service bị crash?"
> **Trả lời mẫu chuẩn:**  
> "Thưa Thầy/Cô, đây là kịch bản sự cố mạng phân tán kinh điển mà nhóm đã mô phỏng trực tiếp trong Suite kiểm thử số 5 (`test/payment-service.test.js`):  
> 1. Khi nhận callback từ VNPay, việc đầu tiên Payment Service thực hiện là **ghi nhận bền vững giao dịch vào bảng `payment_transactions`** với `status = 'SUCCESS'` và cờ `ticket_synced = FALSE`. Do đó, bằng chứng trừ tiền của khách hàng không bao giờ bị mất.  
> 2. Khi gọi sang Ticket Service thất bại do mạng (HTTP 503 hoặc Timeout), Payment Service kích hoạt hàm `triggerAsyncRetry` thử lại ngầm định theo cơ chế ngắt quãng tăng dần (Exponential Backoff: 2s, 5s, 10s, 30s). Đồng thời trả về thông báo an tâm cho khách hàng: *'Thanh toán đã được ghi nhận, hệ thống đang đồng bộ vé'*.  
> 3. Nếu mạng gián đoạn kéo dài, tiến trình đối soát chạy nền `reconcilePendingTransactions` sẽ định kỳ quét các giao dịch có `ticket_synced = FALSE` để gọi lại Ticket Service ngay khi dịch vụ này online trở lại, tự động hoàn tất xác nhận vé và đưa `ticket_synced = TRUE` mà không cần khách hàng phải thao tác lại."

---

### Câu hỏi 4: "Tại sao nhóm lại định nghĩa `vnp_TxnRef` là `paymentAttemptId` thay vì dùng trực tiếp `bookingId` như các hướng dẫn thông thường của VNPay?"
> **Trả lời mẫu chuẩn:**  
> "Thưa Thầy/Cô, việc dùng `vnp_TxnRef = paymentAttemptId` là một quyết định kiến trúc rất quan trọng trong Task B của nhóm:  
> - Nếu dùng trực tiếp `bookingId`, khi khách hàng mở URL thanh toán nhưng chưa thanh toán ngay (hoặc gặp trục trặc mạng phải bấm tạo lại link), cổng VNPay sẽ từ chối do trùng lặp mã đơn hàng cũ. Hoặc tệ hơn, nếu khách mở 2 tab thanh toán, hệ thống sẽ không phân biệt được callback trả về là của lần bấm nào.  
> - Khi nhóm định nghĩa mỗi lần bấm thanh toán là một `payment attempt` độc lập có mã định danh `TX...` lưu sẵn trạng thái `INITIATED` trong CSDL, mỗi URL VNPay phát hành ra được định danh duy nhất theo attempt. Khi callback gửi về, Payment Service cập nhật chính xác bản ghi attempt đó thành `SUCCESS` hoặc `FAILED`, ngăn ngừa tình trạng sinh ra các bản ghi mồ côi (Zero Orphan Rows).  
> Đồng thời, tại hàm `resolveAttemptAndBooking`, nhóm vẫn cài đặt bộ giải mã thông minh hỗ trợ các URL cũ có tiền tố `bookingId` để đảm bảo tính tương thích ngược với các URL thanh toán phát hành trước đó."

---

### Câu hỏi 5: "Nếu khách hàng thanh toán thành công nhưng đơn vé trước đó đã bị hủy (do khách chủ động hủy hoặc callback trước đó báo thất bại), hệ thống có tự động kích hoạt lại vé và cấp ghế cho khách không? Tại sao?"
> **Trả lời mẫu chuẩn:**  
> "Thưa Thầy/Cô, hệ thống **tuyệt đối KHÔNG tự ý hồi sinh vé đã hủy và KHÔNG tự ý cấp lại ghế**. *(Lưu ý: Hiện tại mã nguồn Ticket Service chưa triển khai background cron tự động hủy booking sau 15 phút, việc hủy diễn ra qua các sự kiện chủ động nêu trên).*  
> Lý do nghiệp vụ cốt lõi: Khi một đơn vé chuyển sang `CANCELLED`, toàn bộ ghế tương ứng trong bảng `booking_seats` đã được chuyển sang `CANCELLED` và trả lại trạng thái khả dụng cho toàn bộ rạp chiếu. Tại thời điểm callback thành công đến muộn, rất có thể một khách hàng khác đã đặt và thanh toán cho chiếc ghế đó rồi. Nếu tự ý cấp lại vé, hệ thống sẽ gây ra lỗi nghiêm trọng là bán một ghế cho hai người (Overbooking).  
> **Giải pháp kỹ thuật của nhóm:**  
> Tại `paymentService.js`, hệ thống phát hiện đơn vé đã `CANCELLED` thì sẽ:  
> 1. Ghi nhận giao dịch tài chính với `status = 'SUCCESS'`.  
> 2. Đánh dấu cờ nghiệp vụ `sync_retry_count = 999` và ghi rõ lý do `BOOKING_ALREADY_CANCELLED_REQUIRES_MANUAL_REFUND`.  
> 3. Trả về thông báo rõ ràng cho khách hàng rằng đơn vé đã bị hủy trước đó và hướng dẫn liên hệ bộ phận hỗ trợ khách hàng để nhận lại tiền hoàn.  
> Đây là cách xử lý chuẩn mực trong ngành hàng không và rạp chiếu phim để bảo đảm tính nhất quán và toàn vẹn của sơ đồ chỗ ngồi."

---

# KẾT LUẬN

Tài liệu này phản ánh trung thực kiến trúc, mã nguồn thực tế và kết quả kiểm thử hiện hữu của phân hệ **Ticket Service (8002)** và **Payment Service (8004)** trong nền tảng MovieLoom. Hệ thống đã được kiểm chứng qua 109 bài kiểm thử tự động trên môi trường phát triển và test database, làm cơ sở vững chắc cho buổi bảo vệ đồ án tốt nghiệp.
