`BAO_CAO_COLLABORATIVE_FILTERING.md`

```markdown
# 📑 TÀI LIỆU THUYẾT MINH THUẬT TOÁN & CÔNG THỨC TÍNH TOÁN

# TÍNH NĂNG: ITEM-BASED COLLABORATIVE FILTERING

**Đồ án Tốt nghiệp: Hệ thống Nền tảng Điện ảnh MovieLoom**

---

## I. MỤC TIÊU CỦA TÍNH NĂNG

Hệ thống MovieLoom triển khai một pipeline gợi ý phim độc lập dựa trên
**Item-based Collaborative Filtering**.

Khác với phương pháp Content-based sử dụng thông tin nội dung như thể loại,
đạo diễn, diễn viên hoặc mô tả phim, Collaborative Filtering chỉ dựa trên
lịch sử đánh giá của cộng đồng người dùng.

Mục tiêu của hệ thống là tìm ra mối quan hệ giữa các bộ phim dựa trên hành vi
đánh giá thực tế của người dùng. Nếu nhiều người dùng cùng đánh giá hai bộ phim
theo xu hướng tương tự nhau, hai bộ phim đó sẽ được xem là tương đồng.

Khi một người dùng đánh giá cao một bộ phim, hệ thống sẽ tìm các bộ phim tương
đồng với bộ phim đó và dự đoán mức độ phù hợp để đề xuất những bộ phim mà người
dùng chưa đánh giá.

Pipeline được triển khai độc lập với các hệ thống:

- Content-based Recommendation.
- FAISS Vector Search.
- Sentence Transformer Embedding.
- Gemini Conversational Recommendation.
- Popularity-based Ranking.
- Bayesian Rating.

---

## II. DỮ LIỆU ĐẦU VÀO

### 1. Bảng dữ liệu Rating

Dữ liệu đầu vào được lưu trong bảng `movie_ratings` của MySQL.

| Trường | Ý nghĩa |
|---|---|
| `user_id` | ID người dùng |
| `movie_id` | ID bộ phim |
| `score` | Điểm đánh giá từ 1 đến 10 |
| `created_at` | Thời điểm tạo rating |
| `updated_at` | Thời điểm cập nhật rating |

Mỗi cặp `(user_id, movie_id)` chỉ xuất hiện một lần nhờ ràng buộc duy nhất:

```text
UNIQUE(user_id, movie_id)
```

Nếu người dùng đánh giá lại cùng một bộ phim, hệ thống sẽ cập nhật bản ghi
cũ thay vì tạo thêm một bản ghi mới.

### 2. Mô hình dữ liệu dạng sparse matrix

Hệ thống không tạo một ma trận hai chiều đầy đủ trong NumPy. Thay vào đó,
dữ liệu được lưu bằng các cấu trúc dictionary thưa:

```python
cached_ratings_by_user[user_id][movie_id] = score
cached_ratings_by_item[movie_id][user_id] = score
```

Trong đó:

```python
cached_ratings_by_user
```

dùng để truy xuất nhanh các phim mà một người dùng đã đánh giá.

```python
cached_ratings_by_item
```

dùng để truy xuất nhanh danh sách người dùng đã đánh giá một bộ phim.

Cách biểu diễn này phù hợp với dữ liệu rating thưa, vì mỗi người dùng thường
chỉ đánh giá một phần nhỏ trong tổng số phim của hệ thống.

Ví dụ:

```text
User 1:
    Movie 101 = 9
    Movie 102 = 8

User 2:
    Movie 101 = 8
    Movie 102 = 9
    Movie 103 = 8
```

Có thể biểu diễn dưới dạng ma trận:

| User / Movie | Movie 101 | Movie 102 | Movie 103 |
|---|---:|---:|---:|
| User 1 | 9 | 8 | - |
| User 2 | 8 | 9 | 8 |

Ký hiệu `-` biểu thị user chưa đánh giá bộ phim tương ứng.

---

## III. KIẾN TRÚC TRIỂN KHAI

Pipeline Collaborative Filtering được tách thành một service FastAPI
độc lập với AI service Content-based hiện tại.

```text
[ Frontend React ]
        │
        │ GET /api/v1/collaborative/recommendations
        ▼
[ Spring Boot Backend ]
        │
        │ Xác định user hiện tại
        │ Gọi FastAPI CF Service
        ▼
[ FastAPI Collaborative Service ]
        │
        │ Đọc cache rating trong RAM
        │ Tính Item-item Similarity
        │ Tính Predicted Score
        ▼
