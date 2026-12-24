# 🎬 CẨM NANG THUYẾT TRÌNH & PHẢN BIỆN: HỆ THỐNG GỢI Ý PHIM (RECOMMENDATION SYSTEM)

> **Phạm vi tài liệu:** Giải thích trọn vẹn phân hệ **`recommend-service` (Port 8001)** và tiền xử lý **`movie-data-prep`** dựa trên 100% mã nguồn thực tế (`prepare_data.py`, `content_based.py`, `collaborative.py`, `hybrid.py`), không bao gồm phần Chatbot AI.
> **Mục tiêu:** Giúp người thuyết trình hiểu bản chất bằng ngôn ngữ đời thường, giải thích được **từng công thức dùng để làm gì**, **tại sao lại chọn công thức đó thay vì cách khác**, và trả lời gọn gàng mọi câu hỏi xoáy của hội đồng.

---

## 1. BỨC TRANH TỔNG QUAN (DÙNG ĐỂ MỞ ĐẦU SLIDE RECSYS)

### 1.1. Tại sao phải dùng Hệ Gợi Ý Lai (Hybrid) mà không dùng 1 thuật toán đơn lẻ?
Khi thuyết trình, hãy dùng **ẩn dụ đời thường** sau để giáo viên thấy bạn hiểu rất sâu bản chất:

* **Lọc theo Nội dung (Content-Based Filtering - CB)** giống như **một người bán hàng chỉ đọc nhãn mác sản phẩm**:
  * *Cách làm:* Thấy bạn vừa xem phim Hành động của đạo diễn Christopher Nolan $\rightarrow$ tìm phim khác cũng là Hành động hoặc của Christopher Nolan để đưa cho bạn.
  * *Điểm mạnh:* Phim mới ra rạp chưa ai chấm điểm vẫn gợi ý được ngay (chỉ cần có tóm tắt, thể loại, đạo diễn). Người dùng mới chưa có cộng đồng tương đồng vẫn phục vụ được.
  * *Điểm yếu chết người:* **Bong bóng lọc (Over-specialization)** — suốt ngày chỉ quanh quẩn 1 gu cũ, không tạo ra sự bất ngờ; và không biết phim đó thực tế xem có hay không hay chỉ "giống phần mô tả".

* **Lọc Cộng tác (Collaborative Filtering - CF)** giống như **hỏi ý kiến hội bạn có cùng gu xem phim**:
  * *Cách làm:* Không cần biết nội dung phim là gì. Chỉ cần thấy những người từng thích *Inception* giống bạn cũng chấm điểm rất cao cho *Parasite* $\rightarrow$ gợi ý *Parasite* cho bạn.
  * *Điểm mạnh:* Khám phá được những bộ phim **vượt ra ngoài thể loại quen thuộc** nhưng hợp thị hiếu ngầm định.
  * *Điểm yếu chết người:*
    1. **Khởi động lạnh (Cold-Start):** Người dùng mới đăng ký (0 đánh giá) hoặc phim mới thêm vào (0 lượt chấm) $\rightarrow$ thuật toán "tê liệt", trả về danh sách rỗng.
    2. **Mù nội dung (Genre Blindness):** Với tập dữ liệu thưa, một bộ phim Hoạt hình thiếu nhi được đám đông chấm 9.5/10 rất dễ bị gợi ý nhầm cho một fan cứng dòng phim Kinh dị/Hành động nặng đô.

* **Giải pháp của MovieLoom — Dynamic Adaptive Hybrid + Booking Boost:**
  Kết hợp cả hai nhánh bằng **trọng số thích ứng động ($\alpha_u$)** tự thay đổi theo số lượng đánh giá của từng người dùng, đồng thời tích hợp **tín hiệu đặt vé thực tế qua VNPay** làm bằng chứng sở thích mạnh nhất.

### 1.2. Luồng chạy tổng thể 5 giai đoạn

```
[1. Kho phim TMDB (~4.840 phim)]
       │  (movie-data-prep/prepare_data.py)
       ▼
  Vector hóa 384 chiều (MiniLM-L12-v2) + Tính Bayesian Rating + Chuẩn hóa Popularity
       │
       ├───────────────────────────────────────────┐
       ▼                                           ▼
[2. Nhánh Content-Based (content_based.py)]  [3. Nhánh Item-Based CF (collaborative.py)]
  • Hồ sơ sở thích p_u (Ratings >= 6 + Vé)     • Snapshot RAM bất biến (5 phút/lần)
  • Cosine Similarity + Bayesian + Log Pop     • Độ đo Adjusted Cosine Similarity
  • Sinh điểm S_CB ∈ [0, 1]                    • Dự đoán điểm [1, 10] → Chuẩn hóa S_CF ∈ [0, 1]
       │                                           │
       └───────────────────┬───────────────────────┘
                           ▼
            [4. Dung hợp Trọng số Động (hybrid.py)]
              • Tính α_u theo số lượt rating (0 → 1.0 | 1..4 → 0.7 | 5..14 → 0.5 | >=15 → 0.35)
              • S_Hybrid = α_u * S_CB + (1 - α_u) * S_CF_norm
                           │
                           ▼
            [5. Booking Affinity Boosting (+20%) & Giải thích]
              • Trùng Đạo diễn hoặc Thể loại với phim đã mua vé VNPay → Nhân 1.20
              • Sắp xếp giảm dần, lấy Top-K và tự sinh câu giải thích (Explainable AI)
```

