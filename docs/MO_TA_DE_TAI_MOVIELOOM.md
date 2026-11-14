**MÔ TẢ ĐỀ TÀI**

**1. Đặt vấn đề**

Trong những năm gần đây, số lượng phim điện ảnh và nội dung giải trí được phát hành trên toàn cầu ngày càng lớn. Người dùng có thể tiếp cận thông tin về hàng chục nghìn bộ phim thông qua các nền tảng trực tuyến, website điện ảnh và các dịch vụ chiếu phim. Điều này mang lại sự đa dạng trong việc lựa chọn nhưng đồng thời tạo ra tình trạng **quá tải thông tin (Information Overload)**, khiến người dùng khó tìm được tác phẩm thực sự phù hợp với sở thích, cảm xúc và bối cảnh tại từng thời điểm.

Các hệ thống gợi ý (**Recommendation System**) truyền thống được ứng dụng để giải quyết bài toán này thông qua phân tích lịch sử xem và đánh giá của người dùng. Tuy nhiên, các phương pháp cổ điển vẫn bộc lộ nhiều điểm hạn chế:
- Khó xử lý bài toán **Khởi động lạnh (Cold Start)** khi người dùng mới chưa tích lũy đủ dữ liệu tương tác.
- Chưa khai thác được **nhu cầu tức thời, tâm trạng hiện tại** hoặc mong muốn cụ thể được biểu đạt bằng ngôn ngữ hội thoại tự nhiên.
- Thiếu **tính minh bạch** và khả năng giải thích lý do tại sao một bộ phim được đề xuất (**Explainable AI**).
- Thiếu sự liên kết thực tiễn giữa việc khám phá phim và các dịch vụ trải nghiệm tiếp theo (như lịch chiếu rạp, mua vé, hoặc nền tảng phát hành trực tuyến), làm đứt gãy hành trình giải trí của người dùng (**Conversion Gap**).

Đề tài **MovieLoom** được xây dựng nhằm giải quyết toàn diện các hạn chế trên bằng cách xây dựng một **Nền tảng khám phá phim, gợi ý cá nhân hóa thông minh kết hợp phân hệ giả lập đặt vé rạp trực tuyến** dựa trên **Kiến trúc Vi dịch vụ (Microservices Architecture)**. Hệ thống kết hợp hài hòa giữa **Two-Stage Recommendation Engine**, mô hình ngôn ngữ lớn (**Large Language Model - LLM**) và dịch vụ giả lập cổng bán vé rạp chiếu (**Mock Cinema Ticket Vendor API**).

Đối với nội dung video, hệ thống không lưu trữ hay phân phối lại phim/trailer mà sử dụng cơ chế nhúng trailer công khai từ YouTube thông qua mã định danh chính thức, tập trung giải quyết bài toán tra cứu thông tin, khám phá và cá nhân hóa trải nghiệm.

Đối với nghiệp vụ bán vé rạp: do các chuỗi rạp thương mại (CGV, Galaxy Cinema, Lotte Cinema...) bảo mật thông tin nội bộ và không cung cấp Public API thương mại cho bên thứ ba, đề tài xây dựng phân hệ **Mock Cinema Ticket Vendor Service** nhằm giả lập trọn vẹn quy trình bán vé (suất chiếu, sơ đồ phòng chiếu, khóa ghế theo thời gian thực và thanh toán qua cổng VNPay Sandbox). Việc xây dựng phân hệ mock này nhằm đạt được hai mục đích quan trọng:
1. **Khép kín vòng lặp trải nghiệm người dùng (End-to-End User Conversion Loop):** Từ giai đoạn Tìm kiếm/Gợi ý $\rightarrow$ Xem trailer $\rightarrow$ Đến bước Trải nghiệm đặt vé rạp hoặc liên kết Smart Deeplink tới website rạp thực tế.
2. **Cung cấp nguồn dữ liệu hành vi thực tế có giá trị cao nhất:** Hành vi người dùng chi trả tài chính để mua vé được ghi nhận làm **Phản hồi ngầm định có trọng số cao nhất (Highest Preference Implicit Feedback)**, phục vụ cơ chế cộng điểm thưởng (**Booking Affinity Boosting +20%**) cho hệ thống gợi ý AI.