[ Spring Boot Backend ]
        │
        │ Lấy metadata phim từ MySQL
        ▼
[ Frontend React ]
        │
        └── Hiển thị hàng phim đề xuất
```

Các file chính:

```text
ai-service/collaborative_service.py

backend-service/src/main/java/
└── com/moviestream/backend_service/
    ├── controller/
    │   └── CollaborativeFilteringController.java
    ├── dto/
    │   ├── CollaborativeRatingDTO.java
    │   ├── CollaborativeRequestDTO.java
    │   ├── CollaborativeRecommendationDTO.java
    │   └── CollaborativeResponseDTO.java
    ├── repository/
    │   └── MovieRatingRepository.java
    └── service/
        └── MovieRatingService.java

frontend-web/src/components/
└── CollaborativeRecommendationRow.jsx
```

---

## IV. QUY TRÌNH NẠP DỮ LIỆU VÀO CACHE

### 1. Đọc dữ liệu trực tiếp từ MySQL

FastAPI sử dụng SQLAlchemy để kết nối trực tiếp tới MySQL:

```python
engine = create_engine(DB_URL)
```

Trong hàm `load_data_from_db()`, service thực hiện truy vấn:

```sql
SELECT user_id, movie_id, score
FROM movie_ratings
WHERE score IS NOT NULL
```

FastAPI không nhận toàn bộ danh sách rating từ Spring Boot qua HTTP. Thay vào
đó, FastAPI tự đọc dữ liệu từ database.

Điều này giúp giảm:

- Kích thước request giữa hai service.
- Thời gian serialize và deserialize JSON.
- Chi phí truyền hàng nghìn bản ghi rating.
- Sự phụ thuộc vào payload rating do Spring Boot tạo ra.

### 2. Tạo hai chỉ mục rating

Mỗi bản ghi rating được nạp vào hai cấu trúc:

```python
new_ratings_by_user[row.user_id][row.movie_id] = float(row.score)
new_ratings_by_item[row.movie_id][row.user_id] = float(row.score)
```

Sau đó hệ thống tính điểm trung bình của từng user:

```python
new_user_mean_ratings = calculate_user_means(new_ratings_by_user)
```

Điểm trung bình này được dùng trong công thức Adjusted Cosine Similarity.

### 3. Atomic Swap

Hệ thống không xóa trực tiếp cache đang được request sử dụng. Thay vào đó,
hệ thống xây dựng cache mới trong các biến tạm:

```python
new_ratings_by_user
new_ratings_by_item
new_user_mean_ratings
```

Sau khi đọc database và tính toán hoàn tất, hệ thống thay thế tham chiếu:

```python
cached_ratings_by_user = new_ratings_by_user
cached_ratings_by_item = new_ratings_by_item
user_mean_ratings = new_user_mean_ratings
```

Cách này giúp request đang chạy tiếp tục đọc cache cũ ổn định, trong khi các
request tiếp theo sẽ sử dụng cache mới.

Đây là cơ chế **Atomic Swap**, giúp hạn chế trạng thái cache bị đọc dở dang
trong thời điểm dữ liệu đang được làm mới.

---

## V. CƠ CHẾ LÀM MỚI CACHE

### 1. Làm mới khi FastAPI khởi động

FastAPI sử dụng `lifespan` để gọi:

```python
load_data_from_db()
```

ngay khi service bắt đầu.

### 2. Làm mới định kỳ

Background Scheduler được cấu hình để chạy lại mỗi 5 phút:

```python
scheduler.add_job(
    load_data_from_db,
    "interval",
    minutes=5
)
```

Nhờ đó, các rating mới được cập nhật vào bộ nhớ mà không cần khởi động lại
AI service.

### 3. Làm mới thủ công

FastAPI cung cấp endpoint:

```http
POST /api/v1/cf/refresh
```

Endpoint này yêu cầu header bảo mật nội bộ:

```http
X-Internal-Secret: movieloom-secret-key-2026
```

Secret được đọc từ biến môi trường:

```python
INTERNAL_SECRET = os.getenv(
    "CF_INTERNAL_SECRET",
    "movieloom-secret-key-2026"
)
```

Nếu secret không hợp lệ, service trả về:

```http
403 Forbidden
```

### 4. Refresh sau khi user rating

Khi người dùng thêm, cập nhật hoặc xóa rating, Spring Boot:

1. Ghi thay đổi vào MySQL.
2. Flush dữ liệu trong transaction.
3. Chờ transaction commit thành công.
4. Gọi FastAPI refresh trong background.
5. Không chặn response trả về frontend.
6. Nếu FastAPI bị lỗi, thao tác rating vẫn không bị thất bại.

Luồng này được triển khai trong:

```text
MovieRatingService.java
```

Cơ chế `TransactionSynchronization` bảo đảm refresh chỉ được gọi sau
`afterCommit()`.

---

## VI. CÔNG THỨC ADJUSTED COSINE SIMILARITY

### 1. Lý do sử dụng Adjusted Cosine

Hai người dùng có thể sử dụng thang điểm khác nhau:

- Người dùng dễ tính thường cho điểm cao.
- Người dùng khó tính thường cho điểm thấp.

Ví dụ:

```text
User A: 8, 9, 10
User B: 5, 6, 7
```

Mặc dù User A cho điểm cao hơn User B, xu hướng đánh giá của họ có thể giống
nhau.

Để loại bỏ sự khác biệt trong thói quen chấm điểm, hệ thống trừ điểm trung bình
của từng user trước khi tính similarity.

### 2. Điểm trung bình của user

Với user $u$, điểm trung bình được tính như sau:

$$
\overline{r_u}
=
\frac{1}{|I_u|}
\sum_{i \in I_u} r_{u,i}
$$

Trong đó:

- $I_u$: tập các phim user $u$ đã đánh giá.
- $r_{u,i}$: điểm user $u$ dành cho phim $i$.
- $\overline{r_u}$: điểm rating trung bình của user $u$.

Trong code:

```python
def calculate_user_means(
    ratings_by_user
):
    means = {}

    for user_id, ratings in ratings_by_user.items():
        if ratings:
            means[user_id] = sum(ratings.values()) / len(ratings)

    return means
