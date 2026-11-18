"""
migrations/scripts/migrate_and_verify.py
Safe Schema Migration, Data Copy & Multi-Dimensional Verification Tool (R4.DB-3).

Operational & Safety Rules:
- NEVER modifies, truncates, or drops the source database (movieloom_db) during forward migration.
- Reads credentials strictly from environment variables (never hardcodes secrets).
- Preserves all Primary Keys, DECIMAL precision, JSON payloads, timestamps, and AUTO_INCREMENT.
- Operational Write Freeze Required: Forward-sync (--sync) and reverse-sync (--reverse-sync) MUST NOT
  be executed against databases actively serving client traffic without an operational write freeze
  (Gateway Maintenance Mode or stopped upstream writer services) and dedicated architectural approval.
- Transaction Scope: Each table migration executes within its own transactional verification boundary
  with automatic rollback (conn.rollback()) on checksum mismatch. Because MySQL DDL statements
  (e.g., ALTER TABLE ... AUTO_INCREMENT) cause implicit commits and operations span multiple logical
  databases, the multi-database migration as a whole is NOT a single global atomic distributed transaction.
"""

import argparse
import hashlib
import json
import os
import sys
from decimal import Decimal
from typing import Any, Dict, List, Optional, Tuple

import pymysql

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MIGRATIONS_DIR = os.path.join(ROOT_DIR, "migrations")