**2. Mục tiêu đề tài**

**2.1 Đối với người dùng:** Xây dựng nền tảng khám phá và đặt vé phim trực tuyến cho phép người dùng:
- Tìm kiếm và khám phá thông tin chi tiết về phim bao gồm tiêu đề, tóm tắt, thể loại, diễn viên, đạo diễn, điểm đánh giá uy tín (**Bayesian Rating**), độ phổ biến (**Popularity**) và ngày phát hành.
- Xem trailer phim trực tiếp thông qua cơ chế nhúng YouTube công khai.
- Tìm kiếm và nhận gợi ý phim bằng ngôn ngữ tự nhiên thông qua giao diện hội thoại với **Trợ lý ảo AI** theo tâm trạng, bối cảnh và từ khóa mô tả.
- Nhận danh sách phim được cá nhân hóa kết hợp giữa sở thích dài hạn, đánh giá gần nhất và phản hồi từ lịch sử đặt vé.
- Trải nghiệm quy trình đặt vé xem phim giả lập khép kín: tra cứu cụm rạp đối tác theo khu vực (**CGV, Galaxy Cinema, Lotte Cinema, Beta Cinemas**), chọn suất chiếu, chọn ghế theo sơ đồ trực quan thời gian thực, thanh toán an toàn qua cổng **VNPay Sandbox** và nhận vé điện tử kèm **mã QR Code**.
- Sử dụng tính năng **Smart Deeplink** điều hướng thông minh trực tiếp đến website đặt vé của các cụm rạp thương mại hoặc tra cứu nền tảng phát hành trực tuyến có bản quyền (**Netflix, Apple TV** qua JustWatch/TMDB).

**2.2 Đối với hệ thống:** Thiết kế và hiện thực hóa kiến trúc Microservices phân tán nhiều tầng:
- Phân rã hoàn toàn Backend thành các microservice độc lập theo nghiệp vụ chuyên biệt: API Gateway (BFF), User & Auth Service, Movie Catalog Service, User Interaction & Rating Service, Mock Cinema Ticket Vendor & Payment Service, và các AI RecSys Services.
- Đảm bảo tính độc lập về công nghệ, khả năng mở rộng quy mô độc lập cho từng dịch vụ và khả năng chịu lỗi cao.
- Định hướng tích hợp **Apache Kafka** cho việc truyền nhận bất đồng bộ các sự kiện tương tác/đặt vé và **Redis Cache** để tối ưu hóa thời gian phản hồi ở các tầng tính toán AI.

**2.3 Đối với nghiên cứu Recommendation System:** Hiện thực hóa mô hình Two-Stage Recommendation kết hợp dữ liệu hành vi thực tế:
- **Giai đoạn 1 – Candidate Retrieval (Rút gọn ứng viên):** Thu hẹp kho hàng nghìn bộ phim thành một tập nhỏ gồm 50–100 ứng viên tiềm năng bằng cách nhúng ngữ nghĩa truy vấn (**Multilingual MiniLM-L12-v2**), tìm kiếm vector lân cận gần nhất (**Approximate Nearest Neighbor Search**) qua thư viện **FAISS** kết hợp lọc siêu dữ liệu có cấu trúc (**Structured Metadata Filtering**).
- **Giai đoạn 2 – Personalized Ranking (Xếp hạng cá nhân hóa):** Xếp hạng lại danh sách ứng viên bằng thuật toán gợi ý lai đa nhân tố (**Hybrid Recommendation**) giữa **Content-based Filtering** (Rocchio User Profile) và **Item-based Collaborative Filtering** (Adjusted Cosine Similarity), tích hợp trọng số thích ứng động (**Dynamic Adaptive Weighting**) và cơ chế khuếch đại điểm số từ lịch sử đặt vé ngoài rạp (**Booking Affinity Boosting**).

**3. Kiến trúc Microservices & Phân chia các dịch vụ (Service Breakdown)**

Hệ thống MovieLoom được thiết kế và phân rã hoàn toàn theo kiến trúc Microservices hướng nghiệp vụ:

**3.1 Frontend Web Client (`frontend-web` - Port 5173)**
- **Công nghệ xây dựng:** React 19, Vite, TailwindCSS v4, React Router v7, Axios, GSAP (micro-animations), React Markdown.
- **Trách nhiệm nghiệp vụ:** Cung cấp giao diện người dùng Single Page Application (SPA) hiện đại, responsive và hỗ trợ Dark Theme; hiển thị danh mục khám phá phim, trình phát trailer YouTube; giao diện hội thoại tương tác thời gian thực với Trợ lý AI; tích hợp modal đặt vé 4 bước (chọn rạp, suất chiếu, chọn ghế, chọn thanh toán); trang nhận phản hồi kết quả thanh toán từ VNPay và quản lý vé điện tử cá nhân với mã QR Code.

**3.2 API Gateway & BFF Service (Port 8080)**
- **Công nghệ xây dựng:** Java 21, Spring Boot, Spring Cloud Gateway / Spring Security, JWT (jjwt).
- **Trách nhiệm nghiệp vụ:** Là điểm tiếp nhận yêu cầu duy nhất từ Frontend Client; thực hiện xác thực tập trung với JWT; đóng vai trò Reverse Proxy định tuyến lưu lượng thông minh sang các dịch vụ nghiệp vụ nội bộ; xử lý CORS, phân quyền truy cập người dùng và bảo vệ an toàn cho các microservice phía sau.

**3.3 User & Authentication Service**
- **Công nghệ xây dựng:** Java 21, Spring Boot, Spring Security, Spring Data JPA.
- **Trách nhiệm nghiệp vụ:** Quản lý toàn bộ vòng đời tài khoản người dùng: đăng ký, đăng nhập, cấp phát và thu hồi JWT token; quản lý thông tin hồ sơ cá nhân; phân quyền người dùng dựa trên vai trò (**Role-based Access Control: USER và ADMIN**).

**3.4 Movie Catalog Service**
- **Công nghệ xây dựng:** Java 21, Spring Boot, Spring Data JPA.
- **Trách nhiệm nghiệp vụ:** Độc lập quản lý kho dữ liệu phim điện ảnh: thông tin metadata (tiêu đề, tóm tắt, diễn viên, đạo diễn, ngày phát hành, trailer YouTube key); phân loại danh mục phim theo thể loại, độ phổ biến, điểm số; cung cấp các API quản trị CRUD phim dành cho Quản trị viên (Admin) và phát sinh sự kiện đồng bộ phim mới sang AI Engine.

**3.5 User Interaction & Rating Service**
- **Công nghệ xây dựng:** Java 21, Spring Boot, Spring Data JPA.
- **Trách nhiệm nghiệp vụ:** Quản lý toàn bộ dữ liệu tương tác của người dùng: chấm điểm đánh giá (Ratings 1–10 sao), viết nhận xét đánh giá, danh sách phim yêu thích (Favorites), danh sách muốn xem (Watchlist) và lịch sử xem phim; cung cấp tập dữ liệu đánh giá đầy đủ làm đầu vào cho thuật toán Collaborative Filtering và hồ sơ sở thích Rocchio.

**3.6 Mock Cinema Ticket Vendor & Payment Service (`ticket-service` - Port 8002)**
- **Công nghệ xây dựng:** Node.js, Express, MySQL2, vnpay SDK, UUID.
- **Trách nhiệm nghiệp vụ:** Đóng vai trò dịch vụ **giả lập cổng bán vé rạp (Mock Cinema Vendor API)** của 8 cụm rạp đối tác (CGV, Galaxy Cinema, Lotte Cinema, Beta Cinemas); quản lý lịch chiếu, suất chiếu và sơ đồ phòng chiếu (ghế Standard, VIP, Sweetbox); thực hiện cơ chế khóa ghế chống đặt trùng ghế (**Row-level Locking** trong MySQL Transaction); tích hợp chuẩn API **VNPay Sandbox v2.1.0** với mã hóa chữ ký số **HMAC-SHA512**, kiểm tra URL Callback / IPN đối soát trạng thái giao dịch ngân hàng thời gian thực; phát hành vé điện tử định danh kèm mã QR Code; cung cấp dữ liệu vé đã thanh toán thành công sang hệ sinh thái gợi ý.
- **Smart Deeplink Module:** Tự động chuẩn hóa tên phim để sinh liên kết điều hướng thông minh trực tiếp sang website đặt vé thật của các chuỗi rạp lớn (CGV, Galaxy) hoặc Google Showtimes.