---

## 2. GIẢI THÍCH CHI TIẾT TỪNG CÔNG THỨC: ĐỂ LÀM GÌ & TẠI SAO DÙNG?

Đây là phần trọng tâm nhất khi giáo viên chỉ vào slide công thức và hỏi: *"Công thức này ý nghĩa là gì? Tại sao em không tính trung bình cộng bình thường?"*

---

### Công thức 1: Chuỗi đặc trưng `Soup` & Chuẩn hóa Vector $L_2$
*(Mã nguồn: `movie-data-prep/prepare_data.py`)*

Trước khi tính toán, mỗi bộ phim được ghép thông tin thành một đoạn văn bản tổng hợp gọi là **`soup`**:
> `Title + Original Title + Language (đã làm giàu, vd: 'ko' → 'Korean K-Drama Korea') + Quốc gia + Hãng phim + Thể loại + Từ khóa + Đạo diễn + Top 3 Diễn viên + Tóm tắt (Overview)`

Đoạn `soup` này đưa qua mô hình **`paraphrase-multilingual-MiniLM-L12-v2`** để biến thành 1 vector 384 con số thực $\vec{v}_i \in \mathbb{R}^{384}$, sau đó **chuẩn hóa $L_2$**:

$$\hat{v}_i = \frac{\vec{v}_i}{\|\vec{v}_i\|_2} \quad \text{sao cho độ dài } \|\hat{v}_i\|_2 = 1$$

* **Dùng để làm gì?** Đưa mọi bộ phim về cùng một mặt cầu đơn vị có độ dài bằng `1`, chỉ giữ lại **hướng ngữ nghĩa** của bộ phim.
* **Tại sao dùng công thức này?**
  * Nếu không chia cho độ dài $\|\vec{v}_i\|_2$, phim nào có bài tóm tắt dài hơn hoặc nhiều từ khóa hơn có thể sinh ra vector có độ lớn khác biệt làm sai lệch phép nhân.
  * Đặc biệt, khi mọi vector đã có độ dài bằng `1`, phép tính **Cosine Similarity** đắt đỏ ($\frac{\vec{a}\cdot\vec{b}}{\|\vec{a}\|\|\vec{b}\|}$) rút gọn thành phép **nhân tích vô hướng (Inner Product / Dot Product $\vec{a}\cdot\vec{b}$)** siêu nhanh trên thư viện **FAISS (`IndexFlatIP`)** và `NumPy`.
* **Tại sao chọn model `paraphrase-multilingual-MiniLM-L12-v2`?** Vì nó nhẹ (~420MB RAM), tốc độ suy luận cực nhanh trên CPU thường (không bắt buộc có GPU rời), hiểu được đa ngôn ngữ (50+ ngôn ngữ) và nắm bắt ngữ nghĩa câu tốt hơn hẳn TF-IDF truyền thống (TF-IDF chỉ đếm từ khóa trùng nhau, không hiểu *"chiến tranh giữa các vì sao"* gần nghĩa với *"du hành vũ trụ"*).

---

### Công thức 2: Điểm Đánh Giá Uy Tín — Bayesian Weighted Rating (Công thức IMDB)
*(Mã nguồn: `movie-data-prep/prepare_data.py` — dòng 74–85)*

$$WR_i = \frac{v_i}{v_i + m} \cdot R_i + \frac{m}{v_i + m} \cdot C$$
*(Sau đó chia cho $10.0$ để đưa về thang $[0.0, 1.0]$)*

**Giải thích từng ký hiệu:**
* $R_i$: Điểm trung bình gốc (`vote_average`) của phim $i$ (thang 0–10).
* $v_i$: Tổng số người đã bấm chấm điểm (`vote_count`) cho phim $i$.
* $C$: Điểm trung bình của **toàn bộ kho phim** (~6.09 điểm).
* $m$: Ngưỡng số lượt vote tối thiểu đáng tin cậy — trong code lấy **phân vị thứ 70 (`quantile(0.70)`)** của toàn kho phim.

