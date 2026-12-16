# Báo Cáo Nâng Cấp & Nguyên Lý Hoạt Động Chatbot AI MovieLoom

Tài liệu này tổng hợp toàn bộ các hạng mục đã nâng cấp cho hệ thống **Chatbot tư vấn phim AI** của **MovieLoom**, đồng thời giải thích chi tiết kiến trúc, nguyên lý toán học và cơ chế vận hành qua các microservice.

---

## 1. Bối Cảnh & Các Hạn Chế Đã Khắc Phục

Trước khi nâng cấp, Chatbot của MovieLoom tồn tại 4 hạn chế chính:

1. **Hội thoại không nhớ ngữ cảnh (Stateless):** Mỗi lần gửi tin nhắn, Frontend chỉ gửi câu hỏi hiện tại (`userQuery`) và prompt Gemini chỉ xử lý một câu đơn lẻ. Các câu hỏi nối tiếp như *"còn phim nào khác không?"*, *"lọc sau năm 2020 thôi"*, *"giống phim thứ 2"* đều bị mất ngữ cảnh.
2. **Cá nhân hóa Rocchio chưa được kích hoạt thực tế:** `ai-service` đã cài đặt thuật toán `build_rocchio_profile_vector`, nhưng Frontend chưa gửi JWT token và `movie-service` chưa nạp dữ liệu tương tác của người dùng từ `interaction-service`.
3. **Điểm khớp và phản hồi biên chưa chuẩn:** Công thức tính điểm cộng thêm `+0.35` cho đạo diễn/diễn viên không giới hạn trần nên giao diện có thể hiển thị `> 100% khớp`; khi lọc trả về 0 phim vẫn giữ nguyên câu trả lời giới thiệu phim; prompt còn ghi tên cũ `MovieStream`.
4. **Trải nghiệm Frontend hạn chế:** `ChatBot` chỉ xuất hiện ở `HomePage` và `MoviesPage`, mất lịch sử khi chuyển trang, chưa có nút làm mới hội thoại và chưa có gợi ý câu hỏi nhanh / hỏi nối tiếp.

---

## 2. Kiến Trúc Tổng Thể Sau Nâng Cấp

```mermaid
flowchart LR
    UI["React SPA<br/>GlobalChatBot + ChatBot.jsx<br/>(sessionStorage + JWT + Chips)"] --> GW["API Gateway :8080<br/>(Xác thực JWT -> X-User-Id)"]
    GW --> MS["movie-service :8082<br/>RecommendationController"]
    MS -- "GET /internal/users/{id}/profile<br/>(X-Internal-Secret)" --> IS["interaction-service :8083<br/>InternalUserProfileController"]
    MS -- "findAllById (1 batch)" --> MDB[("movieloom_movie_db")]
    MS -- "POST /api/v1/recommend<br/>(chat_history + summary + user_history + fav_genres)" --> AI["ai-core-service :8000<br/>FastAPI"]
    AI --> CM["ContextManager<br/>(Sliding Window + Rolling Summary)"]
    CM --> GEM["Bước 1: Gemini Intent & Mode Router<br/>(chat | recommend | movie_qa | compare)"]
    GEM -- "recommend" --> ROC["Hybrid Retrieval (FAISS + BM25 RRF)<br/>+ Rocchio + MMR"]
    GEM -- "movie_qa / compare" --> EX["Exact Metadata Retrieval<br/>(Tra đúng phim từ lịch sử / tên phim)"]
    ROC --> RAG["Bước 2: RAG Grounded Generation<br/>(&lt;retrieved_movies&gt; + Fallback cục bộ)"]
    EX --> RAG
    RAG --> UI
```

---

## 3. Nguyên Lý Hoạt Động Chi Tiết

### 3.1. Quản Lý Ngữ Cảnh Hội Thoại Đa Lượt (`ContextManager`)

File: `ai-service/context_manager.py` & `ai-service/main.py`

Chatbot sử dụng mô hình **Cửa sổ trượt kết hợp Tóm tắt cuốn chiếu (Sliding Window + Rolling Summary)** để vừa nhớ hội thoại dài, vừa giới hạn chi phí token và độ trễ:

1. **Kiểm tra & làm sạch đầu vào (Validation & Sanitization):**
   - Giới hạn tối đa **20 tin nhắn** lịch sử nhận vào, cắt mỗi tin tối đa **500 ký tự**, tóm tắt tối đa **1.000 ký tự**.
   - Chỉ chấp nhận `role` hợp lệ (`user` / `assistant`), tự động gỡ các thẻ phân tách như `<system>`, `<conversation_context>` nhằm giảm rủi ro prompt injection.
2. **Cửa sổ trượt (`RECENT_WINDOW = 6` tin = 3 lượt hỏi–đáp):**
   - `6` tin nhắn gần nhất được giữ nguyên văn trong thẻ `<recent_turns>` để LLM hiểu chính xác các chi tiết vừa trao đổi.
   - Các tin nhắn cũ hơn bị đẩy ra khỏi cửa sổ trượt được gom vào `<older_turns_to_summarize>`.
3. **Tóm tắt cuốn chiếu trong đúng 1 lần gọi Gemini duy nhất:**
   - Thay vì gọi thêm 1 API Gemini riêng để tóm tắt (gây gấp đôi độ trễ và dễ chạm quota), trường `updated_summary` được gộp trực tiếp vào JSON schema `IntentDecomposition`.
   - Khi `<older_turns_to_summarize>` xuất hiện, Gemini gộp `<summary>` cũ + các lượt cũ thành bản tóm tắt mới ngắn gọn (`<= 3` câu) và trả về cho Frontend (`conversation_summary`).
   - Frontend cập nhật `summarizedCount` để không bao giờ gửi lặp các lượt đã được tóm tắt.
   - Nếu Gemini gặp lỗi/timeout hoặc chưa cấu hình API key, `ContextManager.build_local_rolling_summary()` tự sinh bản tóm tắt cục bộ theo quy tắc xác định (deterministic) để hệ thống không bị gián đoạn.
4. **Theo dõi siêu dữ liệu phim đã gợi ý cho FAISS:**
   - Mỗi lượt `assistant` lưu kèm `recommended_movie_ids` và `recommended_movie_titles`.
   - Khi người dùng hỏi *"còn phim nào khác không?"* / *"gợi ý thêm đi"*, cờ `exclude_previously_recommended = true` sẽ đưa toàn bộ `previously_recommended_ids` vào tập `excluded_ids` trước khi lọc FAISS → **không lặp lại phim cũ**.
   - Khi người dùng hỏi *"giống phim đầu tiên"* / *"phim thứ 2"*, cả Gemini lẫn fallback cục bộ (`resolve_ordinal_movie_reference`) đều ánh xạ chính xác sang tên phim tiếng Anh tương ứng trong lượt gần nhất.

---

### 3.2. Cá Nhân Hóa Theo Hồ Sơ Người Dùng (Rocchio Profile Vector)

File: `interaction-service/.../InternalUserProfileController.java`, `movie-service/.../RecommendationController.java`, `ai-service/main.py`

```mermaid
sequenceDiagram
    participant U as ChatBot.jsx (React)
    participant G as API Gateway (:8080)
    participant M as movie-service (:8082)
    participant I as interaction-service (:8083)
    participant A as ai-core-service (:8000)

    U->>G: POST /api/v1/recommendation/chat<br/>(Authorization: Bearer JWT)
    G->>M: Forward + Header X-User-Id
    M->>I: GET /internal/users/{userId}/profile<br/>(Header X-Internal-Secret)
    I-->>M: items: [{movieId, action: like/watch/dislike}]
    M->>M: 1 batch findAllById() -> Top 3 favorite genres
    M->>A: POST /api/v1/recommend<br/>(+ user_history + user_favorite_genres)
    A->>A: Rocchio Vector + FAISS + MMR
    A-->>U: ai_explanation + recommended_movies + personalized: true
```