**3.7 AI Core Recommendation Service (`ai-service` - Port 8000)**
- **Công nghệ xây dựng:** Python 3.11+, FastAPI, SentenceTransformers (`paraphrase-multilingual-MiniLM-L12-v2`), thư viện vector FAISS, Google GenAI SDK (Gemini 2.5 Flash), RapidFuzz.
- **Trách nhiệm nghiệp vụ:** Quản lý Vector Index 384 chiều trong bộ nhớ RAM; tích hợp **Google Gemini 2.5 Flash API** để phân tích ý định ngôn ngữ tự nhiên (Intent Decomposition), trích xuất từ khóa, dịch tên phim Việt sang Anh chuẩn; thực hiện truy vấn vector tương đồng (Candidate Retrieval) trên FAISS Index; áp dụng thuật toán **Rocchio User Profile** và thuật toán đa dạng hóa danh mục **MMR (Maximal Marginal Relevance)**; cung cấp endpoint đồng bộ phim nóng (`/api/v1/movies/sync`).

**3.8 Collaborative Filtering & Hybrid Service (`ai-service` - Port 8001 / Module Hybrid)**
- **Công nghệ xây dựng:** Python 3.11+, FastAPI, SQLAlchemy, NumPy.
- **Trách nhiệm nghiệp vụ:** Độc lập xây dựng ma trận tương quan người dùng - phim dựa trên toàn bộ lịch sử đánh giá thực tế; thực thi thuật toán **Item-based Collaborative Filtering** với độ đo **Adjusted Cosine Similarity**; tính toán trọng số thích ứng động $\alpha_u$ theo mức độ dữ liệu của người dùng; phối hợp điểm số lai giữa Content-based và Collaborative Filtering; tính toán điểm thưởng từ lịch sử đặt vé thành công (**Booking Affinity Boosting +20%**); tự động sinh chuỗi giải thích đề xuất minh bạch (**Explainable AI**).

**3.9 Cơ sở dữ liệu trung tâm (`movieloom_db` - MySQL 8.x - Port 3306)**
- **Trách nhiệm lưu trữ:** Lưu trữ tập trung và đảm bảo tính toàn vẹn dữ liệu quan hệ (ACID) cho toàn bộ hệ sinh thái vi dịch vụ, bao gồm: bảng tài khoản (`users`), danh mục phim (`movies`), đánh giá xếp hạng (`movie_ratings`), đơn vé (`bookings`) và chi tiết ghế ngồi theo suất chiếu (`booking_seats`).

**3.10 Cơ chế giao tiếp liên dịch vụ (Inter-service Communication)**
- Client (React Frontend) chỉ giao tiếp với hệ thống thông qua cổng **API Gateway** bằng giao thức HTTP RESTful kèm mã xác thực JWT Bearer Token trong Header.
- API Gateway thực hiện kiểm tra token và chuyển tiếp các yêu cầu nghiệp vụ đến từng microservice chuyên trách (User Service, Catalog Service, Interaction Service, Ticket Service, AI RecSys Services).
- Các microservice Backend và Ticket Service kết nối trực tiếp đến MySQL qua giao thức TCP Port 3306 với các vùng bảng được phân quyền rõ ràng, đảm bảo tính nhất quán dữ liệu giao dịch.

**4. Chức năng chính**

**4.1 Quản lý tài khoản & Phân quyền (User & Auth Service)**
- Đăng ký, đăng nhập tài khoản người dùng.
- Xác thực hệ thống an toàn với **JWT (JSON Web Token)**.
- Phân quyền người dùng dựa trên vai trò (**Role-based Access Control: USER và ADMIN**).
- Quản lý thông tin hồ sơ cá nhân, đổi mật khẩu và xem danh sách vé điện tử đã đặt.