```

### 3. Tập user chung

Để so sánh hai phim $i$ và $j$, hệ thống tìm tập user đã đánh giá cả hai phim:

$$
U_{i,j}
=
U_i \cap U_j
$$

Trong code:

```python
common_users = set(first_ratings).intersection(second_ratings)
```

Hệ thống chỉ tính similarity khi có ít nhất hai user chung:

```python
if len(common_users) < 2:
    return 0.0, set()
```

Điều kiện này giúp tránh kết luận tương đồng từ quá ít dữ liệu.

### 4. Công thức

Adjusted Cosine Similarity giữa hai phim $i$ và $j$:

$$
sim(i,j)
=
\frac{
\sum_{u \in U_{i,j}}
(r_{u,i} - \overline{r_u})
(r_{u,j} - \overline{r_u})
}{
\sqrt{
\sum_{u \in U_{i,j}}
(r_{u,i} - \overline{r_u})^2
}
\sqrt{
\sum_{u \in U_{i,j}}
(r_{u,j} - \overline{r_u})^2
}
}
$$

Trong code:

```python
diff_1 = first_ratings[user_id] - user_mean
diff_2 = second_ratings[user_id] - user_mean

numerator += diff_1 * diff_2
first_denominator += diff_1 * diff_1
second_denominator += diff_2 * diff_2
```

Sau đó:

```python
denominator = (
    sqrt(first_denominator)
    * sqrt(second_denominator)
)
```

Nếu mẫu số bằng 0, hệ thống trả similarity bằng 0:

```python
if denominator == 0:
    return 0.0, set()
```

### 5. Ý nghĩa giá trị similarity

| Giá trị | Ý nghĩa |
|---:|---|
| Gần `1` | Hai phim có xu hướng được đánh giá giống nhau |
| Gần `0` | Không có quan hệ rõ ràng |
| Âm | Hai phim có xu hướng đánh giá ngược nhau |

Trong bước recommendation, hệ thống chỉ sử dụng similarity dương:

```python
if similarity <= 0:
    continue