* **Dùng để làm gì?** Đánh giá "chất lượng thật sự" của một bộ phim dựa trên cả **điểm số** lẫn **số lượng người chấm**.
* **Tại sao BẮT BUỘC phải dùng công thức này thay vì dùng điểm trung bình `vote_average` gốc?**
  * *Ví dụ thực tế để nói với thầy cô:* Giả sử Phim A là phim vô danh, chỉ có đúng **1 người nhà đạo diễn vào chấm 10/10** $\rightarrow$ trung bình là **10.0**. Phim B là *The Dark Knight* có **12.000 người chấm trung bình 8.5/10**. Nếu sắp xếp theo điểm trung bình gốc, phim vô danh A sẽ đè bẹp *The Dark Knight*!
  * Công thức Bayesian hoạt động như một **"lực hút về mức trung bình"**:
    * Nếu phim có rất ít lượt vote ($v_i \ll m$): Phân số $\frac{v_i}{v_i+m} \approx 0$ và $\frac{m}{v_i+m} \approx 1 \implies WR_i$ bị kéo về sát điểm trung bình chung $C$ (~6.1 điểm), không thể leo Top ảo.
    * Nếu phim có hàng chục ngàn lượt vote ($v_i \gg m$): Phân số $\frac{v_i}{v_i+m} \approx 1 \implies WR_i$ giữ nguyên điểm thực lực $R_i$ (8.5 điểm).

---

### Công thức 3: Chuẩn hóa Độ Phổ Biến bằng Logarit (Log-Normalized Popularity)
*(Mã nguồn: `recommend-service/content_based.py` — hàm `compute_auxiliary_scores`)*

$$\text{Pop\_norm}_i = \frac{\ln(1 + \text{Popularity}_i)}{\ln(1 + \text{MaxPop})}$$

* **Dùng để làm gì?** Ép chỉ số độ hot (`popularity`) từ khoảng chênh lệch khổng lồ $[0, 875+]$ về gọn trong đoạn chuẩn $[0.0, 1.0]$.
* **Tại sao phải lấy hàm $\ln(1 + x)$ (`np.log1p`) mà không chia tỷ lệ tuyến tính $\frac{\text{Pop}}{\text{MaxPop}}$?**
  * Dữ liệu độ phổ biến của phim tuân theo **phân phối đuôi dài (Power-law / Long-tail distribution)**: Một vài phim bom tấn siêu hot (như *Minions* hay *Interstellar*) có điểm Popularity vọt lên **700–875**, trong khi 95% các bộ phim hay khác chỉ dao động từ **10 đến 60**.
  * Nếu chia thẳng tuyến tính $\frac{30}{875} = 0.034$, gần như toàn bộ kho phim bị bẹp dí về gần `0`, chỉ còn vài phim bom tấn thống trị.
  * Hàm Logarit $\ln(1 + x)$ giúp **"nén đỉnh, nâng đáy"**: thu hẹp khoảng cách quá khích của các siêu bom tấn nhưng vẫn giữ nguyên thứ tự phim nào hot hơn thì điểm cao hơn, và cộng `1` ở trong ngoặc để tránh lỗi toán học $\ln(0) = -\infty$ khi phim có popularity bằng 0.

---

### Công thức 4: Vector Hồ Sơ Sở Thích Người Dùng (User Preference Profile $\vec{p}_u$)
*(Mã nguồn: `recommend-service/content_based.py` — hàm `build_user_profile`)*

$$\vec{p}_{\text{raw}}(u) = \sum_{m \in M_{\text{liked}}} \left(\frac{s_m - 5.0}{5.0}\right) \cdot \vec{v}_m + \sum_{b \in B_{\text{confirmed}}} 1.25 \cdot \vec{v}_b, \qquad \vec{p}_u = \frac{\vec{p}_{\text{raw}}(u)}{\|\vec{p}_{\text{raw}}(u)\|_2}$$

**Giải thích từng thành phần:**
* $M_{\text{liked}}$: Các phim người dùng chấm từ **6.0 sao trở lên** ($s_m \ge 6.0$).
* Trọng số đánh giá $w_m = \frac{s_m - 5.0}{5.0}$:
  * Chấm 6 sao $\rightarrow$ trọng số $+0.2$ (thích nhẹ).
  * Chấm 8 sao $\rightarrow$ trọng số $+0.6$ (khá thích).
  * Chấm 10 sao $\rightarrow$ trọng số $+1.0$ (cực kỳ yêu thích).
  * *(Phim chấm $< 6$ sao bị loại khỏi hồ sơ yêu thích, không cộng vào vector gu)*.
* $B_{\text{confirmed}}$: Các phim người dùng **đã thanh toán vé xem rạp thành công qua VNPay**, được gán trọng số cứng cao nhất là **$1.25$**.

* **Dùng để làm gì?** Đúc kết toàn bộ lịch sử xem, chấm điểm và mua vé của một người thành **một tọa độ duy nhất 384 chiều ($\vec{p}_u$)** đại diện cho "chân dung gu điện ảnh" của người đó trong không gian vector.
* **Tại sao vé đặt rạp lại có trọng số $1.25$ (cao hơn cả chấm 10 sao = $1.0$)?**
  * Trong Thương mại điện tử và Hệ gợi ý, chấm điểm là hành vi miễn phí (tốn 1 cú click), còn **mở ví trả tiền thật để đi xem rạp** là hành vi cam kết cao nhất (*Highest Preference Implicit Feedback*). Gán `1.25` giúp vector sở thích nghiêng mạnh hơn về những dòng phim mà người dùng sẵn sàng chi tiền.