**4.2 Movie Discovery Platform (Catalog & Interaction Service)**
- Tìm kiếm phim theo tiêu đề, thể loại, diễn viên, đạo diễn hoặc từ khóa ngữ nghĩa.
- Phân loại danh mục phim: phim đang chiếu, phim sắp chiếu rạp, phim phổ biến, phim đánh giá cao.
- Xem thông tin chi tiết phim: poster, banner, trailer YouTube, thời lượng, điểm Bayesian Rating và các phim tương tự.
- Quản lý danh sách phim yêu thích, danh sách muốn xem và lịch sử tương tác.
- Đánh giá và chấm điểm phim chi tiết theo thang điểm 1–10 sao.
- Bảng điều khiển quản trị (**Admin Dashboard**): thống kê số lượng phim, người dùng, lượt đánh giá, doanh thu vé và quản lý CRUD danh mục phim.

**4.3 Phân hệ Giả lập Đặt vé & Thanh toán (Mock Cinema Vendor & Payment Service)**
- Tra cứu cụm rạp đối tác theo thành phố (Hà Nội, TP.HCM, Đà Nẵng...) với các hệ thống rạp tiêu biểu (**CGV, Galaxy Cinema, Lotte Cinema, Beta Cinemas**).
- Lựa chọn ngày chiếu, suất chiếu và định dạng phòng chiếu (2D Lồng tiếng, 2D Phụ đề).
- Sơ đồ chọn ghế trực quan theo thời gian thực phân chia các hạng ghế Standard, VIP, Sweetbox.
- Cơ chế khóa ghế và giao dịch nguyên tử chống đặt trùng ghế (**Race Condition Mitigation**) bằng **Row-level Locking (`SELECT ... FOR UPDATE`)**.
- Tích hợp cổng thanh toán quốc gia **VNPay Sandbox**: tạo URL thanh toán, mã hóa chữ ký số **HMAC-SHA512**, tự động xử lý IPN và Return URL để đối soát giao dịch thời gian thực.
- Xuất vé điện tử kèm **mã QR Code** định danh duy nhất phục vụ kiểm soát vé.
- **Smart Deeplink** điều hướng đặt vé trực tiếp đến website CGV, Galaxy Cinema hoặc Google Showtimes; tích hợp **TMDB Watch Providers** hiển thị liên kết xem trên Netflix, Apple TV theo mã vùng Việt Nam.

**4.4 Conversational Recommendation (Gợi ý qua hội thoại)**
- Giao diện trò chuyện tương tác thời gian thực với **Trợ lý AI MovieLoom**.
- Tự động nhận diện tâm trạng (vui vẻ, thư giãn, buồn bã, căng thẳng), sở thích tức thời và bối cảnh người xem.
- Nhận diện và tự động dịch tên phim từ tiếng Việt sang **tên tiếng Anh chính thức** để đối chiếu chuẩn xác với tập dữ liệu.
- Đề xuất danh sách phim phù hợp kèm lời giải thích tự nhiên, minh bạch về lý do lựa chọn.

**5. Recommendation Pipeline (Quy trình gợi ý phim)**

Hệ thống sử dụng quy trình xử lý dữ liệu và gợi ý khép kín gồm 5 bước:

**Bước 1. Information Extraction & Intent Decomposition:** Khi người dùng tương tác qua khung chat hoặc trang chủ, truy vấn kèm thông tin tâm trạng được gửi đến AI Engine. Mô hình **Google Gemini 2.5 Flash** phân tích ý định câu hỏi (xác định có cần đề xuất phim hay không, tìm phim tương tự hay tìm đích danh tác phẩm), dịch tên phim tiếng Việt sang tên tiếng Anh chính thức nếu có, và trích xuất 3–5 từ khóa cốt lõi về thể loại/nội dung để phục vụ tìm kiếm vector.

**Bước 2. Vector Fusion:** Từ khóa trích xuất được đưa qua mô hình **SentenceTransformer (paraphrase-multilingual-MiniLM-L12-v2)** để tạo vector truy vấn 384 chiều. Đồng thời, lịch sử xem, thích và không thích của người dùng từ User Interaction Service được tổng hợp thành vector hồ sơ sở thích thông qua thuật toán **Rocchio User Profile**. Hệ thống thực hiện dung hợp vector theo tỷ lệ **70% Vector truy vấn** và **30% Vector hồ sơ Rocchio**, sau đó chuẩn hóa L2 nhằm cân bằng giữa nhu cầu tức thời và sở thích dài hạn.