```

Do đó, các phim có quan hệ ngược chiều không được dùng để tạo đề xuất.

---

## VII. CÔNG THỨC DỰ ĐOÁN ĐIỂM

Giả sử user hiện tại đã đánh giá các phim:

```text
Movie A = 9
Movie B = 8
```

Với phim ứng viên $c$, hệ thống tính similarity giữa $c$ và từng phim mà user
đã đánh giá.

Điểm dự đoán được tính bằng trung bình có trọng số:

$$
\hat{r}_{u,c}
=
\frac{
\sum_{j \in I_u}
sim(c,j) \times r_{u,j}
}{
\sum_{j \in I_u}
sim(c,j)
}
$$

Trong đó:

- $\hat{r}_{u,c}$: điểm dự đoán của user $u$ cho phim ứng viên $c$.
- $I_u$: các phim user $u$ đã đánh giá.
- $sim(c,j)$: similarity giữa phim ứng viên $c$ và phim $j$.
- $r_{u,j}$: điểm user $u$ đã cho phim $j$.

Trong code:

```python
weighted_score += similarity * user_score
similarity_total += similarity
```

Sau đó:

```python
predicted_score = (
    weighted_score / similarity_total
)
```

Điểm dự đoán được giới hạn trong đoạn từ 1 đến 10:

```python
predicted_score = min(
    max(predicted_score, 1.0),
    10.0
)
```

Việc giới hạn giúp bảo đảm điểm trả về luôn cùng thang đo với điểm rating
người dùng.

---

## VIII. QUY TRÌNH TẠO DANH SÁCH ĐỀ XUẤT

### Bước 1: Xác định rating của user hiện tại

```python
target_user_ratings = cached_ratings_by_user.get(
    user_id,
    {}
)
```

Nếu user chưa có rating:

```python
if not target_user_ratings:
    return []
```

Hệ thống không sử dụng Popularity hoặc Content-based fallback trong pipeline
CF thuần túy.

### Bước 2: Loại bỏ các phim user đã đánh giá

```python
all_movie_ids = set(cached_ratings_by_item)
rated_movie_ids = set(target_user_ratings)
candidate_movie_ids = (
    all_movie_ids - rated_movie_ids
)
```

Điều này bảo đảm hệ thống chỉ đề xuất các phim mà user chưa đánh giá.

### Bước 3: Tính điểm cho từng phim ứng viên

Với mỗi phim chưa đánh giá:

1. So sánh với toàn bộ phim user đã đánh giá.
2. Tính Adjusted Cosine Similarity.
3. Bỏ similarity không dương.
4. Tính predicted score.
5. Ghi nhận danh sách user hỗ trợ similarity.

### Bước 4: Tính số lượng user hỗ trợ

Hệ thống sử dụng một tập hợp:

```python
supporting_users = set()
```

Sau mỗi lần tính similarity:

```python
supporting_users.update(common_users)
```

Kết quả:

```python
similarity_support = len(supporting_users)
```

Giá trị này biểu thị số user duy nhất đã đóng góp vào các mối quan hệ tương
đồng dùng để tạo recommendation.

### Bước 5: Sắp xếp và lấy Top-K

```python
recommendations.sort(
    key=lambda item: item.predicted_score,
    reverse=True
)
```

Sau đó hệ thống trả về:

```python
recommendations[:top_k]
```

`top_k` được giới hạn từ 1 đến 50 bằng Pydantic:

```python
top_k: int = Field(
    default=10,
    ge=1,
    le=50
)
```

---

## IX. API CỦA COLLABORATIVE FILTERING

### 1. Health Check

```http
GET /api/v1/cf/health
```

Response:

```json
{
  "status": "ok",
  "algorithm": "item-based-collaborative-filtering"
}
```

### 2. Recommendation API

```http
POST /api/v1/cf/recommend
```

Request:

```json
{
  "user_id": 1,
  "top_k": 10
}
```

FastAPI không nhận danh sách ratings trong request. Service tự đọc rating từ
MySQL và sử dụng cache trong RAM.

Response:

```json
{
  "algorithm": "item-based-collaborative-filtering (adjusted cosine)",
  "user_id": 1,
  "recommendations": [
    {
      "movie_id": 103,
      "predicted_score": 8.7,
      "similarity_support": 4
    }
  ]
}
```

### 3. Refresh Cache API

```http
POST /api/v1/cf/refresh
```

Header bắt buộc:

```http
X-Internal-Secret: movieloom-secret-key-2026
```

Response:

```json
{
  "status": "success",
  "message": "Đã làm mới cache nguyên tử"
}
```

### 4. Spring Boot Gateway API

Frontend không gọi trực tiếp FastAPI. Frontend gọi Spring Boot:

```http
GET /api/v1/collaborative/recommendations?topK=10
```

Spring Boot thực hiện:

1. Xác định user từ JWT.
2. Gọi FastAPI CF service.
3. Nhận các `movie_id` được đề xuất.
4. Truy vấn metadata phim trong MySQL.
5. Trả về kết quả hoàn chỉnh cho frontend.

---

## X. DTO VÀ CHUYỂN ĐỔI DỮ LIỆU

### 1. CollaborativeRequestDTO

```java
public record CollaborativeRequestDTO(
        @JsonProperty("user_id")
        Long userId,

        @JsonProperty("top_k")
        Integer topK
) {
}
```

DTO chuyển đổi tên thuộc tính Java từ camelCase sang snake_case mà FastAPI
đang sử dụng.

### 2. CollaborativeRecommendationDTO

```java
public record CollaborativeRecommendationDTO(
        @JsonProperty("movie_id")
        Long movieId,

        @JsonProperty("predicted_score")
        Double predictedScore,

        @JsonProperty("similarity_support")
        Integer similaritySupport
) {
}
```

### 3. CollaborativeResponseDTO

```java
public record CollaborativeResponseDTO(
        String algorithm,

        @JsonProperty("user_id")
        Long userId,

        List<CollaborativeRecommendationDTO>
            recommendations
) {
}
```

Việc ánh xạ rõ ràng bằng `@JsonProperty` giúp tránh lỗi không tương thích giữa
định dạng JSON của Java và Python.

---

## XI. LUỒNG SPRING BOOT

Controller trung gian được triển khai trong:

```text
CollaborativeFilteringController.java
```

Endpoint:

```http
GET /api/v1/collaborative/recommendations
```

Controller xác định user hiện tại bằng JWT và repository user:

```java
private Long getUserId(Authentication authentication) {
    return userRepository
            .findByEmailIgnoreCase(authentication.getName())
            .map(user -> user.getId())
            .orElseThrow();
}
```

Sau đó tạo request cho FastAPI:

```java
CollaborativeRequestDTO request =
        new CollaborativeRequestDTO(
                userId,
                Math.max(1, Math.min(topK, 50))
        );