def load_root_env():
    env_path = os.path.join(ROOT_DIR, ".env")
    if os.path.exists(env_path):
        with open(env_path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, v = line.split("=", 1)
                    if k.strip() not in os.environ:
                        os.environ[k.strip()] = v.strip()

load_root_env()

SOURCE_DB = os.getenv("SOURCE_DB_NAME", "movieloom_db")

SERVICE_SCHEMAS = {
    "identity": {
        "db_env": "IDENTITY_DB_NAME",
        "default_db": "movieloom_identity_db",
        "test_db": "movieloom_identity_test_db",
        "sql_file": os.path.join(MIGRATIONS_DIR, "identity", "V1__init_identity_schema.sql"),
        "tables": [
            {"name": "users", "pk": "id", "auto_inc": True},
        ],
    },
    "movie": {
        "db_env": "MOVIE_DB_NAME",
        "default_db": "movieloom_movie_db",
        "test_db": "movieloom_movie_test_db",
        "sql_file": os.path.join(MIGRATIONS_DIR, "movie", "V1__init_movie_schema.sql"),
        "tables": [
            {"name": "movies", "pk": "id", "auto_inc": False},
        ],
    },
    "interaction": {
        "db_env": "INTERACTION_DB_NAME",
        "default_db": "movieloom_interaction_db",
        "test_db": "movieloom_interaction_test_db",
        "sql_file": os.path.join(MIGRATIONS_DIR, "interaction", "V1__init_interaction_schema.sql"),
        "tables": [
            {"name": "movie_ratings", "pk": "id", "auto_inc": True},
            {"name": "movie_favorites", "pk": "id", "auto_inc": True},
            {"name": "watch_history", "pk": "id", "auto_inc": True},
            {"name": "watchlist", "pk": "id", "auto_inc": True},
        ],
    },
    "ticket": {
        "db_env": "TICKET_DB_NAME",
        "default_db": "movieloom_ticket_db",
        "test_db": "movieloom_ticket_test_db",
        "sql_file": os.path.join(MIGRATIONS_DIR, "ticket", "V1__init_ticket_schema.sql"),
        "tables": [
            {"name": "bookings", "pk": "id", "auto_inc": False},
            {"name": "booking_seats", "pk": "id", "auto_inc": True},
        ],
    },
    "payment": {
        "db_env": "PAYMENT_DB_NAME",
        "default_db": "movieloom_payment_db",
        "test_db": "movieloom_payment_test_db",
        "sql_file": os.path.join(MIGRATIONS_DIR, "payment", "V1__init_payment_schema.sql"),
        "tables": [
            {"name": "payment_transactions", "pk": "id", "auto_inc": False},
        ],
    },
}


def get_connection(database: str = "") -> pymysql.Connection:
    host = os.getenv("DB_HOST", "127.0.0.1")
    port = int(os.getenv("DB_PORT", "3307"))
    user = os.getenv("MIGRATOR_DB_USER") or os.getenv("DB_USER")
    password = os.getenv("MIGRATOR_DB_PASS") or os.getenv("DB_PASS") or os.getenv("DB_PASSWORD")
    if not user or password is None:
        raise RuntimeError("Missing DB credentials in environment (MIGRATOR_DB_USER/MIGRATOR_DB_PASS or DB_USER/DB_PASS).")
    return pymysql.connect(
        host=host,
        port=port,
        user=user,
        password=password,
        database=database or None,
        charset="utf8mb4",
        autocommit=False,
        cursorclass=pymysql.cursors.DictCursor,
    )


def split_sql_statements(sql_text: str) -> List[str]:
    statements: List[str] = []
    buff: List[str] = []
    for line in sql_text.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("--"):
            continue
        buff.append(line)
        if stripped.endswith(";"):
            stmt = "\n".join(buff).strip()
            if stmt.endswith(";"):
                stmt = stmt[:-1].strip()
            if stmt:
                statements.append(stmt)
            buff = []
    tail = "\n".join(buff).strip()
    if tail:
        statements.append(tail)
    return statements


def apply_schema(conn: pymysql.Connection, db_name: str, sql_path: str) -> None:
    with open(sql_path, "r", encoding="utf-8") as f:
        sql_text = f.read()
    statements = split_sql_statements(sql_text)
    with conn.cursor() as cur:
        cur.execute(f"USE `{db_name}`")
        for stmt in statements:
            cur.execute(stmt)
    conn.commit()


def get_columns(conn: pymysql.Connection, db_name: str, table_name: str) -> List[str]:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT COLUMN_NAME
            FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = %s AND TABLE_NAME = %s
            ORDER BY ORDINAL_POSITION ASC
            """,
            (db_name, table_name),
        )
        return [row["COLUMN_NAME"] for row in cur.fetchall()]


def normalize_val(val: Any) -> Any:
    if val is None:
        return None
    if isinstance(val, Decimal):
        return format(val, "f")
    if isinstance(val, (bytes, bytearray)):
        return val.hex()
    if hasattr(val, "isoformat"):
        return val.isoformat()
    if isinstance(val, str):
        # Canonicalize JSON strings if column is JSON
        if (val.startswith("[") and val.endswith("]")) or (val.startswith("{") and val.endswith("}")):
            try:
                return json.dumps(json.loads(val), sort_keys=True, ensure_ascii=False)
            except Exception:
                return val
    return val


def row_to_digest(row: Dict[str, Any], cols: List[str]) -> str:
    ordered = [normalize_val(row[c]) for c in cols]
    return hashlib.sha256(json.dumps(ordered, ensure_ascii=False).encode("utf-8")).hexdigest()


def table_digest_and_pks(
    conn: pymysql.Connection,
    db_name: str,
    table_name: str,
    pk_col: str,
    cols: List[str],
) -> Tuple[int, List[Any], str]:
    col_list = ", ".join(f"`{c}`" for c in cols)
    h = hashlib.sha256()
    pks: List[Any] = []
    with conn.cursor() as cur:
        cur.execute(f"SELECT {col_list} FROM `{db_name}`.`{table_name}` ORDER BY `{pk_col}` ASC")
        rows = cur.fetchall()
        for row in rows:
            pks.append(row[pk_col])
            ordered = [normalize_val(row[c]) for c in cols]
            h.update(json.dumps(ordered, ensure_ascii=False).encode("utf-8"))
            h.update(b"\n")
    return len(rows), pks, h.hexdigest()


def _sync_auto_increment(
    cur: pymysql.cursors.Cursor,
    source_db: str,
    target_db: str,
    source_table: str,
    target_table: str,
    pk_col: str,
) -> None:
    cur.execute(
        """
        SELECT AUTO_INCREMENT
        FROM information_schema.TABLES
        WHERE TABLE_SCHEMA = %s AND TABLE_NAME = %s
        """,
        (source_db, source_table),
    )
    src_ai_row = cur.fetchone()
    src_ai = int(src_ai_row["AUTO_INCREMENT"]) if src_ai_row and src_ai_row.get("AUTO_INCREMENT") else 1
    cur.execute(f"SELECT COALESCE(MAX(`{pk_col}`), 0) + 1 AS next_id FROM `{target_db}`.`{target_table}`")
    max_next = int(cur.fetchone()["next_id"])
    next_id = max(max_next, src_ai)
    cur.execute(f"ALTER TABLE `{target_db}`.`{target_table}` AUTO_INCREMENT = {next_id}")


def migrate_table(
    conn: pymysql.Connection,
    source_db: str,
    target_db: str,
    table_name: str,
    pk_col: str,
    auto_inc: bool,
    allow_sync: bool = False,
    reconcile_deletes: bool = True,
    source_table: Optional[str] = None,
    phase: Optional[str] = None,
) -> int:
    """
    Migrate or synchronize a single table.
    phase:
      - None: full standard flow (delete, insert, update, verify, commit, auto_inc)
      - 'delete_only': only perform reconciliation deletes (used for child-first delete order)
      - 'upsert_only': only perform insert and update operations (used for parent-first insert order)
    """
    src_table = source_table or table_name
    tgt_table = table_name

    cols = get_columns(conn, source_db, src_table)
    if not cols:
        raise RuntimeError(f"Source table {source_db}.{src_table} not found or has no columns.")

    with conn.cursor() as cur:
        cur.execute(f"SELECT COUNT(*) AS cnt FROM `{target_db}`.`{tgt_table}`")
        existing_cnt = int(cur.fetchone()["cnt"])
        cur.execute(f"SELECT COUNT(*) AS cnt FROM `{source_db}`.`{src_table}`")
        source_cnt = int(cur.fetchone()["cnt"])

        # Case 1: Target is clean/empty -> Full Initial Copy
        if existing_cnt == 0:
            if phase == "delete_only":
                return 0

            if source_cnt > 0:
                col_list = ", ".join(f"`{c}`" for c in cols)
                cur.execute(
                    f"INSERT INTO `{target_db}`.`{tgt_table}` ({col_list}) "
                    f"SELECT {col_list} FROM `{source_db}`.`{src_table}` ORDER BY `{pk_col}` ASC"
                )
                inserted = cur.rowcount
            else:
                inserted = 0

            # Verify row counts, PK sets, and SHA-256 checksum BEFORE committing DML to guarantee safety
            src_cnt, src_pks, src_hash = table_digest_and_pks(conn, source_db, src_table, pk_col, cols)
            post_tgt_cnt, post_tgt_pks, post_tgt_hash = table_digest_and_pks(conn, target_db, tgt_table, pk_col, cols)
            if post_tgt_cnt != src_cnt or post_tgt_pks != src_pks or post_tgt_hash != src_hash:
                conn.rollback()
                raise RuntimeError(
                    f"Initial copy verification failed for `{target_db}`.`{tgt_table}`: "
                    f"count ({post_tgt_cnt} vs {src_cnt}), PK sets or SHA-256 mismatch "
                    f"({post_tgt_hash} vs {src_hash}). Transaction rolled back."
                )

            conn.commit()

            if auto_inc:
                _sync_auto_increment(cur, source_db, target_db, src_table, tgt_table, pk_col)

            print(f"  [FULL-COPY] {source_db}.{src_table} -> {target_db}.{tgt_table}: {inserted} rows")
            return inserted

        # Case 2: Target already has rows -> Verify if 100% in sync
        src_cnt, src_pks, src_hash = table_digest_and_pks(conn, source_db, src_table, pk_col, cols)
        tgt_cnt, tgt_pks, tgt_hash = table_digest_and_pks(conn, target_db, tgt_table, pk_col, cols)

        if src_cnt == tgt_cnt and src_pks == tgt_pks and src_hash == tgt_hash:
            print(f"  [IN-SYNC] {target_db}.{tgt_table} is already 100% identical to source ({existing_cnt} rows, SHA-256 verified).")
            return existing_cnt

        # Target has rows but does NOT match source
        if not allow_sync:
            raise RuntimeError(
                f"FAIL-CLOSED: Target table `{target_db}`.`{tgt_table}` has {existing_cnt} rows "
                f"which does not match source ({source_cnt} rows, SHA-256 mismatch). "
                f"Blind skipping or overwriting is prohibited. "
                f"Re-run with --sync to execute safe incremental synchronization, or use fresh target databases."
            )

        # Case 3: Incremental Synchronization (Option B)
        col_list = ", ".join(f"`{c}`" for c in cols)
        cur.execute(f"SELECT {col_list} FROM `{source_db}`.`{src_table}` ORDER BY `{pk_col}` ASC")
        src_rows = {row[pk_col]: (row, row_to_digest(row, cols)) for row in cur.fetchall()}

        cur.execute(f"SELECT {col_list} FROM `{target_db}`.`{tgt_table}` ORDER BY `{pk_col}` ASC")
        tgt_rows = {row[pk_col]: (row, row_to_digest(row, cols)) for row in cur.fetchall()}

        src_pk_set = set(src_rows.keys())
        tgt_pk_set = set(tgt_rows.keys())

        to_insert_pks = [pk for pk in src_pk_set if pk not in tgt_pk_set]
        to_delete_pks = [pk for pk in tgt_pk_set if pk not in src_pk_set]
        to_update_pks = [pk for pk in src_pk_set if pk in tgt_pk_set and src_rows[pk][1] != tgt_rows[pk][1]]

        # Phase: Delete Only (used for child-first delete order)
        if phase == "delete_only":
            if to_delete_pks and reconcile_deletes:
                delete_sql = f"DELETE FROM `{target_db}`.`{tgt_table}` WHERE `{pk_col}` = %s"
                delete_batch = [[pk] for pk in sorted(to_delete_pks)]
                cur.executemany(delete_sql, delete_batch)
            return len(to_delete_pks)

        # Standard or Upsert Only Phase
        print(f"  [SYNC-START] Synchronizing `{source_db}`.`{src_table}` -> `{target_db}`.`{tgt_table}`...")

        # 1. Reconcile deleted records (if not already performed in delete_only phase)
        if phase is None and to_delete_pks and reconcile_deletes:
            delete_sql = f"DELETE FROM `{target_db}`.`{tgt_table}` WHERE `{pk_col}` = %s"
            delete_batch = [[pk] for pk in sorted(to_delete_pks)]
            cur.executemany(delete_sql, delete_batch)

        # 2. Insert new records (parent records inserted first when called in dependency order)
        if to_insert_pks:
            placeholders = ", ".join(["%s"] * len(cols))
            insert_sql = f"INSERT INTO `{target_db}`.`{tgt_table}` ({col_list}) VALUES ({placeholders})"
            insert_batch = [[src_rows[pk][0][c] for c in cols] for pk in sorted(to_insert_pks)]
            cur.executemany(insert_sql, insert_batch)

        # 3. Update modified records
        if to_update_pks:
            update_cols = [c for c in cols if c != pk_col]
            set_clause = ", ".join(f"`{c}` = %s" for c in update_cols)
            update_sql = f"UPDATE `{target_db}`.`{tgt_table}` SET {set_clause} WHERE `{pk_col}` = %s"
            update_batch = [[src_rows[pk][0][c] for c in update_cols] + [pk] for pk in sorted(to_update_pks)]
            cur.executemany(update_sql, update_batch)

        # Re-verify post-sync parity BEFORE commit to guarantee safe rollback on mismatch
        post_tgt_cnt, post_tgt_pks, post_tgt_hash = table_digest_and_pks(conn, target_db, tgt_table, pk_col, cols)
        if post_tgt_cnt != src_cnt or post_tgt_pks != src_pks or post_tgt_hash != src_hash:
            conn.rollback()
            raise RuntimeError(
                f"Post-sync verification failed for `{target_db}`.`{tgt_table}`: "
                f"target ({post_tgt_cnt} rows, hash {post_tgt_hash}) does not match source ({src_cnt} rows, hash {src_hash}). "
                f"Transaction rolled back safely to prevent data corruption."
            )

        # Parity verified 100%! Commit DML operations
        conn.commit()

        # 4. Synchronize AUTO_INCREMENT (in MySQL, ALTER TABLE causes an implicit commit;
        # thus DML verification and commit are strictly completed beforehand).
        if auto_inc:
            _sync_auto_increment(cur, source_db, target_db, src_table, tgt_table, pk_col)

        print(
            f"  [SYNC-COMPLETE] {target_db}.{tgt_table}: +{len(to_insert_pks)} inserted, "
            f"~{len(to_update_pks)} updated, -{len(to_delete_pks) if reconcile_deletes else 0} deleted. "
            f"Parity: 100% (SHA-256: {post_tgt_hash[:16]}...)"
        )
        return post_tgt_cnt


def verify_all(conn: pymysql.Connection, source_db: str, target_dbs: Dict[str, str]) -> Dict[str, Any]:
    report: Dict[str, Any] = {
        "source_db": source_db,
        "tables": {},
        "monetary": {},
        "integrity": {},
        "in_flight": {},
        "passed": True,
    }

    for svc, cfg in SERVICE_SCHEMAS.items():
        target_db = target_dbs[svc]
        for t in cfg["tables"]:
            tname = t["name"]
            pk = t["pk"]
            cols = get_columns(conn, source_db, tname)
            src_cnt, src_pks, src_hash = table_digest_and_pks(conn, source_db, tname, pk, cols)
            tgt_cnt, tgt_pks, tgt_hash = table_digest_and_pks(conn, target_db, tname, pk, cols)

            pk_match = src_pks == tgt_pks
            hash_match = src_hash == tgt_hash
            cnt_match = src_cnt == tgt_cnt
            ok = cnt_match and pk_match and hash_match
            if not ok:
                report["passed"] = False

            report["tables"][tname] = {
                "target_db": target_db,
                "source_rows": src_cnt,
                "target_rows": tgt_cnt,
                "pk_match": pk_match,
                "checksum_match": hash_match,
                "sha256": tgt_hash,
                "status": "PASS" if ok else "FAIL",
            }

    # Monetary & state breakdown checks
    with conn.cursor() as cur:
        def booking_sums(db: str) -> Dict[str, Any]:
            cur.execute(
                f"""
                SELECT status, payment_status, COUNT(*) AS cnt, COALESCE(SUM(total_amount), 0) AS amt
                FROM `{db}`.`bookings`
                GROUP BY status, payment_status
                ORDER BY status, payment_status
                """
            )
            breakdown = [
                {
                    "status": r["status"],
                    "payment_status": r["payment_status"],
                    "count": int(r["cnt"]),
                    "total_amount": format(Decimal(str(r["amt"])), ".2f"),
                }
                for r in cur.fetchall()
            ]
            cur.execute(f"SELECT COALESCE(SUM(total_amount), 0) AS total FROM `{db}`.`bookings`")
            total_b = format(Decimal(str(cur.fetchone()["total"])), ".2f")
            cur.execute(f"SELECT COALESCE(SUM(price), 0) AS total FROM `{db}`.`booking_seats`")
            total_s = format(Decimal(str(cur.fetchone()["total"])), ".2f")
            return {"bookings_total": total_b, "seats_total": total_s, "breakdown": breakdown}

        src_mon = booking_sums(source_db)
        tgt_mon = booking_sums(target_dbs["ticket"])

        cur.execute(f"SELECT COALESCE(SUM(amount), 0) AS total FROM `{source_db}`.`payment_transactions`")
        src_pay = format(Decimal(str(cur.fetchone()["total"])), ".2f")
        cur.execute(f"SELECT COALESCE(SUM(amount), 0) AS total FROM `{target_dbs['payment']}`.`payment_transactions`")
        tgt_pay = format(Decimal(str(cur.fetchone()["total"])), ".2f")

        monetary_match = (src_mon == tgt_mon) and (src_pay == tgt_pay)
        if not monetary_match:
            report["passed"] = False

        report["monetary"] = {
            "source_bookings_total": src_mon["bookings_total"],
            "target_bookings_total": tgt_mon["bookings_total"],
            "source_seats_total": src_mon["seats_total"],
            "target_seats_total": tgt_mon["seats_total"],
            "source_payment_total": src_pay,
            "target_payment_total": tgt_pay,
            "breakdown": tgt_mon["breakdown"],
            "status": "PASS" if monetary_match else "FAIL",
        }

        # Integrity / Orphan checks
        ticket_db = target_dbs["ticket"]
        identity_db = target_dbs["identity"]
        movie_db = target_dbs["movie"]
        interaction_db = target_dbs["interaction"]
        payment_db = target_dbs["payment"]

        cur.execute(
            f"SELECT COUNT(*) AS cnt FROM `{ticket_db}`.`booking_seats` bs "
            f"LEFT JOIN `{ticket_db}`.`bookings` b ON bs.booking_id = b.id WHERE b.id IS NULL"
        )
        orphan_seats = int(cur.fetchone()["cnt"])

        cur.execute(
            f"SELECT COUNT(*) AS cnt FROM `{interaction_db}`.`movie_ratings` r "
            f"LEFT JOIN `{identity_db}`.`users` u ON r.user_id = u.id WHERE u.id IS NULL"
        )
        orphan_rating_users = int(cur.fetchone()["cnt"])

        cur.execute(
            f"SELECT COUNT(*) AS cnt FROM `{interaction_db}`.`movie_ratings` r "
            f"LEFT JOIN `{movie_db}`.`movies` m ON r.movie_id = m.id WHERE m.id IS NULL"
        )
        orphan_rating_movies = int(cur.fetchone()["cnt"])

        cur.execute(
            f"SELECT COUNT(*) AS cnt FROM `{ticket_db}`.`bookings` b "
            f"LEFT JOIN `{movie_db}`.`movies` m ON CAST(b.movie_id AS UNSIGNED) = m.id WHERE m.id IS NULL"
        )
        orphan_booking_movies = int(cur.fetchone()["cnt"])

        cur.execute(
            f"SELECT COUNT(*) AS cnt FROM `{payment_db}`.`payment_transactions` p "
            f"LEFT JOIN `{ticket_db}`.`bookings` b ON p.booking_id = b.id WHERE b.id IS NULL"
        )
        orphan_payment_bookings = int(cur.fetchone()["cnt"])

        if orphan_seats > 0 or orphan_payment_bookings > 0:
            report["passed"] = False

        report["integrity"] = {
            "orphan_booking_seats": orphan_seats,
            "orphan_rating_users": orphan_rating_users,
            "orphan_rating_movies": orphan_rating_movies,
            "orphan_booking_movies": orphan_booking_movies,
            "orphan_payment_bookings": orphan_payment_bookings,
        }

        # In-flight inventory
        cur.execute(f"SELECT COUNT(*) AS cnt FROM `{ticket_db}`.`bookings` WHERE status = 'PENDING_PAYMENT'")
        pending_bookings = int(cur.fetchone()["cnt"])
        cur.execute(f"SELECT COUNT(*) AS cnt FROM `{payment_db}`.`payment_transactions` WHERE status = 'INITIATED'")
        initiated_payments = int(cur.fetchone()["cnt"])
        cur.execute(
            f"SELECT COUNT(*) AS cnt FROM `{payment_db}`.`payment_transactions` "
            f"WHERE status = 'SUCCESS' AND ticket_synced = 0"
        )
        unsynced_success_payments = int(cur.fetchone()["cnt"])
        cur.execute(
            f"SELECT COUNT(*) AS cnt FROM `{payment_db}`.`payment_transactions` WHERE sync_retry_count >= 999"
        )
        manual_review_payments = int(cur.fetchone()["cnt"])

        report["in_flight"] = {
            "pending_payment_bookings": pending_bookings,
            "initiated_payments": initiated_payments,
            "success_unsynced_payments": unsynced_success_payments,
            "manual_review_payments": manual_review_payments,
        }

    return report


def validate_target_databases(source_db: str, target_dbs: Dict[str, str]) -> None:
    seen_targets = {}
    for svc, tgt in target_dbs.items():
        if tgt == source_db:
            raise RuntimeError(
                f"Configuration safety violation: Target database for '{svc}' is identical to SOURCE_DB ('{source_db}'). "
                f"Migration cannot overwrite source database."
            )
        if tgt in seen_targets:
            raise RuntimeError(
                f"Configuration safety violation: Duplicate target database '{tgt}' assigned to both '{seen_targets[tgt]}' and '{svc}'. "
                f"Target databases must be strictly isolated per service."
            )
        seen_targets[tgt] = svc


def check_target_databases_idle(conn: pymysql.Connection, target_dbs: Dict[str, str]) -> None:
    """
    Xác minh target databases không có client connections từ runtime users đang phục vụ người dùng.
    Ngăn chặn forward sync vào target databases đang hoạt động phục vụ khách hàng.
    """
    runtime_users = {"ml_identity", "ml_movie", "ml_interaction", "ml_ticket", "ml_payment"}
    with conn.cursor() as cur:
        cur.execute("SHOW PROCESSLIST")
        processes = cur.fetchall()
        active_runtime = []
        for p in processes:
            p_user = (p.get("User") or p.get("USER") or "").lower()
            p_db = p.get("db") or p.get("DB") or ""
            p_cmd = p.get("Command") or p.get("COMMAND") or ""
            if p_user in runtime_users and p_cmd != "Sleep":
                active_runtime.append(f"User '{p_user}' active on DB '{p_db}' (Cmd: {p_cmd})")
        if active_runtime:
            raise RuntimeError(
                f"SAFETY VIOLATION: Target databases are currently active and serving client requests: "
                f"{'; '.join(active_runtime)}. Forward sync is prohibited on databases actively serving users. "
                f"Freeze traffic / place services into maintenance mode before running --sync."
            )


def main() -> int:
    parser = argparse.ArgumentParser(description="MovieLoom R4 Schema & Data Migration Tool")
    parser.add_argument("--apply-schema", action="store_true", help="Apply V1 schemas to target DBs")
    parser.add_argument("--apply-test-schema", action="store_true", help="Apply V1 schemas to *_test_db")
    parser.add_argument("--migrate-data", action="store_true", help="Copy data from SOURCE_DB to target DBs")
    parser.add_argument("--sync", action="store_true", help="Enable safe incremental synchronization on target tables with existing data (Option B). Prohibited on active production databases without an operational write freeze")
    parser.add_argument("--confirm-pre-cutover", action="store_true", help="Explicit safety guard confirmation that source and target DBs are quiesced in a pre-cutover maintenance window and not serving user traffic")
    parser.add_argument("--reverse-sync", action="store_true", help="Rollback Forward Recovery: Synchronize post-cutover writes from target DBs back to monolithic SOURCE_DB. Mutates source database; requires explicit --confirm-rollback and dedicated operational approval")
    parser.add_argument("--confirm-rollback", action="store_true", help="Explicit confirmation required to execute --reverse-sync back into SOURCE_DB during an authorized rollback")
    parser.add_argument("--no-reconcile-deletes", action="store_true", help="Do not reconcile deletions when synchronizing")
    parser.add_argument("--verify", action="store_true", help="Run full verification checks")
    args = parser.parse_args()

    if not any([args.apply_schema, args.apply_test_schema, args.migrate_data, args.reverse_sync, args.verify]):
        parser.print_help()
        return 1

    target_dbs = {
        svc: os.getenv(cfg["db_env"], cfg["default_db"])
        for svc, cfg in SERVICE_SCHEMAS.items()
    }

    # Strict isolation and source-target safety check
    validate_target_databases(SOURCE_DB, target_dbs)

    if args.sync and not args.confirm_pre_cutover and os.getenv("CONFIRM_PRE_CUTOVER") != "true":
        raise RuntimeError(
            "SAFETY GUARD: Running --sync requires explicit confirmation via --confirm-pre-cutover "
            "(or CONFIRM_PRE_CUTOVER=true). Incremental synchronization must never run against an active "
            "production database that is already accepting live customer writes."
        )

    conn = get_connection()
    try:
        if args.sync:
            # Check that no client runtime user is actively querying target databases
            check_target_databases_idle(conn, target_dbs)

        if args.apply_schema:
            print("[1] Applying V1 schemas to target databases...")
            for svc, cfg in SERVICE_SCHEMAS.items():
                db_name = target_dbs[svc]
                apply_schema(conn, db_name, cfg["sql_file"])
                print(f"  [SCHEMA OK] {db_name}")

        if args.apply_test_schema:
            print("[1b] Applying V1 schemas to isolated test databases...")
            for svc, cfg in SERVICE_SCHEMAS.items():
                test_db = cfg["test_db"]
                apply_schema(conn, test_db, cfg["sql_file"])
                print(f"  [TEST SCHEMA OK] {test_db}")

        if args.migrate_data:
            print(f"[2] Migrating data from '{SOURCE_DB}' -> target databases (source untouched)...")
            reconcile_deletes = not args.no_reconcile_deletes
            for svc, cfg in SERVICE_SCHEMAS.items():
                target_db = target_dbs[svc]
                tables = cfg["tables"]

                # If synchronizing a schema with foreign keys (e.g. ticket: booking_seats -> bookings),
                # execute reconciliation deletes in reverse dependency order (child before parent),
                # and execute inserts/updates in forward dependency order (parent before child).
                if args.sync and reconcile_deletes and len(tables) > 1:
                    # Phase 1: Delete phase in reverse order (child first)
                    for t in reversed(tables):
                        migrate_table(
                            conn,
                            source_db=SOURCE_DB,
                            target_db=target_db,
                            table_name=t["name"],
                            pk_col=t["pk"],
                            auto_inc=t["auto_inc"],
                            allow_sync=True,
                            reconcile_deletes=True,
                            phase="delete_only",
                        )
                    # Phase 2: Upsert phase in forward order (parent first)
                    for t in tables:
                        migrate_table(
                            conn,
                            source_db=SOURCE_DB,
                            target_db=target_db,
                            table_name=t["name"],
                            pk_col=t["pk"],
                            auto_inc=t["auto_inc"],
                            allow_sync=True,
                            reconcile_deletes=False,
                            phase="upsert_only",
                        )
                else:
                    for t in tables:
                        migrate_table(
                            conn,
                            source_db=SOURCE_DB,
                            target_db=target_db,
                            table_name=t["name"],
                            pk_col=t["pk"],
                            auto_inc=t["auto_inc"],
                            allow_sync=args.sync,
                            reconcile_deletes=reconcile_deletes,
                        )

        if args.reverse_sync:
            if not args.confirm_rollback and os.getenv("CONFIRM_ROLLBACK") != "true":
                raise RuntimeError(
                    "SAFETY GUARD: Running --reverse-sync requires explicit confirmation via --confirm-rollback "
                    "(or CONFIRM_ROLLBACK=true). Reverse synchronization updates monolithic SOURCE_DB with writes "
                    "accumulated on target databases during cutover."
                )
            print(f"[2b] REVERSE SYNCHRONIZATION: Target databases -> '{SOURCE_DB}' (Rollback Forward Recovery)...")
            reconcile_deletes = not args.no_reconcile_deletes
            for svc, cfg in SERVICE_SCHEMAS.items():
                source_db = target_dbs[svc]
                tables = cfg["tables"]

                if reconcile_deletes and len(tables) > 1:
                    # Phase 1: Delete phase in reverse order (child first)
                    for t in reversed(tables):
                        migrate_table(
                            conn,
                            source_db=source_db,
                            target_db=SOURCE_DB,
                            table_name=t["name"],
                            pk_col=t["pk"],
                            auto_inc=t["auto_inc"],
                            allow_sync=True,
                            reconcile_deletes=True,
                            phase="delete_only",
                        )
                    # Phase 2: Upsert phase in forward order (parent first)
                    for t in tables:
                        migrate_table(
                            conn,
                            source_db=source_db,
                            target_db=SOURCE_DB,
                            table_name=t["name"],
                            pk_col=t["pk"],
                            auto_inc=t["auto_inc"],
                            allow_sync=True,
                            reconcile_deletes=False,
                            phase="upsert_only",
                        )
                else:
                    for t in tables:
                        migrate_table(
                            conn,
                            source_db=source_db,
                            target_db=SOURCE_DB,
                            table_name=t["name"],
                            pk_col=t["pk"],
                            auto_inc=t["auto_inc"],
                            allow_sync=True,
                            reconcile_deletes=reconcile_deletes,
                        )

        if args.verify:
            print("[3] Running multi-dimensional verification...")
            report = verify_all(conn, SOURCE_DB, target_dbs)
            print(json.dumps(report, indent=2, ensure_ascii=False))
            return 0 if report["passed"] else 2

        return 0
    finally:
        conn.close()


if __name__ == "__main__":
    sys.exit(main())