---

### Công thức 5: Điểm Lọc Theo Nội Dung ($S_{\text{CB}}$) & Chế độ Fallback Cold-Start
*(Mã nguồn: `recommend-service/content_based.py` — hàm `compute_content_based_scores`)*

* **Trường hợp 1 — Người dùng đã có hồ sơ sở thích ($\vec{p}_u \neq \text{None}$):**
  $$S_{\text{CB}}(u, i) = 0.70 \cdot \max(0, \cos(\vec{p}_u, \vec{v}_i)) + 0.20 \cdot \text{BayesianRating}_i + 0.10 \cdot \text{Pop\_norm}_i$$

* **Trường hợp 2 — Người dùng mới tinh chưa chấm điểm, chưa mua vé ($\vec{p}_u = \text{None}$):**
  $$S_{\text{CB\_cold}}(i) = 0.70 \cdot \text{BayesianRating}_i + 0.30 \cdot \text{Pop\_norm}_i$$

* **Dùng để làm gì?** Chấm điểm mức độ phù hợp về mặt nội dung và chất lượng cho từng bộ phim ứng viên $i$ trên thang $[0.0, 1.0]$.
* **Tại sao không lấy 100% Cosine Similarity mà phải pha thêm `0.20 Bayesian + 0.10 Popularity`?**
  * Nếu lấy 100% Cosine Similarity, hệ thống dễ gợi ý một bộ **phim hạng B dở tệ (điểm 3.5/10)** chỉ vì phần mô tả nội dung và thể loại của nó rất khớp với phim bom tấn người dùng từng xem!
  * Tỷ lệ **70% Hợp gu + 20% Chất lượng uy tín + 10% Độ thịnh hành** đảm bảo phim được đề xuất **vừa đúng thể loại người dùng thích, vừa là phim hay được giới chuyên môn/khán giả công nhận**.
  * Khi gặp User mới tinh (Cold-Start), công thức tự động chuyển sang **70% Uy tín + 30% Độ hot**, đảm bảo trang chủ luôn hiển thị những kiệt tác điện ảnh hấp dẫn nhất thay vì trả về trang trắng.

---

### Công thức 6: Độ Tương Đồng Cosine Hiệu Chỉnh — Adjusted Cosine Similarity (Nhánh CF)
*(Mã nguồn: `recommend-service/collaborative.py` — hàm `item_similarity_adjusted_cosine`)*

$$\text{sim}(i_1, i_2) = \frac{\sum_{u \in U_{i_1 \cap i_2}} (R_{u, i_1} - \bar{R}_u)(R_{u, i_2} - \bar{R}_u)}{\sqrt{\sum_{u \in U_{i_1 \cap i_2}} (R_{u, i_1} - \bar{R}_u)^2} \cdot \sqrt{\sum_{u \in U_{i_1 \cap i_2}} (R_{u, i_2} - \bar{R}_u)^2}}$$
*(Điều kiện an toàn trong code: Phải có ít nhất $|U_{i_1 \cap i_2}| \ge 2$ người dùng chung cùng chấm cả 2 phim mới tính, nếu $< 2$ thì trả về `0.0` để tránh nhiễu ngẫu nhiên).*

* **Dùng để làm gì?** Đo xem trong mắt cộng đồng người xem, hai bộ phim $i_1$ và $i_2$ có được yêu/ghét giống nhau hay không (kết quả thuộc $[-1, 1]$).
* **Tại sao chọn Item-Based CF mà không chọn User-Based CF?**
  * Số lượng phim (~4.840 phim) ổn định và ít biến động hơn số lượng người dùng. Quan hệ tương đồng giữa hai bộ phim (ví dụ *Iron Man 1* và *The Avengers*) bền vững theo thời gian, ít thay đổi hơn sở thích thất thường của từng cá nhân.
* **Câu hỏi kinh điển của Giáo viên: *"Tại sao dùng Adjusted Cosine (trừ đi $\bar{R}_u$) mà không dùng Cosine thường hay Pearson Correlation?"***
  * **Khắc phục độ lệch thang chấm cá nhân (User Rating Bias):** Mỗi người có một "thước đo" khắt khe khác nhau:
    * *User A (dễ tính):* Phim hay chấm `10`, phim dở tệ vẫn chấm `7` (Trung bình $\bar{R}_A = 8.5$).
    * *User B (khó tính):* Phim cực phẩm cuộc đời chỉ chấm `7`, phim dở chấm `2` (Trung bình $\bar{R}_B = 4.5$).
  * Nếu dùng **Cosine thường**: Hai số `7` của User A và User B được coi là giống nhau, dù thực tế với A điểm `7` là **chê** ($7 - 8.5 = -1.5$), còn với B điểm `7` là **khen hết lời** ($7 - 4.5 = +2.5$)!
  * Bằng cách trừ đi điểm trung bình của chính người dùng đó ($\bar{R}_u$) trước khi nhân, **Adjusted Cosine** đo chính xác xem bộ phim đó làm người xem hài lòng **vượt mức bình thường hay dưới mức bình thường của chính họ** (chuẩn nghiên cứu kinh điển của *Sarwar et al., WWW 2001*).

