#!/usr/bin/env bash
# Template filled by prepare_movie_sync.py. No data.sql file is needed on Azure.
set -euo pipefail
umask 077
mode=${1:-preview}
code=${2:-}
[[ "$mode" == preview && -z "$code" || "$mode" == apply && "$code" =~ ^[a-f0-9]{64}$ ]] || exit 2

container=datn-movieloom-mysql
db=movieloom_movie_db
engine=(docker)
if ! docker info >/dev/null 2>&1; then
    engine=(sudo -n docker)
    "${engine[@]}" info >/dev/null
fi

query() {
    # Expand MySQL variables inside the container only.
    # shellcheck disable=SC2016
    "${engine[@]}" exec -i "$container" sh -ec '
        export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"
        exec mysql --default-character-set=utf8mb4 --batch --skip-column-names --skip-reconnect "$1"
    ' sh "$db"
}

plan() {
    cat <<'SQL'
SET SESSION sql_mode='STRICT_ALL_TABLES,NO_ENGINE_SUBSTITUTION';
SET SESSION innodb_lock_wait_timeout=10;
SET SESSION group_concat_max_len=65536;
CREATE TEMPORARY TABLE guard (ok INT NOT NULL CHECK (ok=1));
INSERT INTO guard SELECT COUNT(*)=1 FROM information_schema.tables
  WHERE table_schema=DATABASE() AND table_name='movies' AND engine='InnoDB';
INSERT INTO guard SELECT COUNT(*)=0 FROM information_schema.triggers
  WHERE event_object_schema=DATABASE() AND event_object_table='movies';
CREATE TEMPORARY TABLE desired LIKE movies;
CREATE TEMPORARY TABLE baseline LIKE movies;
CREATE TEMPORARY TABLE plan (id BIGINT PRIMARY KEY, op VARCHAR(8), fingerprint CHAR(64));
-- MOVIE_ROWS
SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
START TRANSACTION;
INSERT INTO plan
SELECT d.id, CASE
    WHEN m.id IS NULL AND b.id IS NULL THEN 'ADD'
    WHEN m.id IS NULL OR NOT (BINARY m.title <=> BINARY d.title)
         OR NOT (m.release_date <=> d.release_date) THEN 'REVIEW'
    WHEN (m.status <=> d.status) AND (m.vote_average <=> d.vote_average)
         AND (m.vote_count <=> d.vote_count) THEN 'OK'
    WHEN b.id IS NOT NULL AND ((m.status <=> b.status) OR (m.status <=> d.status))
         AND (m.vote_average <=> b.vote_average) AND (m.vote_count <=> b.vote_count)
         THEN 'UPDATE'
    ELSE 'REVIEW' END,
    SHA2(JSON_ARRAY(m.id,m.title,m.release_date,m.status,m.vote_average,m.vote_count),256)
FROM desired d LEFT JOIN baseline b ON b.id=d.id LEFT JOIN movies m ON m.id=d.id;
SELECT COUNT(*), SUM(op='ADD'), SUM(op='UPDATE'), SUM(op='REVIEW'),
       SHA2(CONCAT('71f4a70:',@@server_uuid,':',DATABASE(),':',
         GROUP_CONCAT(CONCAT(id,op,fingerprint) ORDER BY id SEPARATOR '|')),256)
INTO @total,@adds,@updates,@reviews,@token FROM plan;
SELECT op,COUNT(*) FROM plan GROUP BY op;
SELECT 'FILM',p.op,d.id,d.title,m.status,d.status,m.vote_average,d.vote_average,m.vote_count,d.vote_count
FROM plan p JOIN desired d ON p.id=d.id LEFT JOIN movies m ON m.id=d.id
WHERE p.op<>'OK' ORDER BY p.op,d.id;
INSERT INTO guard VALUES (@total=59 AND @reviews=0);
SQL
}

# Check the live plan before taking a backup. Recheck inside the write transaction.
preview=$({
    plan
    cat <<'SQL'
SELECT IF(@adds+@updates=0,'NO_CHANGES',CONCAT('PREVIEW_CODE ',@token));
ROLLBACK;
SQL
} | query) || {
    printf '%s\n' "$preview"
    echo "BLOCKED: kiểm tra các dòng REVIEW hoặc lỗi MySQL. Chưa ghi dữ liệu." >&2
    exit 1
}
printf '%s\n' "$preview"
[[ "$mode" == apply ]] || exit 0
if grep -qx NO_CHANGES <<< "$preview"; then exit 0; fi
if ! grep -Fxq "PREVIEW_CODE $code" <<< "$preview"; then
    echo "Mã không khớp. Hãy chạy lại preview." >&2
    exit 1
fi

save=$(mktemp -d "$HOME/movieloom-backup-71f4a70-XXXXXXXX")
# shellcheck disable=SC2016
"${engine[@]}" exec "$container" sh -ec '
    export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"
    exec mysqldump --single-transaction --quick --no-tablespaces --set-gtid-purged=OFF \
        --skip-add-drop-table "$1" movies
' sh "$db" > "$save/movies.sql"
grep -q '^INSERT INTO ' "$save/movies.sql" || { echo "Backup failed" >&2; exit 1; }
echo "BACKUP ~/${save##*/}/movies.sql"

{
    plan
    printf "INSERT INTO guard VALUES (@token='%s');\n" "$code"
    cat <<'SQL'
INSERT INTO movies (id,backdrop_path,created_at,director,genres_text,original_title,overview,
    popularity,poster_path,release_date,runtime,status,title,top_cast,trailer_youtube_key,vote_average,vote_count)
SELECT d.id,d.backdrop_path,d.created_at,d.director,d.genres_text,d.original_title,d.overview,
    d.popularity,d.poster_path,d.release_date,d.runtime,d.status,d.title,d.top_cast,d.trailer_youtube_key,
    d.vote_average,d.vote_count
FROM desired d JOIN plan p ON d.id=p.id WHERE p.op='ADD';
SET @inserted=ROW_COUNT();
UPDATE movies m JOIN plan p ON m.id=p.id JOIN desired d ON m.id=d.id
SET m.status=d.status,m.vote_average=d.vote_average,m.vote_count=d.vote_count
WHERE p.op='UPDATE';
SET @updated=ROW_COUNT();
INSERT INTO guard VALUES (@inserted=@adds AND @updated=@updates);
INSERT INTO guard SELECT COUNT(*)=59 FROM desired d JOIN movies m ON m.id=d.id
WHERE (m.status <=> d.status) AND (m.vote_average <=> d.vote_average) AND (m.vote_count <=> d.vote_count);
COMMIT;
SELECT 'APPLIED',CONCAT('inserted=',@inserted),CONCAT('updated=',@updated);
SQL
} | query
