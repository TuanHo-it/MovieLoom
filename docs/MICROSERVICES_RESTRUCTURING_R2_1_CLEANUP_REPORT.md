# MOVIELOOM — BÁO CÁO DỌN DẸP & BẢO TOÀN API CONTRACT R2.1
*(Redundant Collab Alias Removal & Similar Movies API Compatibility Fix)*

**Ngày báo cáo:** 12/11/2026  
**Workspace:** `E:\2627-HK1\DATN`  
**Giai đoạn:** R2.1 (Dọn dẹp Collab Alias & Sửa API Contract — Dừng bắt buộc trước R3)  
**Trạng thái nghiệm thu:** **PASS** (100% kiểm thử đạt, cấu trúc sạch, bảo toàn 100% API contract)

---

## 1. FILE ĐÃ XÓA VÀ IMPORTS ĐÃ SỬA

### 1.1. Xóa bỏ hoàn toàn `recommend-service/collab.py`
- `collab.py` chỉ là một compatibility alias tạm thời sử dụng `sys.modules[__name__] = collaborative` để trỏ về `collaborative.py`. File này không chứa bất kỳ logic thuật toán nào.
- Sau khi rà soát toàn bộ workspace, xác nhận không còn caller nào phụ thuộc vào alias này.
- **Hành động:** Đã xóa vĩnh viễn tệp `recommend-service/collab.py`.

### 1.2. Chuẩn hóa Imports trong `recommend-service/`
- Loại bỏ dòng `import collab` trong `recommend-service/tests/test_recommend_service.py`.
- Toàn bộ service (`main.py`, `hybrid.py`, `tests`) chỉ import trực tiếp từ một module duy nhất: `collaborative.py`.
- Đảm bảo tính duy nhất của singleton cache và `BackgroundScheduler` trong `collaborative.py`, ngăn ngừa triệt để nguy cơ import hai tên module khác nhau trỏ tới cùng một cache.

---

## 2. KẾT QUẢ TÌM KIẾM REFERENCES TRONG TOÀN BỘ WORKSPACE

Thực hiện tìm kiếm từ khóa `collab` trên toàn bộ kho mã nguồn và tài liệu:
```powershell
Get-ChildItem -Path "recommend-service", "ai-service" -Recurse -Filter "*.py" | Select-String -Pattern "\bcollab\b"
Get-ChildItem -Path "." -Filter "*.py" | Select-String -Pattern "\bcollab\b"
git grep -n -w "collab"
```

**Kết quả:**
- Không tìm thấy bất kỳ tham chiếu `collab` nào còn tồn tại trong mã nguồn thực thi hay bộ kiểm thử.
- `recommend-service/collab.py` đã bị xóa hoàn toàn (`Test-Path "recommend-service\collab.py"` trả về `False`).
- `collaborative.py` là nguồn duy nhất triển khai thuật toán Collaborative Filtering trong toàn bộ dự án.

---

## 3. KHẮC PHỤC TƯƠNG THÍCH API SIMILAR MOVIES (API COMPATIBILITY)

### 3.1. Đối chiếu API Contract Trước và Sau R2

Trong đợt review R2, Code Reviewer phát hiện endpoint `GET /api/v1/recommend/similar/{movie_id}` đã đổi tên hai trường top-level:
- **Trước R2:** Trả về `target_title` và `total_candidates`.
- **Trong bản nháp R2:** Trả về `target_movie_title` và `total_results`.

### 3.2. Bảng so sánh JSON Contract:

| Trường JSON | Trước R2 (`ai-service`) | Bản nháp R2 | Khắc phục R2.1 (`recommend-service`) | Tương thích Caller |
|---|---|---|---|---|
| `status` | `"success"` | `"success"` | `"success"` | 100% |
| `target_movie_id` | `101` (int) | `101` (int) | `101` (int) | 100% |
| `target_title` | `"Action Alpha"` (str) | *(bị thiếu)* | **`"Action Alpha"` (str)** | **Khôi phục 100%** |
| `target_movie_title` | *(không có)* | `"Action Alpha"` (str) | **`"Action Alpha"` (str)** | Hỗ trợ alias mới |
| `total_candidates` | `10` (int) | *(bị thiếu)* | **`10` (int)** | **Khôi phục 100%** |
| `total_results` | *(không có)* | `10` (int) | **`10` (int)** | Hỗ trợ alias mới |
| `similar_movies` | Danh sách 17 trường metadata | Danh sách 17 trường metadata | **Danh sách 17 trường metadata** | 100% |

### 3.3. Chi tiết mã nguồn sửa đổi (`recommend-service/main.py`):
```python
    target_title_str = str(target_movie.get("title", ""))
    total_count = len(similar_movies_list)

    return {
        "status": "success",
        "target_movie_id": movie_id,
        "target_title": target_title_str,          # Giữ nguyên contract gốc trước R2
        "target_movie_title": target_title_str,    # Alias mới bổ sung
        "total_candidates": total_count,          # Giữ nguyên contract gốc trước R2
        "total_results": total_count,             # Alias mới bổ sung
        "similar_movies": similar_movies_list,
    }
```
Giải pháp này vừa khôi phục hoàn toàn các trường cũ để bảo vệ tuyệt đối tất cả các client/caller hiện tại, vừa hỗ trợ các consumer sử dụng trường mới mà không gây xung đột.

---

## 4. COLLABORATIVE FILTERING ALGORITHM PARITY

