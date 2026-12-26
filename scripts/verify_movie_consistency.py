"""Check the MovieLoom catalog against the trusted local embedding artifacts."""

import argparse
from collections import Counter
from pathlib import Path
import pickle
import re
import sys

import faiss
import numpy as np


ROOT = Path(__file__).resolve().parents[1]


def dump_ids(path):
    # The MovieLoom mysqldump stores id first. Skip all quoted values, including
    # punctuation in titles and MySQL's escaped/doubled quotes. Never execute SQL.
    with path.open(encoding="utf-8-sig") as source:
        for line in source:
            if not line.startswith("INSERT INTO `movies` VALUES "):
                continue
            unquoted = re.sub(r"'(?:[^'\\]|\\.)*'", "''", line)
            ids = re.findall(r"\(\s*(\d+)\s*,", unquoted)
            if not ids or len(ids) != unquoted.count("("):
                raise ValueError("Unsupported movies INSERT format")
            yield from map(int, ids)


def verify(directory, ids, allow_extra=False):
    with (directory / "movies_metadata.pkl").open("rb") as handle:
        movies = pickle.load(handle)["movies"]
    vectors = np.load(directory / "movie_vectors.npy", allow_pickle=False)
    index = faiss.read_index(str(directory / "faiss_index.bin"))
    catalog = Counter(ids)
    metadata = Counter(int(movie["id"]) for movie in movies)
    missing = sorted(metadata.keys() - catalog.keys())
    extra = sorted(catalog.keys() - metadata.keys())
    print(f"Catalog: {sum(catalog.values())}, metadata: {len(movies)}, "
          f"vectors: {vectors.shape}, FAISS: ({index.ntotal}, {index.d})")
    print(f"Shared movie IDs: {len(catalog.keys() & metadata.keys())}, "
          f"index only: {len(missing)}, catalog only: {len(extra)}")
    errors = []
    for name, values in (("catalog", catalog), ("metadata", metadata)):
        invalid = sorted(k for k, n in values.items() if n != 1 or k <= 0)
        if invalid:
            errors.append(f"Duplicate or invalid IDs in {name}: {invalid}")
    if missing:
        errors.append(f"Missing in catalog ({len(missing)}): {missing}")
    if extra:
        message = f"Catalog only ({len(extra)}): {extra}"
        if allow_extra:
            print(message)
        else:
            errors.append(message)
    if any(m.get("matrix_idx", i) != i for i, m in enumerate(movies)):
        errors.append("Metadata positions do not match vector rows")
    if not movies or vectors.shape != (len(movies), 384) or vectors.shape != (index.ntotal, index.d):
        errors.append("Empty catalog or inconsistent vector dimensions")
    elif np.any(np.linalg.norm(vectors, axis=1) == 0):
        errors.append("Missing content features: zero-length movie vectors")
    elif not np.isfinite(vectors).all() or not np.array_equal(index.reconstruct_n(0, index.ntotal), vectors):
        errors.append("Invalid vectors or FAISS rows differ from movie_vectors.npy")
    for error in errors:
        print(error, file=sys.stderr)
    return not errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--dump", type=Path, default=ROOT / "data.sql")
    group.add_argument("--ids", help="Movie IDs, one per line, or - for stdin")
    parser.add_argument("--embeddings", type=Path, default=ROOT / "movie-data-prep" / "embeddings")
    parser.add_argument("--allow-extra", action="store_true", help="Permit additional local movies outside the index")
    args = parser.parse_args()
    if args.ids:
        lines = sys.stdin if args.ids == "-" else Path(args.ids).read_text(encoding="utf-8-sig").splitlines()
        ids = [int(line) for line in lines if line.strip()]
    else:
        ids = dump_ids(args.dump)
    ok = verify(args.embeddings, ids, args.allow_extra)
    print("Consistency check:", "PASSED" if ok else "FAILED")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