#### Bước 1: Gom tín hiệu tương tác tại `interaction-service`
Endpoint nội bộ `GET /internal/users/{userId}/profile` (được bảo vệ bởi `InternalSecretFilter` với `X-Internal-Secret`) hợp nhất 3 nguồn dữ liệu theo độ ưu tiên:
- **Đánh giá tường minh (`movie_ratings`, thang 1–10):**
  - `score >= 7` $\rightarrow$ `like`
  - `score <= 4` $\rightarrow$ `dislike`
  - `5 <= score <= 6` $\rightarrow$ `watch`
- **Phim yêu thích (`movie_favorites`):** gán `like` (nâng cấp từ `watch`, không ghi đè `dislike` tường minh).
- **Lịch sử xem (`watch_history`):** gán `watch` nếu chưa có tín hiệu mạnh hơn.

#### Bước 2: Suy luận thể loại yêu thích tại `movie-service`
- Từ các phim có tín hiệu tích cực, `movie-service` gọi đúng **1 câu truy vấn batch** `movieRepository.findAllById(...)` (chống N+1 query).
- Tính điểm cho từng thể loại với trọng số `like = 2`, `watch = 1` (bỏ qua `dislike`), giữ nguyên các thể loại ghép nhiều từ (`Science Fiction`, `TV Movie`), rồi chọn **Top 3 `user_favorite_genres`**.
- Nếu `interaction-service` tạm mất kết nối, `movie-service` tự bắt lỗi và tiếp tục trả lời ở chế độ không cá nhân hóa (graceful degradation).

#### Bước 3: Điều chỉnh vector truy vấn theo thuật toán Rocchio tại `ai-service`
Gọi $P$ là tập vector phim tích cực (trọng số $w_i = 1.0$ cho `like`, $w_i = 0.6$ cho `watch`) và $N$ là tập vector phim `dislike`. Vector hồ sơ người dùng $\vec{p}$ được tính như sau:

$$\vec{\mu}_{pos} = \frac{\sum_{i \in P} w_i \vec{v}_i}{\sum_{i \in P} w_i}, \qquad \vec{\mu}_{neg} = \frac{1}{|N|} \sum_{j \in N} \vec{v}_j$$

$$\vec{p} = \text{normalize}_{L2}\left(\vec{\mu}_{pos} - 0.30 \cdot \vec{\mu}_{neg}\right)$$

Vector truy vấn ngữ nghĩa $\vec{q}$ (từ `SentenceTransformer` và có thể đã trộn với phim gốc nếu là truy vấn tìm phim tương tự) được hợp nhất với hồ sơ người dùng:

$$\vec{q}_{fused} = \text{normalize}_{L2}\left(0.70 \cdot \vec{q} + 0.30 \cdot \vec{p}\right)$$

Đồng thời, mọi phim trong `user_history` (đã xem / đã thích / không thích) được tự động đưa vào `excluded_ids` (trừ khi người dùng hỏi đích danh tên bộ phim đó).

#### Bước 4: Xếp hạng tổng hợp & Đa dạng hóa MMR
Điểm xếp hạng cuối cùng của ứng viên từ FAISS (`IndexFlatIP`) được kẹp trong đoạn $[0, 1]$:

$$S_{final} = \min\Big(1.0,\; 0.50 \cdot S_{sim} + 0.25 \cdot R_{bayesian} + 0.15 \cdot P_{norm} + 0.10 \cdot \mathbb{I}_{fav\_genre} + 0.35 \cdot \mathbb{I}_{person}\Big)$$

Cuối cùng, danh sách ứng viên đi qua **Maximal Marginal Relevance (MMR)** với $\lambda = 0.70$ để cân bằng giữa độ liên quan và độ đa dạng trước khi trả về `top_k` phim kèm cờ `"personalized": true/false`.

---

### 3.3. Kiến Trúc True RAG & Hybrid Retrieval (`rag_engine.py`)

File: `ai-service/rag_engine.py` & `ai-service/main.py`

Trước đây, Gemini sinh `chat_reply` **trước** khi biết FAISS tìm ra phim gì (chưa phải Grounded RAG). Sau khi nâng cấp lên **True RAG (Mức 2)**, hệ thống vận hành theo 3 bước:

#### Bước 1: Định tuyến chế độ truy vấn (`QueryMode`)
Gemini (và bộ phát hiện cục bộ `detect_fallback_query_mode`) phân loại câu hỏi vào 4 chế độ:
- `chat`: chào hỏi / xã giao → trả lời trực tiếp, không cần truy xuất.
- `recommend`: tìm kiếm / gợi ý danh sách phim mới → chạy **Hybrid Retrieval**.
- `movie_qa`: hỏi chi tiết về 1 bộ phim (nội dung, diễn viên, đạo diễn, thời lượng, điểm đánh giá, kể cả tham chiếu *"phim đầu tiên"*, *"phim thứ 2"*) → chạy **Exact Metadata Retrieval**.
- `compare`: so sánh 2 hay nhiều phim (vd: *"so sánh phim 1 & 2"*, *"phim nào ngắn hơn / điểm cao hơn?"*) → chạy **Exact Metadata Retrieval**.

#### Bước 2: Truy xuất lai Hybrid Retrieval (FAISS Dense + Lexical BM25 RRF)
Đối với chế độ `recommend`, kết quả tìm kiếm không còn phụ thuộc hoàn toàn vào vector ngữ nghĩa mà kết hợp hai nguồn:
1. **Dense Retrieval (FAISS `IndexFlatIP`):** Tìm theo độ tương đồng ngữ nghĩa từ `paraphrase-multilingual-MiniLM-L12-v2` (đã hòa trộn Rocchio Profile Vector).
2. **Lexical Retrieval (`LexicalBM25Index`):** Chỉ mục BM25 gọn nhẹ trong RAM (`k1 = 1.5`, `b = 0.75`) có trọng số theo từng trường metadata (`title: 3.0`, `original_title: 2.8`, `director: 2.5`, `top_cast: 2.2`, `genres: 2.0`, `keywords: 1.8`, `countries: 1.5`, `overview: 1.0`), tự đồng bộ lại mỗi khi có phim mới qua `/api/v1/movies/sync`.
3. **Hợp nhất bằng Weighted Reciprocal Rank Fusion (RRF):**

$$\text{RRF}(d) = \frac{0.72}{60 + \text{rank}_{dense}(d)} + \frac{0.28}{60 + \text{rank}_{lexical}(d)}$$

Độ tương đồng lai được tính từ điểm cosine thực tế và điểm RRF chuẩn hóa ($0.70 \cdot S_{dense} + 0.30 \cdot S_{rrf}$), kết hợp lọc ngôn ngữ tự động (`original_language`: `ko`, `ja`, `vi`, `zh`, `en` với cơ chế nới lỏng bộ lọc khi không có phim khớp).

#### Bước 3: Grounded Generation & Chống Ảo Giác (Strict Grounding)
- Sau khi truy xuất xong tập phim thực tế, `build_grounded_context()` đóng gói thông tin thật vào thẻ `<retrieved_movies>` gồm: tên phim, ngày phát hành, trạng thái, ngôn ngữ gốc, điểm TMDB, thời lượng, thể loại, đạo diễn, diễn viên chính và tóm tắt nội dung.
- `generate_grounded_reply()` yêu cầu Gemini trả lời **chỉ dựa trên `<retrieved_movies>`**, tuyệt đối không tự bịa chi tiết ngoài dữ liệu.
- Nếu Gemini bị timeout hoặc hết hạn mức (`429`), `synthesize_local_grounded_reply()` tự tổng hợp câu trả lời tiếng Việt (hoặc bảng so sánh điểm/thời lượng cho `compare`, trả lời đúng trọng tâm diễn viên/đạo diễn/tóm tắt cho `movie_qa`) trực tiếp từ metadata thật.
- API trả về thêm các trường minh bạch: `"grounded": true`, `"rag_mode": "recommend" | "movie_qa" | "compare"`, `"retrieval_method": "hybrid_rrf" | "exact_metadata"`.

---

### 3.4. Nâng Cấp Giao Diện & Trải Nghiệm Người Dùng (Frontend)

File: `frontend-web/src/App.jsx`, `frontend-web/src/components/ChatBot.jsx`