Toàn bộ thuật toán Collaborative Filtering được bảo toàn nguyên vẹn 100% trong `recommend-service/collaborative.py`:
1. **Adjusted Cosine Similarity:**
   $$\text{sim}(i_1, i_2) = \frac{\sum_{u \in U} (R_{u, i_1} - \bar{R}_u)(R_{u, i_2} - \bar{R}_u)}{\sqrt{\sum_{u \in U} (R_{u, i_1} - \bar{R}_u)^2} \sqrt{\sum_{u \in U} (R_{u, i_2} - \bar{R}_u)^2}}$$
2. **Dự đoán Rating:**
   $$\hat{R}_{u, c} = \frac{\sum_{i \in I_u, \text{sim}(c, i) > 0} \text{sim}(c, i) \cdot R_{u, i}}{\sum_{i \in I_u, \text{sim}(c, i) > 0} \text{sim}(c, i)}$$
   Kẹp giá trị trong khoảng $[1.0, 10.0]$ và làm tròn 4 chữ số thập phân.
3. **Bất biến sâu (Deep Immutability):** `CacheSnapshot` bảo vệ đa tầng bằng `MappingProxyType`, ngăn chặn chỉnh sửa rating lồng nhau.
4. **Bảo mật Fail-Closed:** `/api/v1/cf/refresh` từ chối 403 nếu chưa cấu hình secret hoặc token sai.
5. **Scheduler:** Khởi tạo duy nhất một `BackgroundScheduler` trong `collaborative.py`, được quản lý qua `lifespan` của `main.py`.

---

## 5. KẾT QUẢ KIỂM THỬ THỰC TẾ

### 5.1. Lệnh kiểm thử:
```powershell
.\ai-service\.venv\Scripts\python.exe -m unittest discover -s recommend-service/tests -v
.\ai-service\.venv\Scripts\python.exe -m unittest discover -s ai-service/tests -v
```

### 5.2. Kết quả kiểm thử `recommend-service/tests` (22/22 tests passed):
```text
test_adjusted_cosine_and_prediction_match_baseline_exactly ... ok
test_cache_snapshot_deep_immutability_nested_protection ... ok
test_missing_user_and_cold_start_returns_empty_list ... ok
test_content_context_deep_immutability_and_anti_aliasing ... ok
test_duplicate_movie_id_rejected_with_value_error ... ok
test_exclusion_of_interacted_movies ... ok
test_identical_vectors_similarity_is_one ... ok
test_missing_movie_id_raises_error ... ok
test_partial_similarity_between_two_movie_vectors ... ok
test_similar_movies_exact_ranking_vs_faiss_prefilter_defect ... ok
test_unrelated_orthogonal_vectors_similarity_is_zero ... ok
test_user_profile_from_bookings ... ok
test_user_profile_from_ratings ... ok
test_zero_vector_returns_zero_without_nan ... ok
test_hybrid_calls_cb_and_cf_modules ... ok
test_artifacts_reload_endpoint ... ok
test_cf_recommend_endpoint ... ok
test_cf_refresh_endpoint_security_fail_closed ... ok
test_health_checks ... ok
test_no_collab_alias_file_and_single_cf_source (TASK 1 R2.1) ... ok
test_similar_movies_endpoint (TASK 2 R2.1) ... ok
test_strict_isolation_from_ai_service ... ok

----------------------------------------------------------------------
Ran 22 tests in 0.043s — OK (0 failures, 0 errors)
```

### 5.3. Kết quả kiểm thử `ai-service/tests` (2/2 tests passed):
```text
test_ai_core_routes_and_sync ... ok
test_ai_service_has_no_recommend_logic_duplicates ... ok

----------------------------------------------------------------------
Ran 2 tests in 8.483s — OK (0 failures, 0 errors)
```

**Tổng kết kiểm thử:** **24/24 tests OK** (100% Passed, 0 failures, 0 errors).

---

## 6. TRẠNG THÁI GIT VÀ DIFF

### `git diff --stat`:
```text
 ai-service/Dockerfile                              |   6 +-
 ai-service/collaborative_service.py                | 227 -----------
 ai-service/hybrid_service.py                       | 439 ---------------------
 ai-service/main.py                                 | 149 +++----
 ai-service/requirements.txt                        |   4 -
 docker-compose.yml                                 |  40 +-
 gateway-service/src/main/resources/application.yml |  14 +-
 .../src/main/resources/application.properties      |   6 +-
 8 files changed, 94 insertions(+), 791 deletions(-)
```

### `git diff --check`:
Không phát hiện lỗi khoảng trắng hay cảnh báo xung đột nào.

---

## 7. KẾT LUẬN VÀ ĐÁNH GIÁ TỔNG THỂ

**ĐÁNH GIÁ CHUNG: PASS**

- File thừa `collab.py` đã bị xóa hoàn toàn; không còn import `collab` trong codebase.
- API contract của `GET /api/v1/recommend/similar/{movie_id}` đã được khôi phục 100% các trường gốc (`target_title`, `total_candidates`) kèm theo alias mới (`target_movie_title`, `total_results`).
- Toàn bộ 24/24 unit & integration tests đều vượt qua thành công với 0 failures và 0 errors.
- **DỪNG BẮT BUỘC TẠI R2.1:** Không commit/push/reset Git, không tự ý chuyển sang R3 để Code Reviewer độc lập nghiệm thu.