---

### Công thức 7: Dự Đoán Điểm CF & Chuẩn Hóa Thang Đo Min-Max
*(Mã nguồn: `recommend-service/collaborative.py` & `hybrid.py`)*

1. **Dự đoán số sao người dùng $u$ sẽ chấm cho phim ứng viên $c$:**
   $$\hat{R}_{u, c} = \frac{\sum_{i \in I_u, \, \text{sim}(c, i) > 0} \text{sim}(c, i) \cdot R_{u, i}}{\sum_{i \in I_u, \, \text{sim}(c, i) > 0} \text{sim}(c, i)} \quad \in [1.0, 10.0]$$
   *(Chỉ lấy các phim $i$ mà user đã chấm có độ tương đồng dương $\text{sim}(c, i) > 0$. Nếu phim ứng viên không nằm trong Top dự đoán CF thì lấy fallback bằng điểm trung bình $\bar{R}_u$ của chính user đó).*

2. **Chuẩn hóa Min-Max về đoạn $[0.0, 1.0]$:**
   $$S_{\text{CF\_norm}}(u, c) = \frac{\hat{R}_{u, c} - 1.0}{10.0 - 1.0} = \frac{\hat{R}_{u, c} - 1.0}{9.0}$$

* **Dùng để làm gì?** Đưa điểm dự đoán của nhánh Cộng đồng (thang 1–10 sao) về đúng thang đo $[0.0, 1.0]$ của nhánh Nội dung ($S_{\text{CB}}$).
* **Tại sao phải có bước chia cho `9.0` này?**
  * Để chống **lệch thang đo (Scale Discrepancy)**. Nếu không chuẩn hóa, điểm CF (ví dụ `8.5`) lớn gấp hơn 10 lần điểm CB (ví dụ `0.75`). Khi cộng lại, nhánh CF sẽ "nuốt chửng" hoàn toàn nhánh CB, làm trọng số $\alpha_u$ mất hết tác dụng toán học!

---

### Công thức 8: Trọng Số Thích Ứng Động ($\alpha_u$) & Tổ Hợp Tuyến Tính
*(Mã nguồn: `recommend-service/hybrid.py` — hàm `compute_dynamic_alpha` & `rank_hybrid_recommendations`)*

$$S_{\text{Hybrid}}(u, i) = \alpha_u \cdot S_{\text{CB}}(u, i) + (1 - \alpha_u) \cdot S_{\text{CF\_norm}}(u, i)$$

Trong đó trọng số $\alpha_u$ tự động biến thiên theo số lượng phim mà người dùng đã đánh giá ($|R_u|$):

| Số đánh giá của User ($\|R_u\|$) | Trọng số Nội dung ($\alpha_u$) | Trọng số Cộng đồng ($1 - \alpha_u$) | Ý nghĩa chiến lược |
| :--- | :---: | :---: | :--- |
| **$\|R_u\| = 0$** *(User mới)* | **1.00 (100%)** | **0.00 (0%)** | **Chống Cold-Start tuyệt đối:** Nhánh CF chưa có dữ liệu nên tắt hoàn toàn CF, dùng 100% CB để không bao giờ lỗi hay gợi ý bừa. |
| **$1 \le \|R_u\| \le 4$** *(Ít tương tác)* | **0.70 (70%)** | **0.30 (30%)** | Ma trận CF còn thưa, lấy gu nội dung làm trụ cột chính (70%), bắt đầu thăm dò gợi ý cộng đồng (30%). |
| **$5 \le \|R_u\| \le 14$** *(Trung bình)* | **0.50 (50%)** | **0.50 (50%)** | Dữ liệu cả hai bên đều đã đủ tốt $\rightarrow$ Cân bằng 50/50 giữa gu quen thuộc và khám phá cộng đồng. |
| **$\|R_u\| \ge 15$** *(User thâm niên)* | **0.35 (35%)** | **0.65 (65%)** | Cộng đồng đã hiểu rất rõ user $\rightarrow$ Đẩy CF lên 65% để **phá vỡ bong bóng lọc**, giới thiệu phim mới lạ; giữ lại 35% CB làm **"mỏ neo ngữ nghĩa"** để chặn các phim lệch hẳn gu. |