- **Gắn toàn cục (`GlobalChatBot` trong `App.jsx`):** Chatbot hiển thị xuyên suốt trên Trang chủ, Danh sách phim, Chi tiết phim, Trang diễn viên, Hồ sơ cá nhân, Vé của tôi; tự động ẩn ở `/login`, `/register`, `/admin`. Đã gỡ bỏ các mount trùng lặp ở `HomePage.jsx` và `MoviesPage.jsx`.
- **Bảo toàn phiên & Đồng bộ đăng nhập:**
  - Lưu `messages`, `conversationSummary`, `summarizedCount` vào `sessionStorage` (giới hạn tối đa 40 tin hiển thị để không đầy bộ nhớ).
  - Đính kèm `Authorization: Bearer <token>` từ `authHelper.js`; nếu gặp lỗi `401` (token hết hạn), tự xóa token cũ và gửi lại êm ái ở chế độ khách mà không làm mất câu hỏi hiện tại.
  - Lắng nghe sự kiện `auth-change` để xóa sạch phiên chat khi người dùng đăng xuất hoặc đổi tài khoản, tránh lộ lịch sử giữa các tài khoản.
  - Có nút **Cuộc trò chuyện mới** (`RotateCcw`) trên thanh tiêu đề để đặt lại ngữ cảnh bất cứ lúc nào.
- **Quick Prompt Chips & Follow-up Chips:**
  - Khi mới mở chat: hiển thị 4 gợi ý 1 chạm (*Phim hành động gay cấn*, *Phim sắp ra rạp*, *Phim chữa lành nhẹ nhàng*, *Phim khoa học viễn tưởng hay*).
  - Sau mỗi lượt AI đề xuất phim: hiển thị các chip hỏi nối tiếp (*Còn phim nào khác không?*, *Lọc sau năm 2020*, *Phim đầu tiên nói về gì?*, *So sánh phim 1 & 2*, *Giống phim đầu tiên*) giúp người dùng khai thác ngay cả hội thoại đa lượt lẫn **True RAG**.
- **Nhãn cá nhân hóa & RAG:** Tự động đổi tiêu đề theo chế độ (*Đề xuất cá nhân hóa cho bạn*, *Thông tin phim*, *Phim đang so sánh*) gọn gàng, sạch sẽ.

---

## 4. Tổng Hợp Các File Đã Tạo Mới & Chỉnh Sửa

| Service | File | Thay đổi chính |
|---|---|---|
| `ai-service` | `ai-service/context_manager.py` *(mới)* | Module `ContextManager`: validate, sliding window, rolling summary, theo dõi phim đã gợi ý, helper cho fallback |
| `ai-service` | `ai-service/rag_engine.py` *(mới)* | Module True RAG: `LexicalBM25Index`, Weighted RRF, `QueryMode` (`recommend`/`movie_qa`/`compare`), `<retrieved_movies>`, Grounded Generation & Local Fallback |
| `ai-service` | `ai-service/main.py` | Tích hợp `ContextManager` & `rag_engine`, Hybrid Retrieval (FAISS + BM25 RRF), `movie_qa`/`compare`, lọc ngôn ngữ, trọng số Rocchio, cờ `personalized`/`grounded`/`rag_mode` |
| `ai-service` | `ai-service/tests/test_context_manager.py`, `test_rag_engine.py` *(mới)* | Unit tests cho `ContextManager` (5 tests) và `rag_engine` (4 tests) |
| `ai-service` | `ai-service/tests/test_ai_service.py` | Bổ sung tests đa lượt, tóm tắt cuốn chiếu, kẹp điểm, Rocchio personalization và True RAG end-to-end |
| `interaction-service` | `.../controller/InternalUserProfileController.java` *(mới)* | Endpoint nội bộ `GET /internal/users/{userId}/profile` tổng hợp `like`/`watch`/`dislike` |
| `interaction-service` | `.../InteractionServiceTests.java` | Bổ sung test tổng hợp hồ sơ Rocchio & bảo mật `InternalSecretFilter` |
| `movie-service` | `.../dto/ChatHistoryItemDTO.java` *(mới)* | DTO cho từng tin nhắn lịch sử hội thoại |
| `movie-service` | `.../dto/RecommendationRequestDTO.java` | Thêm `chatHistory` và `conversationSummary` |
| `movie-service` | `.../controller/RecommendationController.java` | Chuyển tiếp `chat_history`/`conversation_summary`, nạp hồ sơ từ `interaction-service` & suy luận top 3 thể loại yêu thích |
| `movie-service` | `.../application.properties` & `docker-compose.yml` | Bổ sung `INTERACTION_SERVICE_URL` và `INTERNAL_SECRET` cho `movie-service` |
| `movie-service` | `.../MovieServiceTests.java` | Bổ sung tests forward ngữ cảnh chat & nạp hồ sơ Rocchio |
| `frontend-web` | `frontend-web/src/components/ChatBot.jsx` | Lịch sử + tóm tắt cuốn chiếu, `sessionStorage`, JWT auth + 401 retry, Reset chat, Quick/Follow-up Chips, nhãn cá nhân hóa |
| `frontend-web` | `frontend-web/src/App.jsx` | Mount `GlobalChatBot` toàn cục (ẩn ở `/login`, `/register`, `/admin`) |
| `frontend-web` | `frontend-web/src/pages/HomePage.jsx`, `MoviesPage.jsx` | Gỡ bỏ các `<ChatBot />` gắn cục bộ bị trùng |