**Bước 3. Candidate Retrieval:** Thư viện **FAISS** thực hiện tìm kiếm vector tương đồng (**Approximate Nearest Neighbor Search**) trên toàn bộ kho phim để rút gọn xuống danh sách **Top-100 ứng viên** tiềm năng. Hệ thống áp dụng bộ lọc có cấu trúc (**Structured Metadata Filtering**) để phân tách phim đã chiếu (`released`) hoặc phim sắp chiếu rạp (`upcoming`), lọc theo năm phát hành, thể loại và loại trừ các phim người dùng đã xem hoặc đánh giá trước đó.

**Bước 4. Dynamic Adaptive Hybrid Personalized Ranking:** Danh sách 100 ứng viên được đưa vào phân hệ xếp hạng lai đa nhân tố:
- **Xác định trọng số thích ứng động ($\alpha_u$):** Dựa trên số lượng đánh giá của người dùng: với người dùng mới (0 đánh giá), $\alpha_u = 1.0$ (ưu tiên 100% Content-based); với 1–4 đánh giá, $\alpha_u = 0.70$; với 5–14 đánh giá, $\alpha_u = 0.50$; với từ 15 đánh giá trở lên, $\alpha_u = 0.35$ (ưu tiên 65% Collaborative Filtering).
- **Điểm nội dung ($S_{\text{CB}}$):** Tính dựa trên độ tương đồng Cosine, điểm Bayesian Rating và chỉ số Popularity chuẩn hóa Logarithm.
- **Điểm lọc cộng tác ($S_{\text{CF\_norm}}$):** Tính toán từ mô hình **Item-based Collaborative Filtering** với độ đo **Adjusted Cosine Similarity** và chuẩn hóa về đoạn $[0.0, 1.0]$.
- **Điểm lai tổng hợp ($S_{\text{hybrid}}$):** Tổ hợp có trọng số: $S_{\text{hybrid}} = \alpha_u \cdot S_{\text{CB}} + (1 - \alpha_u) \cdot S_{\text{CF\_norm}}$.
- **Khuếch đại từ lịch sử đặt vé (Booking Affinity Boosting):** Nếu phim ứng viên cùng thể loại hoặc đạo diễn với tác phẩm người dùng đã từng chi tiền đặt vé thực tế ngoài rạp thông qua phân hệ Mock Cinema Vendor, hệ thống cộng thưởng thêm **20% điểm số** (nhân hệ số 1.20) vào điểm cuối cùng: $S_{\text{final}} = S_{\text{hybrid}} \times 1.20$.

**Bước 5. Diversification & Explainable AI:** Danh sách ứng viên sau khi chấm điểm được đưa qua thuật toán **Maximal Marginal Relevance (MMR)** với hệ số $\lambda = 0.70$ để loại bỏ các phim quá trùng lặp về phong cách, đảm bảo độ đa dạng cho danh mục kết quả. Hệ thống tự động sinh lời giải thích trực quan, minh bạch lý do đề xuất (ví dụ: giải thích tỷ lệ phần trăm giữa gu phim cá nhân, xu hướng cộng đồng và sự ưu tiên từ phim đã đặt vé), giúp người dùng an tâm và hiểu rõ đề xuất nhận được.

**6. Chiến lược giải quyết bài toán Khởi động lạnh (Cold Start Strategy)**

**Đối với người dùng mới (chưa có lịch sử tương tác hoặc đánh giá):**
- Hệ thống tự động thiết lập trọng số thích ứng **$\alpha_u = 1.0$**, kích hoạt 100% chế độ **Content-based Filtering** kết hợp điểm số uy tín **Bayesian Rating** và **Popularity** toàn cục.
- Khai thác trực tiếp từ khóa hội thoại thời gian thực, tâm trạng lựa chọn và thể loại ưa thích ban đầu để xây dựng vector truy vấn mà không phụ thuộc vào ma trận người dùng - phim.
- Tỷ lệ phục vụ gợi ý trong kịch bản Cold-Start đạt tuyệt đối **100.0%** mà không bị lỗi thiếu dữ liệu.

