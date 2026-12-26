"""Chạy toàn bộ phép đánh giá hệ gợi ý, không khởi động các dịch vụ."""

import argparse
import os
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dump", type=Path, default=ROOT / "data.sql")
    parser.add_argument("--evidence", type=Path, help="Tệp ZIP minh chứng tích hợp v26, nếu có.")
    args = parser.parse_args()
    directory = Path(os.getenv("EMBEDDINGS_DIR") or ROOT / "movie-data-prep/embeddings").resolve()
    if not directory.is_dir():
        parser.error(f"Không tìm thấy thư mục {directory}")
    os.environ["EMBEDDINGS_DIR"] = str(directory)
    steps = [
        (HERE / "evaluate_recsys_benchmark.py", "--dump", args.dump, "--users", "100"),
        (HERE / "evaluate_content_based.py",),
        (HERE / "evaluate_booking.py", "--dump", args.dump,
         *(["--evidence", args.evidence] if args.evidence else [])),
        (HERE / "evaluate_similarity.py",),
        (HERE / "evaluate_performance.py",),
        (ROOT / "scripts/verify_movie_consistency.py", "--dump", args.dump, "--embeddings", directory),
    ]
    failures = []
    for script, *options in steps:
        print(f"\n=== {script.name} ===", flush=True)
        result = subprocess.run([sys.executable, "-X", "utf8", "-B", script, *options])
        if result.returncode:
            failures.append(script.name)
    if failures:
        print("Chưa đạt: " + ", ".join(failures), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