* **Tại sao dùng trọng số ĐỘNG ($\alpha_u$) thay vì cố định $\alpha = 0.5$ cho mọi người?**
  * Nếu cố định $\alpha = 0.5$ cho người dùng mới ($|R_u| = 0$): một nửa số điểm bị kéo tụt bởi giá trị mặc định vô nghĩa của CF.
  * Nếu cố định $\alpha = 0.8$ cho người dùng lâu năm ($|R_u| = 50$): lãng phí trí tuệ đám đông, người dùng xem mãi một kiểu phim sẽ chán.
  * Cơ chế bậc thang (Piecewise Dynamic Switching/Weighting) vừa **đơn giản, tính toán $O(1)$, không cần huấn luyện lại mạng nơ-ron phức tạp**, vừa cực kỳ dễ giải thích minh bạch cho người dùng cuối.

---

### Công thức 9: Khuếch Đại Hành Vi Đặt Vé (Booking Affinity Boosting +20%)
*(Mã nguồn: `recommend-service/hybrid.py` — dòng 357–367)*

$$S_{\text{Final}}(u, i) = \begin{cases} S_{\text{Hybrid}}(u, i) \times 1.20 & \text{nếu } (\text{Director}_i \in D_u) \text{ hoặc } (\text{Genres}_i \cap G_u \neq \emptyset) \\ S_{\text{Hybrid}}(u, i) & \text{ngược lại} \end{cases}$$

$$\text{Match\_Percentage} = \text{round}\big(\min(S_{\text{Final}}, 1.0) \times 100\big)\%$$

* **Dùng để làm gì?** Ưu tiên đẩy lên vị trí cao hơn (cộng thưởng **20%** điểm số) cho những bộ phim có cùng **đạo diễn** hoặc **thể loại** với các bộ phim mà người dùng đã từng thực sự bỏ tiền mua vé qua cổng VNPay (`status = 'CONFIRMED'`).
* **Tại sao lại nhân `1.20` (+20%) mà không nhân `2.0` (+100%)?**
  * Đây là mức thưởng **vừa đủ tinh tế (Moderate Multiplicative Boost)**:
    * Nếu nhân `2.0` (+100%), một bộ phim chất lượng kém ($S_{\text{Hybrid}} = 0.45$) chỉ cần dính 1 thể loại phổ biến như *Action* sẽ vọt lên `0.90` và đè bẹp mọi phim xuất sắc khác.
    * Nhân `1.20` (+20%) đóng vai trò là **"cú hích quyết định" (Tie-breaker / Soft Re-ranker)** giữa các ứng viên vốn đã tốt: giúp phim vừa hợp điểm Hybrid vừa khớp lịch sử mua vé vượt lên dẫn đầu Top-3 / Top-5. Thực nghiệm benchmark trên 100 user chứng minh mức `1.20` này giúp tăng **+5.7% NDCG@12** một cách an toàn và có ý nghĩa thống kê.

---

## 3. VÍ DỤ TÍNH NHẨM CỰC DỄ HIỂU ĐỂ NÓI TRÊN BỤC THUYẾT TRÌNH

> **Lời khuyên:** Khi thuyết trình, sau khi chiếu công thức, bạn chỉ cần đọc đúng 1 ví dụ 30 giây này là cả hội đồng gật đầu ngay:

Giả sử bạn **Tuấn** là người dùng lâu năm đã chấm **26 bộ phim** (chủ yếu thích phim Hành động / Viễn tưởng) và từng **mua vé VNPay xem phim Marvel**. Vì chấm $26 \ge 15$ phim nên hệ thống tự chọn **$\alpha_u = 0.35$** (35% Nội dung + 65% Cộng đồng).

Hệ thống cân nhắc 2 bộ phim chưa xem:
1. **Phim *Zootopia* (Hoạt hình):**
   * Cộng đồng chấm cực kỳ cao (`9.2/10` $\rightarrow S_{\text{CF\_norm}} = 0.911$). Nếu chỉ dùng CF thuần túy, phim Hoạt hình này chắc chắn leo Top 1 gợi ý cho Tuấn (dù Tuấn không xem hoạt hình!).
   * Nhờ nhánh Content-Based làm "mỏ neo", độ khớp nội dung chỉ đạt $S_{\text{CB}} = 0.200$.
   * Điểm lai: $0.35 \times 0.200 + 0.65 \times 0.911 = \mathbf{0.662}$ (Không được thưởng đặt vé $\rightarrow$ **66% Phù hợp**).

2. **Phim *Guardians of the Galaxy* (Hành động / Viễn tưởng):**
   * Nội dung cực khớp gu Tuấn: $S_{\text{CB}} = 0.802$. Cộng đồng dự đoán mức khá: `6.5/10` $\rightarrow S_{\text{CF\_norm}} = 0.611$.
   * Điểm lai: $0.35 \times 0.802 + 0.65 \times 0.611 = 0.678$.
   * Vì trùng thể loại Hành động/Sci-Fi với vé VNPay Tuấn đã mua $\rightarrow$ nhân thưởng `1.20`: $0.678 \times 1.20 = \mathbf{0.814}$ (**81% Phù hợp $\rightarrow$ Xếp Hạng 1!**).