**Đối với người dùng có dữ liệu tương tác tăng dần:**
- Trọng số $\alpha_u$ tự động chuyển dịch linh hoạt (từ 0.70 sang 0.50 và 0.35), cho phép thuật toán **Collaborative Filtering** đóng góp tỷ trọng ngày càng lớn khi người dùng có nhiều đánh giá hơn.
- Kết hợp đồng thời lịch sử đánh giá chi tiết (**Explicit Feedback**), lịch sử xem/thích (**Rocchio Profile**) và hành vi đặt vé rạp thành công (**Implicit Feedback**) để tối ưu hóa độ chính xác cá nhân hóa.

**7. Dữ liệu thử nghiệm (Dataset)**

Hệ thống sử dụng các tập dữ liệu chuẩn mực trong nghiên cứu và thực nghiệm:
- **TMDB 5000 Movies Dataset:** Dữ liệu phong phú gồm **4,811 bộ phim** với đầy đủ metadata bao gồm tiêu đề, tóm tắt nội dung, thể loại, dàn diễn viên chính, đạo diễn, ngày phát hành, độ phổ biến (Popularity), điểm đánh giá và mã YouTube trailer.
- **Benchmark User Interaction Dataset:** Tập dữ liệu thực nghiệm gồm **841 lượt đánh giá chi tiết** (thang điểm 1–10 sao) từ **55 người dùng** trên **34 bộ phim chuẩn** (`benchmark_movie_ratings.sql`), mô phỏng chân thực hành vi của các nhóm người dùng từ mới đến thâm niên để đánh giá thuật toán.
- **Dữ liệu trailer video:** Tham chiếu trực tiếp từ **YouTube** thông qua cơ chế nhúng với `trailer_youtube_key`, tuân thủ chính sách bản quyền và không lưu trữ file video tại máy chủ hệ thống.

**8. Công nghệ sử dụng**

- **Frontend:** React 19, Vite, TailwindCSS v4, React Router v7, Axios, Lucide React, GSAP (micro-animations), React Markdown.
- **API Gateway & Core Backend Services:** Java 21, Spring Boot 3.x/4.x, Spring Cloud Gateway, Spring Security, Spring Data JPA, JWT (jjwt 0.12.6), RestTemplate.
- **Mock Cinema Ticket Vendor & Payment Service:** Node.js, Express, MySQL2, vnpay SDK (HMAC-SHA512), UUID.
- **AI Engine & Recommendation:** Python 3.11+, FastAPI, SentenceTransformers (paraphrase-multilingual-MiniLM-L12-v2), thư viện vector FAISS, Google GenAI SDK (Gemini 2.5 Flash), NumPy, SQLAlchemy, RapidFuzz.
- **Cơ sở dữ liệu:** MySQL 8.x (`movieloom_db`).
- **Kiến trúc & Hạ tầng:** Kiến trúc Microservices phân tán kết hợp mô hình API Gateway / BFF, giao tiếp RESTful API nội bộ, định hướng container hóa với Docker và mở rộng với Apache Kafka cùng Redis Cache.

**9. Đánh giá chất lượng gợi ý (Recommendation Evaluation)**

Hệ thống triển khai phân hệ đo lường và đánh giá thực nghiệm độc lập theo phương pháp khoa học chuẩn:
- **Phương pháp phân tách theo chuỗi thời gian thực (Temporal Split 80/20):** Sử dụng 80% lượt tương tác đầu tiên theo mốc thời gian `created_at` để huấn luyện (Train Set) và 20% lượt tương tác tương lai sau mốc thời gian T để kiểm thử (Test Set) nhằm loại bỏ hoàn toàn rò rỉ dữ liệu tương lai (Temporal Data Leakage).
- **Ngưỡng phù hợp Ground-truth:** Một bộ phim được coi là thực sự phù hợp với người dùng nếu điểm đánh giá thực tế trong tương lai đạt từ **7.0/10 sao trở lên**.

