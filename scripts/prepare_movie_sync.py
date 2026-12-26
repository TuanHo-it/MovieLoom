"""Prepare the one-time MovieLoom update from two pinned data.sql blobs."""

import re
import subprocess
import sys
from pathlib import Path

BASE = "ff5b6bd63c9575056b5026cb109160494321240c"
TARGET = "0883a3b7f097c59784da703586a30ce3159b5e30"
COLUMNS = (
    "id, backdrop_path, created_at, director, genres_text, original_title, overview, "
    "popularity, poster_path, release_date, runtime, status, title, top_cast, "
    "trailer_youtube_key, vote_average, vote_count"
)
# Only literal rows from the 17-column movies INSERTs. Never execute the dump.
VALUE = r" *(?:'(?:[^'\\]|\\.|'')*'|NULL|-?\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?) *"
ROW = re.compile(r"\((\d+)" + ("," + VALUE) * 16 + r"\)")
PREFIX = "INSERT INTO `movies` VALUES "


def catalog(repo, ref, expected_blob):
    def git(*args):
        return subprocess.check_output(["git", "-C", repo, *args])

    if git("rev-parse", ref + ":data.sql").decode().strip() != expected_blob:
        raise ValueError(f"Unexpected data.sql at {ref}")
    rows = {}
    for line in git("cat-file", "blob", expected_blob).decode("utf-8-sig").split("\n"):
        if not line.startswith(PREFIX):
            continue
        values = line.rstrip()
        pos = len(PREFIX)
        while True:
            match = ROW.match(values, pos)
            if not match or int(match[1]) in rows:
                raise ValueError("Malformed or duplicate movie row")
            rows[int(match[1])] = match[0]
            pos = match.end()
            if values[pos:] == ";":
                break
            if values[pos:pos + 1] != ",":
                raise ValueError("Unexpected text after movie row")
            pos += 1
    return rows


def prepare(repo):
    old = catalog(repo, "HEAD^", BASE)
    new = catalog(repo, "HEAD", TARGET)
    added = new.keys() - old.keys()
    changed = {mid for mid in old.keys() & new.keys() if new[mid] != old[mid]}
    if (len(old), len(new), len(added), len(changed)) != (4817, 4855, 38, 21):
        raise ValueError("Unexpected catalog delta. No changes will be sent.")
    sql = []
    for table, rows, ids in [("baseline", old, changed), ("desired", new, added | changed)]:
        values = ",\n".join(rows[mid] for mid in sorted(ids))
        sql.append(f"INSERT INTO {table} ({COLUMNS}) VALUES\n{values};")
    template = Path(__file__).with_name("sync_movies_once.sh").read_text(encoding="utf-8")
    if template.count("-- MOVIE_ROWS") != 1:
        raise ValueError("Missing movie rows placeholder")
    return template.replace("-- MOVIE_ROWS", "\n".join(sql))


if __name__ == "__main__":
    sys.stdout.buffer.write(prepare(sys.argv[1]).encode("utf-8"))
