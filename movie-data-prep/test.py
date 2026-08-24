import os
import pickle
import pandas as pd

# Đường dẫn tới tệp metadata
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
METADATA_PATH = os.path.join(BASE_DIR, "embeddings", "movies_metadata.pkl")

if not os.path.exists(METADATA_PATH):
    print(f"Không tìm thấy tệp tại: {METADATA_PATH}")
    exit()

with open(METADATA_PATH, "rb") as f:
    payload = pickle.load(f)

# Lấy danh sách phim từ payload
movies = payload.get("movies", [])
df = pd.DataFrame(movies)

print(f"ALL phim: {len(df)}")
print(f"All cot: {list(df.columns)}\n")

# Thống kê số lượng giá trị không rỗng (non-null và không phải chuỗi rỗng)
stats = []
for col in df.columns:
    non_null_count = df[col].notna().sum()
    non_empty_count = df[col].apply(lambda x: False if pd.isna(x) or str(x).strip() in ["", "nan", "None"] else True).sum()
    fill_rate = (non_empty_count / len(df)) * 100
    stats.append({
        "(Column)": col,
        "(Non-Empty)": non_empty_count,
        "(Missing/Empty)": len(df) - non_empty_count,
        "(Fill Rate %)": f"{fill_rate:.2f}%"
    })

report_df = pd.DataFrame(stats)
print(report_df.to_string(index=False))

# In mẫu 1 bộ phim đầu tiên để xem cấu trúc thực tế
print("\n--- du lieu mau ---")
sample_movie = df.iloc[0].to_dict()
for k, v in sample_movie.items():
    print(f"{k}: {v}")