**Kết quả đo lường thực nghiệm:**
- **Precision@K và Recall@K (K = 3, 5, 10):** Tại vị trí Top-3 hiển thị đầu tiên trên trang chủ (khu vực quan trọng nhất đối với trải nghiệm người dùng), mô hình **MovieLoom Hybrid ReSys đạt Precision@3 = 8.33% và Recall@3 = 12.08%**, vượt trội so với cả hai mô hình đơn lẻ là Content-Based thuần túy (6.67%) và Collaborative Filtering thuần túy (6.67%).
- **NDCG@K (Normalized Discounted Cumulative Gain):** Đo lường năng lực xếp hạng theo thang điểm thực tế 1–10 sao. Mô hình Hybrid đạt **NDCG@3 = 0.0895**, cao hơn Content-Based (0.0843) và Collaborative Filtering (0.0611).
- **Catalog Coverage (Phá vỡ bong bóng thông tin):** Mô hình Hybrid đề xuất tới **47 bộ phim độc nhất** trên toàn hệ thống (đạt độ phủ 0.98%), tăng độ đa dạng danh mục lên **+27.0%** so với Content-Based (36 phim) và Collaborative Filtering (37 phim).
- **Đánh giá kịch bản Cold-Start:** Trong khi Collaborative Filtering thuần túy chỉ phục vụ được 22.7% yêu cầu do thiếu ma trận người dùng, mô hình Hybrid đạt tỷ lệ phục vụ tuyệt đối **100.0%**, duy trì **Precision@5 = 7.00%** và **NDCG@5 = 0.1025**.
- **Sai số dự đoán điểm:** Đo lường chính xác các chỉ số sai số tuyệt đối trung bình (**MAE**) và căn bậc hai sai số bình phương trung bình (**RMSE**) trên tập dữ liệu kiểm thử.

**10. Đóng góp của đề tài**

- **Hiện thực hóa kiến trúc Microservices phân tán hoàn chỉnh:** Phân rã độc lập các ranh giới nghiệp vụ giữa Gateway/BFF, User & Auth, Movie Catalog, User Interaction, Mock Cinema Vendor và các AI RecSys Services, tạo nền tảng linh hoạt, cho phép phát triển, bảo trì và mở rộng độc lập từng thành phần.
- **Khép kín vòng đời trải nghiệm người dùng với Mock Cinema Vendor:** Giải quyết bài toán thiếu hụt Public API của các cụm rạp thương mại bằng phân hệ mock vendor, kết nối liền mạch chu trình từ Khám phá phim, Gợi ý hội thoại qua LLM, Xem trailer, Đặt vé rạp thanh toán trực tuyến qua VNPay, cho đến Đánh giá chấm điểm và tự động học tăng cường sở thích.
- **Đề xuất mô hình Two-Stage Hybrid với trọng số thích ứng động:** Giải quyết triệt để bài toán Cold-Start thông qua cơ chế tự động chuyển dịch trọng số $\alpha_u$ theo độ trưởng thành dữ liệu người dùng, đồng thời tích hợp cơ chế **Booking Affinity Boosting (+20%)** để chuyển hóa hành vi mua vé thực tế thành tín hiệu gợi ý có trọng số cao nhất.
- **Đảm bảo tính minh bạch với Explainable AI:** Tách biệt khâu tính điểm toán học ở Backend và khâu giải thích của LLM, giúp hệ thống vừa kiểm soát chặt chẽ điểm số, vừa tạo ra lời giải thích tự nhiên, gia tăng độ tin cậy của người dùng.

**11. Hướng mở rộng**

1. **Voice Conversational Recommendation:** Tích hợp công nghệ Speech-to-Text (STT) và Text-to-Speech (TTS) nhằm phát triển tính năng tìm kiếm, tư vấn và trò chuyện gợi ý phim hoàn toàn bằng giọng nói thời gian thực.
2. **Preference Analytics Dashboard:** Xây dựng hệ thống phân tích sâu dữ liệu lịch sử xem phim và trực quan hóa hồ sơ sở thích lâu dài của người dùng bằng biểu đồ mạng nhện (Radar Chart) theo đa chiều nội dung, giúp người dùng tự khám phá những mảng thể loại mới lạ.
3. **Hoàn thiện hạ tầng Event-Driven với Apache Kafka và Redis:** Triển khai Apache Kafka để truyền nhận bất đồng bộ toàn bộ luồng sự kiện hành vi (click, xem chi tiết, đặt vé, review) sang hàng đợi xử lý của AI Worker, kết hợp tầng bộ nhớ đệm kép Redis (Prompt Cache và Recommendation Cache) nhằm giảm độ trễ phản hồi hệ thống xuống mức mili giây trong điều kiện tải cao.