```

Spring Boot gọi FastAPI bằng `RestTemplate`:

```java
ResponseEntity<CollaborativeResponseDTO>
        aiResponse =
        restTemplate.postForEntity(
                collaborativeServiceUrl,
                entity,
                CollaborativeResponseDTO.class
        );
```

Sau khi nhận kết quả, Spring Boot truy vấn metadata phim:

```java
movieRepository.findById(
        recommendation.movieId()
)
```

Response trả về frontend gồm:

```text
movie
predictedScore
similaritySupport
```

Lưu ý: FastAPI chỉ tính toán dựa trên rating và trả về ID phim. Metadata như
title, poster, overview và genres được Spring Boot lấy từ MySQL.

---

## XII. GIAO DIỆN FRONTEND

Component hiển thị kết quả:

```text
frontend-web/src/components/
CollaborativeRecommendationRow.jsx
```

Component gọi:

```http
GET /api/v1/collaborative/recommendations?topK=10
```

Request có header JWT:

```javascript
headers: {
    Authorization: `Bearer ${token}`
}
```

Sau khi nhận dữ liệu, component ánh xạ:

```javascript
const recommendedMovies =
    (data.recommendations || [])
        .map(item => ({
            ...item.movie,
            predictedScore: item.predictedScore,
            similaritySupport: item.similaritySupport
        }))
        .filter(movie => movie?.id);
```

Sau đó tái sử dụng component hiển thị hàng phim:

```jsx
<MovieRow
    title="Phim dành cho bạn"
    subtitle="Gợi ý dựa trên sở thích của những người dùng tương tự"
    movies={movies}
    onSelectMovie={(movie) =>
        navigate(`/movie/${movie.id}`)
    }
/>
```

Component được tích hợp trong:

```text
frontend-web/src/pages/HomePage.jsx
```

Hệ thống chỉ hiển thị hàng Collaborative Filtering khi user đã đăng nhập:

```jsx
{isLoggedIn && (
    <CollaborativeRecommendationRow />
)}
```

Nếu user chưa có rating hoặc service không trả về recommendation:

```jsx
if (loading || movies.length === 0) {
    return null;
}
```

Hàng recommendation sẽ được ẩn để tránh hiển thị khu vực trống.

---

## XIII. XỬ LÝ COLD START

### 1. User mới

Nếu user chưa đánh giá phim nào:

```python
target_user_ratings = {}
```

Service trả về:

```python
[]
```

Frontend ẩn component Collaborative Recommendation.

Đây là hành vi đúng đối với Collaborative Filtering thuần túy, vì hệ thống
chưa có dữ liệu hành vi để suy luận sở thích.

### 2. User chỉ đánh giá một phim

Nếu chỉ có một phim được đánh giá, hệ thống có thể chưa tìm thấy đủ các item
tương đồng, vì Adjusted Cosine yêu cầu ít nhất hai user cùng đánh giá một cặp
phim.

### 3. Không có user chung

Nếu hai phim không có user chung:

```python
common_users = set()
```

Similarity bằng 0 và cặp phim đó không được sử dụng.

### 4. Dữ liệu rating ít

Collaborative Filtering phụ thuộc vào dữ liệu cộng đồng. Khi số lượng rating
còn thấp, kết quả có thể rỗng hoặc chưa ổn định.

Trong giai đoạn hiện tại, hệ thống chủ động không trộn Content-based hoặc
Popularity vào pipeline này nhằm giữ đúng mục tiêu nghiên cứu **Collaborative
Filtering thuần túy**.

---

## XIV. CƠ CHẾ CHỊU LỖI

### 1. Lỗi khi load database

Nếu FastAPI không kết nối được MySQL:

```python
except Exception as e:
    print(f"[ERROR] Lỗi khi kéo dữ liệu từ DB: {e}")