$\implies$ **Kết luận đắt giá:** Thuật toán vừa kéo được phim lệch gu (*Zootopia*) xuống, vừa đẩy đúng phim hợp gu thực trả tiền (*Guardians*) lên Top 1!

---

## 4. CÁC ĐIỂM SÁNG KỸ THUẬT (SOFTWARE ENGINEERING) ĐỂ GHI ĐIỂM CỘNG

Ngoài toán học, nếu giáo viên hỏi về **hiệu năng và kiến trúc code trong `recommend-service`**, hãy nêu 4 kỹ thuật sau đã được lập trình sẵn trong dự án:

1. **Tách biệt hoàn toàn Microservices (Zero Cross-DB Coupling):**
   * `recommend-service` **không kết nối trực tiếp vào MySQL** của các service khác. Nó lấy snapshot đánh giá từ `interaction-service` (`/internal/ratings/snapshot`), tra email từ `backend-service` và lấy danh sách phim đã mua vé từ `ticket-service` (`/internal/bookings/confirmed-movies`) qua Internal REST API bảo mật bằng `X-Internal-Secret`.
2. **Bất biến sâu (Deep Immutability) & Thay thế Nguyên tử (Atomic Snapshot Swap) không cần khóa Mutex khi đọc:**
   * Trong `collaborative.py`, toàn bộ ma trận đánh giá trên RAM được đóng băng bằng `MappingProxyType` và `@dataclass(frozen=True)` (`CacheSnapshot`).
   * Định kỳ mỗi **5 phút**, `BackgroundScheduler` tải dữ liệu mới ở hậu trường, xây xong cấu trúc mới hoàn chỉnh rồi mới trỏ biến toàn cục sang bản chụp mới trong 1 phép gán nguyên tử. Nhờ đó hàng trăm request gợi ý đồng thời đọc dữ liệu cực nhanh mà không bao giờ bị lỗi *Race Condition* hay dữ liệu đang cập nhật dở dang.
3. **Loại trừ phim đã tương tác (Seen-Item Filtering):**
   * Tập `interacted_ids = set(user_ratings.keys()) ∪ set(booked_movie_ids)` luôn bị lọc bỏ trước khi xếp hạng — đảm bảo **không bao giờ gợi ý lại bộ phim mà người dùng đã chấm điểm hoặc đã mua vé rồi**.
4. **Explainable AI không tốn chi phí LLM:**
   * Từng kết quả trả về đều kèm trường `explanation` giải thích rõ tỷ lệ `%` đóng góp của sở thích cá nhân, cộng đồng và ưu tiên đặt vé mà không cần gọi API Gemini, giúp tốc độ phản hồi trang chủ đạt mức **vài chục mili-giây** và tốn **0 đồng chi phí token**.

---

## 5. BỘ CÂU HỎI PHẢN BIỆN "HỎI XOÁY ĐÁP XOÁY" CỦA GIÁO VIÊN

### ❓ Câu 1: "Các con số trọng số như `0.70 / 0.20 / 0.10` ở $S_{\text{CB}}$, hay các mốc `0.70 / 0.50 / 0.35` ở $\alpha_u$ và `+20%` ở Booking Boost từ đâu mà có? Em tự bịa ra à?"
* **Cách trả lời khéo léo, đúng chuẩn khoa học:**
  > *"Dạ đây là các **siêu tham số thiết kế theo kinh nghiệm miền (Domain-informed Heuristic Hyperparameters)** được nhóm kiểm chứng lại qua thực nghiệm Ablation Study / Benchmark trên tập dữ liệu 100 người dùng (3.094 lượt đánh giá).*
  > *- Ở $S_{\text{CB}}$, độ khớp nội dung (`0.70`) bắt buộc phải chiếm tỷ trọng áp đảo để giữ đúng tính cá nhân hóa, còn Bayesian (`0.20`) và Popularity (`0.10`) đóng vai trò điều chuẩn chất lượng (regularization).*
  > *- Với Booking Boost `+20%`, nhóm đã chạy kiểm định độc lập 4 biến thể (`CB thuần`, `CF thuần`, `Hybrid không boost`, và `Hybrid + Boost 1.20`) bằng kiểm định Bootstrap 10.000 mẫu: cấu hình này cho `NDCG@5, @10, @12` cao nhất (tăng +5.7% NDCG@12 so với không có boost) mà không làm biến dạng bảng xếp hạng. Hướng phát triển tiếp theo khi có log click thực tế lớn hơn là dùng thuật toán Learning-to-Rank để tối ưu tự động bộ trọng số này."*