---

## 5. Kết Quả Kiểm Thử Tự Động

Toàn bộ **52/52 unit tests** trên 3 microservice đều vượt qua (`PASS`):

| Microservice | Lệnh kiểm thử | Kết quả |
|---|---|---|
| `ai-service` (Python) | `python -m unittest discover -s ai-service\tests -v` | **17/17 PASS** |
| `movie-service` (Java 21) | `cd movie-service ; .\mvnw.cmd test` | **18/18 PASS** |
| `interaction-service` (Java 21) | `cd interaction-service ; .\mvnw.cmd test` | **17/17 PASS** |

---

## 6. Hướng Dẫn Build & Kiểm Thử Thực Tế Trên Docker

Chạy lệnh sau tại thư mục gốc dự án để cập nhật 4 container vừa thay đổi:

```powershell
docker compose up -d --build interaction-service movie-service ai-core-service frontend-web
```

### Kịch bản kiểm thử nhanh trên trình duyệt (`http://localhost:5173`)
1. **Kiểm tra gắn toàn cục:** Mở trang chủ, chuyển sang `/movies` và vào một trang chi tiết `/movie/:id` → nút Chatbot vẫn giữ nguyên ở góc dưới bên phải và giữ nguyên hội thoại; vào `/login` hoặc `/admin` → Chatbot tự ẩn.
2. **Kiểm tra hội thoại đa lượt:** Bấm chip *"Phim hành động gay cấn"* → sau khi bot trả 3 phim, bấm tiếp chip *"Còn phim nào khác không?"* (3 phim mới không trùng 3 phim cũ) → bấm tiếp *"Lọc sau năm 2020"* (chỉ ra phim từ 2020 trở đi) → bấm *"Giống phim đầu tiên"*.
3. **Kiểm tra cá nhân hóa Rocchio:** Đăng nhập tài khoản, thả tim hoặc chấm `8–10` điểm cho vài phim thể loại bạn thích (vd: Khoa học viễn tưởng) → mở Chatbot hỏi *"gợi ý phim hay cuối tuần"* → bot hiển thị **"Đề xuất cá nhân hóa cho bạn:"**, ưu tiên gu đã thích và loại bỏ phim đã xem/đánh giá thấp.
4. **Kiểm tra True RAG (Hỏi đáp & So sánh từ dữ liệu thật):** Sau khi bot đề xuất phim, bấm chip *"Phim đầu tiên nói về gì?"* hoặc *"So sánh phim 1 & 2"* → bot trả lời kèm điểm TMDB, thời lượng, đạo diễn, diễn viên khớp 100% với DB; thử hỏi theo tên đạo diễn/quốc gia (vd: *"phim kinh dị Hàn Quốc Bong Joon-ho"*) để kiểm tra Hybrid Retrieval (FAISS + BM25 RRF).