```

Service không bị dừng đột ngột trong hàm load dữ liệu.

### 2. Lỗi refresh cache

Nếu request refresh không có secret hoặc secret không đúng:

```python
raise HTTPException(
    status_code=403,
    detail="Forbidden: Sai khóa bảo mật nội bộ"
)
```

### 3. FastAPI không có dữ liệu

Nếu user không có rating:

```python
return []
```

Frontend xử lý bằng cách ẩn component recommendation.

### 4. Phân tách lỗi giữa rating và recommendation

Khi user rating phim:

- Rating vẫn được lưu vào MySQL.
- FastAPI refresh được gọi sau khi transaction commit.
- Nếu FastAPI đang tắt, thao tác rating chính không bị hủy theo.
- Cache FastAPI sẽ được cập nhật ở lần scheduler tiếp theo hoặc lần refresh sau.

---

## XV. ĐỘ PHỨC TẠP TÍNH TOÁN

Gọi:

- $U$: số user.
- $M$: số phim.
- $R$: số bản ghi rating.
- $H_u$: số phim user hiện tại đã đánh giá.
- $C$: số phim ứng viên chưa được user đánh giá.

Với mỗi cặp phim, hệ thống tìm giao của hai tập user:

```python
set(first_ratings).intersection(second_ratings)
```

Đối với một user hiện tại:

- Số ứng viên: tối đa $C$.
- Số phim user đã đánh giá: $H_u$.
- Mỗi ứng viên được so sánh với $H_u$ phim đã rating.

Độ phức tạp xấp xỉ:

$$
O(C \times H_u \times \overline{U}_{overlap})
$$

Trong đó $\overline{U}_{overlap}$ là số user trung bình cùng đánh giá hai phim.

Do dữ liệu rating được cache trong RAM, hệ thống không truy vấn MySQL trong
vòng lặp tính similarity.

---

## XVI. ĐIỂM MẠNH CỦA GIẢI PHÁP

### 1. Tách biệt rõ với Content-based Recommendation

Pipeline chỉ sử dụng:

```text
user_id
movie_id
score
```

Không sử dụng:

```text
genres
director
cast
overview
poster
embedding
FAISS
popularity
```

### 2. Công thức có cơ sở toán học

Adjusted Cosine Similarity loại bỏ sự khác biệt trong thói quen chấm điểm giữa
các user.

### 3. Giảm tải database

MySQL chỉ được đọc khi cache khởi tạo hoặc refresh. Request recommendation
không cần query database liên tục.

### 4. Giảm payload giữa các service

FastAPI không cần nhận toàn bộ rating matrix từ Spring Boot qua HTTP. FastAPI
chỉ nhận:

```json
{
  "user_id": 1,
  "top_k": 10
}
```

### 5. Có cơ chế cập nhật dữ liệu

Cache được cập nhật:

- Khi FastAPI khởi động.
- Định kỳ mỗi 5 phút.
- Khi Spring Boot gọi refresh sau khi rating commit.
- Khi gọi API refresh thủ công với secret hợp lệ.

### 6. Có thể giải thích kết quả

Mỗi recommendation trả về:

```text
predicted_score
similarity_support
```

Trong đó `similarity_support` cho biết có bao nhiêu user duy nhất hỗ trợ
các mối quan hệ tương đồng được dùng để tạo ra đề xuất.

---

## XVII. HẠN CHẾ HIỆN TẠI

### 1. Phụ thuộc vào số lượng rating

Khi dữ liệu rating ít, số cặp phim có ít user chung. Khi đó hệ thống có thể
không tạo được recommendation.

### 2. Cold Start user

User mới chưa đánh giá phim nào sẽ nhận danh sách rỗng.

### 3. Cold Start item

Phim mới chưa có rating không xuất hiện trong các candidate item của
Collaborative Filtering.

### 4. Tính toán lại similarity

Similarity hiện được tính trong mỗi request recommendation. Với dữ liệu lớn,
nên tiền xử lý và cache ma trận item-item similarity.

### 5. Chưa có evaluation offline

Hệ thống hiện chưa triển khai:

- Precision@K.
- Recall@K.
- NDCG@K.
- MAP@K.
- MAE.
- RMSE.

Các chỉ số này là bước tiếp theo để đánh giá chất lượng mô hình.

---

## XVIII. HƯỚNG MỞ RỘNG

### 1. Tiền tính item-item similarity

Thay vì tính lại mỗi request, có thể tạo cache:

```python
item_similarity_cache[item_a][item_b] = similarity
```

Khi có rating mới, chỉ cần cập nhật các cặp liên quan.

### 2. Giới hạn số lượng neighbor

Với mỗi phim đã rating, chỉ giữ lại Top-N item tương đồng nhất:

```text
Top 20 similar items
```

Điều này giảm số phép tính khi tạo recommendation.

### 3. Trọng số theo thời gian

Có thể ưu tiên rating mới hơn:

$$
w_t = e^{-\lambda \Delta t}
$$

Tuy nhiên, đây là mở rộng về temporal recommendation và không thuộc phiên
bản CF thuần cơ bản hiện tại.

### 4. Đánh giá offline

Có thể chia rating thành:

```text
Training set: 80%
Test set: 20%
```

Sau đó ẩn một số rating trong test set và kiểm tra xem hệ thống có đề xuất lại
đúng bộ phim hay không.

### 5. Bổ sung Confidence Score

Có thể kết hợp điểm dự đoán và số user hỗ trợ để biểu diễn độ tin cậy:

```text
confidence = f(predicted_score, similarity_support)
```

Cần phân biệt confidence với predicted score, vì một prediction có điểm cao
nhưng chỉ dựa trên một user chung sẽ kém tin cậy hơn prediction được hỗ trợ
bởi nhiều user.

---

## XIX. BỐ CỤC BẢN TRÌNH CHIẾU / BẢO VỆ

### Slide 1: Bài toán Collaborative Filtering

- Người dùng đánh giá các bộ phim khác nhau.
- Hệ thống xây dựng quan hệ giữa các bộ phim dựa trên hành vi cộng đồng.
- Không sử dụng metadata hoặc embedding.
- Mục tiêu là đề xuất các phim chưa được user đánh giá.

### Slide 2: Ma trận rating và similarity

Trình bày ma trận:

```text
             Movie A  Movie B  Movie C