### ❓ Câu 2: "Tại sao khi chấm thực nghiệm Benchmark, Precision@12 chỉ khoảng `9.09%` và NDCG@12 khoảng `0.1273`? Nghe `9%` có vẻ thấp không?"
* **Cách trả lời ghi điểm tuyệt đối (chứng tỏ rất hiểu Offline RecSys Evaluation):**
  > *"Dạ trong bài toán đánh giá hệ gợi ý Offline (Offline Top-K Ranking Evaluation) trên kho gần **5.000 bộ phim**, `Precision@12 = 9.09%` và `Hit Rate@12 = 56.82%` là mức kết quả rất khả quan, không hề thấp như bài toán phân loại nhị phân 90% vì 2 lý do:*
  > *1. **Tính thưa và chưa quan sát hết (Unobserved Positives):** Trong tập Test tương lai (20% lượt đánh giá), trung bình mỗi người chỉ xem và chấm thêm vài bộ phim trên tổng số 4.840 phim. Có những phim hệ thống gợi ý rất hợp gu người dùng, nhưng trong khoảng thời gian ngắn của tập Test họ chưa kịp xem nên bị tính là 'không trúng' (cận dưới bảo thủ).*
  > *2. **So sánh với xác suất ngẫu nhiên và Baseline:** Nếu gợi ý ngẫu nhiên từ 4.840 phim thì xác suất trúng chưa tới `0.15%`. Mô hình Hybrid + Boost đạt `Precision@12 = 9.09%` (cao gấp ~60 lần ngẫu nhiên), vượt xa Content-Based thuần (`4.83%`), và giúp **56.82% người dùng** (hơn 1 nửa số user) nhận được ít nhất 1 bộ phim họ thực sự chấm $\ge 7$ sao ngay trong 12 vị trí đầu trang chủ."*

### ❓ Câu 3: "Nếu một người dùng chấm 10 bộ phim nhưng cả 10 bộ đều chấm 1–2 sao (ghét tất cả), thuật toán chạy thế nào, có bị lỗi chia cho 0 không?"
* **Cách trả lời sát code 100%:**
  > *"Dạ không bao giờ bị lỗi chia cho 0. Trong hàm `build_user_profile` (`content_based.py`), nhóm đặt ngưỡng tích cực `rating_threshold = 6.0`. Nếu user chấm cả 10 phim đều 1–2 sao (và chưa đặt vé nào), `profile_vector` sẽ trả về `None`. Khi đó nhánh Content-Based tự động fallback an toàn sang công thức chất lượng `0.70 * Bayesian + 0.30 * Popularity`. Đồng thời ở nhánh Collaborative Filtering (`collaborative.py`), hàm `item_similarity_adjusted_cosine` vẫn tận dụng được các điểm 1–2 sao này (so với mức trung bình của user) hoặc nếu không tìm được phim tương đồng dương (`similarity_total == 0`) thì bỏ qua an toàn, fallback về điểm trung bình user."*

### ❓ Câu 4: "Tại sao chia tập Train/Test để đánh giá hệ gợi ý lại chia 80/20 theo một mốc thời gian chung (Temporal Split) mà không dùng `train_test_split` ngẫu nhiên của Scikit-Learn?"
* **Cách trả lời:**
  > *"Dạ nếu chia ngẫu nhiên (Random Split), sẽ xảy ra lỗi **Rò rỉ dữ liệu tương lai (Temporal Data Leakage)** — tức là lấy hành vi xem phim của tháng 9 để huấn luyện mô hình rồi quay lại dự đoán xem tháng 6 người đó thích xem gì, điều đó phi thực tế. Chia theo một mốc thời gian toàn cục (80% đánh giá trước mốc $T$ làm Train, 20% sau mốc $T$ làm Test) mô phỏng đúng 100% môi trường thực tế: tại thời điểm $T$, hệ thống chỉ được phép biết những gì đã xảy ra trong quá khứ để gợi ý cho tương lai."*

### ❓ Câu 5: "Khi có hàng ngàn phim, mỗi lần người dùng F5 trang chủ lại tính lại độ tương đồng CF giữa các phim thì có bị chậm không?"
* **Cách trả lời:**
  > *"Dạ hệ thống đã tối ưu ở 3 tầng:*
  > *1. Toàn bộ dữ liệu đánh giá (`ratings_by_user`, `ratings_by_item`, `user_mean_ratings`) nằm sẵn trên **RAM** dưới dạng `CacheSnapshot` bất biến, không tốn bất kỳ truy vấn ổ cứng/DB nào khi tính CF.*
  > *2. Nhánh Content-Based tính tích vô hướng ma trận hóa (`np.dot(movie_vectors, profile_vector)`) bằng thư viện C/BLAS của NumPy trên ma trận `float32` (4.840 × 384), chỉ mất khoảng **1–3 mili-giây**.*
  > *3. Nếu mở rộng lên hàng triệu user/phim trong tương lai, nhóm đã định hướng sẵn việc tiền tính toán ma trận Item-Item Similarity lưu vào **Redis Cache** để thời gian tra cứu đạt $O(1)$."*