User 1           9        8        -
User 2           8        9        8
User 3           9        7        9
```

Sau đó trình bày:

$$
sim(i,j)
=
\frac{
\sum_{u}
(r_{u,i} - \overline{r_u})
(r_{u,j} - \overline{r_u})
}{
\sqrt{\sum_{u}(r_{u,i} - \overline{r_u})^2}
\sqrt{\sum_{u}(r_{u,j} - \overline{r_u})^2}
}
$$

### Slide 3: Kiến trúc hệ thống

```text
React
  ↓
Spring Boot Gateway
  ↓
FastAPI Collaborative Service
  ↓
MySQL movie_ratings
  ↓
In-memory Rating Cache
  ↓
Adjusted Cosine Similarity
  ↓
Top-K Recommendations
```

### Slide 4: Cơ chế cache

- Load khi startup.
- Refresh định kỳ mỗi 5 phút.
- Refresh sau khi transaction rating commit.
- Atomic swap để hạn chế đọc dữ liệu không nhất quán.
- API refresh có internal secret.

### Slide 5: Giao diện và Cold Start

- User đăng nhập mới thấy hàng CF.
- User chưa có rating thì hàng CF được ẩn.
- User đã đánh giá phim sẽ nhận danh sách phim chưa đánh giá.
- Mỗi recommendation có predicted score và similarity support.

---

## XX. CÂU HỎI THƯỜNG GẶP CỦA HỘI ĐỒNG

### Câu hỏi 1: Tại sao chọn Item-based thay vì User-based?

> Dạ thưa Thầy/Cô, hệ thống chọn Item-based Collaborative Filtering vì số lượng
> bộ phim thường ổn định hơn số lượng người dùng. Quan hệ giữa các bộ phim
> cũng có thể tái sử dụng cho nhiều user khác nhau. Ngoài ra, item-based dễ
> giải thích hơn: nếu người dùng đánh giá cao phim A, hệ thống đề xuất phim B
> vì nhiều người dùng khác cũng đánh giá A và B theo xu hướng tương đồng.

### Câu hỏi 2: Tại sao dùng Adjusted Cosine?

> Dạ, các user có thói quen chấm điểm khác nhau. Có người thường chấm từ 8 đến
> 10, trong khi người khác hiếm khi chấm trên 7. Adjusted Cosine trừ điểm
> trung bình của từng user trước khi tính similarity, nhờ đó tập trung vào xu
> hướng đánh giá thay vì độ lớn tuyệt đối của điểm số.

### Câu hỏi 3: Tại sao cần ít nhất hai user chung?

> Dạ, nếu chỉ có một user cùng đánh giá hai phim thì similarity không có đủ
> cơ sở để đại diện cho xu hướng cộng đồng. Hệ thống yêu cầu tối thiểu hai
> user chung để giảm các recommendation ngẫu nhiên do dữ liệu quá ít.

### Câu hỏi 4: User mới được xử lý như thế nào?

> Dạ, vì đây là Collaborative Filtering thuần túy, user mới chưa có rating sẽ
> chưa có dữ liệu để suy luận sở thích. Hệ thống trả về danh sách rỗng và ẩn
> khu vực CF trên giao diện. Trong hệ thống hoàn chỉnh, có thể kết hợp thêm
> Content-based hoặc Popularity-based Recommendation để xử lý cold start,
> nhưng phiên bản thực nghiệm hiện tại cố ý tách biệt hai phương pháp.

### Câu hỏi 5: Phim mới được xử lý như thế nào?

> Dạ, phim mới chưa có rating sẽ chưa xuất hiện trong candidate set của
> Collaborative Filtering. Đây là giới hạn tự nhiên của phương pháp này. Khi
> có đủ user đánh giá, phim sẽ tự động được đưa vào cache ở lần refresh tiếp
> theo.

### Câu hỏi 6: Vì sao không truyền toàn bộ ratings từ Spring Boot sang FastAPI?

> Dạ, hệ thống cho phép FastAPI đọc trực tiếp bảng `movie_ratings` qua SQLAlchemy.
> Cách này tránh việc Spring Boot phải serialize và gửi hàng nghìn bản ghi rating
> qua HTTP ở mỗi request. Spring Boot chỉ gửi `user_id` và `top_k`, còn dữ liệu
> rating được FastAPI quản lý bằng cache riêng.

### Câu hỏi 7: Nếu FastAPI bị tắt thì rating có bị lỗi không?

> Dạ, không. Spring Boot lưu rating trong transaction của MySQL trước. Sau khi
> transaction commit, hệ thống mới gọi refresh FastAPI trong background. Nếu
> FastAPI không hoạt động, cảnh báo được ghi log nhưng thao tác rating cốt lõi
> vẫn hoàn tất. Cache sẽ được cập nhật khi FastAPI hoạt động trở lại hoặc ở
> lần scheduler tiếp theo.

---

## XXI. KẾT LUẬN

Hệ thống MovieLoom đã triển khai một pipeline Item-based Collaborative
Filtering độc lập dựa trên dữ liệu rating thực tế của người dùng.

Các thành phần chính gồm:

- Rating matrix dạng sparse.
- Chỉ mục truy xuất theo user và theo item.
- User mean normalization.
- Adjusted Cosine Similarity.
- Weighted Predicted Score.
- Candidate filtering loại bỏ phim đã đánh giá.
- In-memory cache.
- Atomic cache refresh.
- Scheduler cập nhật định kỳ.
- Refresh API có internal secret.
- Spring Boot Gateway.
- React Collaborative Recommendation Row.
- Xử lý cold start cơ bản.

Pipeline hiện tại không sử dụng:

```text
FAISS
Embedding
Gemini
Genre
Director
Cast
Popularity
Bayesian Rating
```

Do đó, hệ thống có thể được trình bày như một module
**Item-based Collaborative Filtering thuần túy**, tách biệt với Content-based
và Hybrid Recommendation.

Các bước phát triển tiếp theo gồm:

1. Tiền tính item-item similarity.
2. Xây dựng bộ dữ liệu train/test.
3. Đánh giá bằng Precision@K, Recall@K và NDCG@K.
4. Đo MAE/RMSE cho predicted score.
5. Bổ sung chiến lược xử lý cold start.
```