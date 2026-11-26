"""
migrations/scripts/docker_bootstrap_db.py
Idempotent First-Boot Database Provisioner & Seed Migrator for Docker Compose / MS Azure.

Responsibilities:
1. Wait for MySQL TCP readiness (supports optional TLS via DB_SSL=true for Azure MySQL Flexible Server).
2. Create the 5 isolated service databases (and optional *_test_db when PROVISION_TEST_DBS=true).
3. Provision/synchronize least-privilege DML runtime accounts (unless SKIP_USER_PROVISIONING=true).
4. Apply idempotent V1__init_*_schema.sql DDL across all 5 isolated databases.
5. On fresh deployments where target tables are empty (0 rows) and monolithic seed DB (movieloom_db)
   is present from data.sql, copy & SHA-256-verify seed data and synchronize AUTO_INCREMENT.
   On subsequent restarts where target tables already contain data, preserve live data untouched.
"""

import os
import sys
import time
from typing import Dict, Optional

import pymysql

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from migrate_and_verify import SERVICE_SCHEMAS, apply_schema, migrate_table  # noqa: E402


DB_COLLATIONS: Dict[str, str] = {
    "identity": "utf8mb4_0900_ai_ci",
    "movie": "utf8mb4_0900_ai_ci",
    "interaction": "utf8mb4_0900_ai_ci",
    "ticket": "utf8mb4_unicode_ci",
    "payment": "utf8mb4_unicode_ci",
}

RUNTIME_ACCOUNT_ENV = {
    "identity": ("IDENTITY_DB_USER", "ml_identity", "IDENTITY_DB_PASS"),
    "movie": ("MOVIE_DB_USER", "ml_movie", "MOVIE_DB_PASS"),
    "interaction": ("INTERACTION_DB_USER", "ml_interaction", "INTERACTION_DB_PASS"),
    "ticket": ("TICKET_DB_USER", "ml_ticket", "TICKET_DB_PASS"),
    "payment": ("PAYMENT_DB_USER", "ml_payment", "PAYMENT_DB_PASS"),
}


def env_bool(name: str, default: bool = False) -> bool:
    val = os.getenv(name)
    if val is None:
        return default
    return val.strip().lower() in ("true", "1", "yes")


def connect_admin_with_retry(max_attempts: int = 30, delay_sec: float = 2.0) -> pymysql.Connection:
    host = os.getenv("DB_HOST", "mysql")
    port = int(os.getenv("DB_PORT", "3306"))
    user = os.getenv("DB_ADMIN_USER", "root")
    password = os.getenv("DB_ADMIN_PASS") or os.getenv("DB_PASS") or ""
    use_ssl = env_bool("DB_SSL", False) or env_bool("DB_USE_SSL", False)
    reject_unauth = env_bool("DB_SSL_REJECT_UNAUTHORIZED", False)

    ssl_params: Optional[ dict ] = None
    if use_ssl:
        ssl_params = {"check_hostname": False} if not reject_unauth else {}

    last_err: Optional[Exception] = None
    for attempt in range(1, max_attempts + 1):
        try:
            conn = pymysql.connect(
                host=host,
                port=port,
                user=user,
                password=password,
                charset="utf8mb4",
                autocommit=False,
                cursorclass=pymysql.cursors.DictCursor,
                connect_timeout=10,
                ssl=ssl_params,
            )
            with conn.cursor() as cur:
                cur.execute("SELECT 1")
            print(f"[DB-BOOTSTRAP] Connected to MySQL {host}:{port} as '{user}' (attempt {attempt}).")
            return conn
        except Exception as exc:
            last_err = exc
            print(f"[DB-BOOTSTRAP] Waiting for MySQL {host}:{port} (attempt {attempt}/{max_attempts}): {exc}")
            time.sleep(delay_sec)

    raise RuntimeError(f"Unable to connect to MySQL {host}:{port} after {max_attempts} attempts: {last_err}")


def schema_exists(conn: pymysql.Connection, db_name: str) -> bool:
    with conn.cursor() as cur:
        cur.execute(
            "SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = %s",
            (db_name,),
        )
        return cur.fetchone() is not None


def table_exists(conn: pymysql.Connection, db_name: str, table_name: str) -> bool:
    with conn.cursor() as cur:
        cur.execute(
            "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = %s AND TABLE_NAME = %s",
            (db_name, table_name),
        )
        return cur.fetchone() is not None


def provision_databases_and_users(
    conn: pymysql.Connection,
    target_dbs: Dict[str, str],
    provision_test_dbs: bool,
    skip_users: bool,
) -> None:
    with conn.cursor() as cur:
        for svc, cfg in SERVICE_SCHEMAS.items():
            collation = DB_COLLATIONS.get(svc, "utf8mb4_unicode_ci")
            prod_db = target_dbs[svc]
            cur.execute(
                f"CREATE DATABASE IF NOT EXISTS `{prod_db}` CHARACTER SET utf8mb4 COLLATE {collation}"
            )
            if provision_test_dbs:
                test_db = cfg["test_db"]
                cur.execute(
                    f"CREATE DATABASE IF NOT EXISTS `{test_db}` CHARACTER SET utf8mb4 COLLATE {collation}"
                )
            else:
                test_db = cfg["test_db"]
                cur.execute(f"DROP DATABASE IF EXISTS `{test_db}`")
        if not provision_test_dbs:
            cur.execute("DROP DATABASE IF EXISTS `movieloom_test_db`")

        if not skip_users:
            cur.execute("DROP USER IF EXISTS 'ml_migrator'@'%'")

            for svc, (user_env, default_user, pass_env) in RUNTIME_ACCOUNT_ENV.items():
                db_user = (os.getenv(user_env) or default_user).strip()
                db_pass = os.getenv(pass_env)
                if not db_pass:
                    raise RuntimeError(
                        f"[DB-BOOTSTRAP] Missing required password environment variable '{pass_env}' for user '{db_user}'."
                    )
                prod_db = target_dbs[svc]
                cur.execute(f"CREATE USER IF NOT EXISTS %s@'%%' IDENTIFIED BY %s", (db_user, db_pass))
                cur.execute(f"ALTER USER %s@'%%' IDENTIFIED BY %s", (db_user, db_pass))
                cur.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON `{prod_db}`.* TO %s@'%%'", (db_user,))
                print(f"  [USER OK] '{db_user}' -> DML granted on `{prod_db}`")

            if provision_test_dbs:
                for test_user_env, default_test_user, test_pass_env, test_db_key in [
                    ("TICKET_TEST_DB_USER", "ml_ticket_test", "TICKET_TEST_DB_PASS", "ticket"),
                    ("PAYMENT_TEST_DB_USER", "ml_payment_test", "PAYMENT_TEST_DB_PASS", "payment"),
                ]:
                    t_user = (os.getenv(test_user_env) or default_test_user).strip()
                    t_pass = os.getenv(test_pass_env)
                    if t_user and t_pass:
                        t_db = SERVICE_SCHEMAS[test_db_key]["test_db"]
                        cur.execute(f"CREATE USER IF NOT EXISTS %s@'%%' IDENTIFIED BY %s", (t_user, t_pass))
                        cur.execute(f"ALTER USER %s@'%%' IDENTIFIED BY %s", (t_user, t_pass))
                        cur.execute(
                            f"GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, INDEX, ALTER ON `{t_db}`.* TO %s@'%%'",
                            (t_user,),
                        )

            else:
                cur.execute("DROP USER IF EXISTS 'ml_ticket_test'@'%'")
                cur.execute("DROP USER IF EXISTS 'ml_payment_test'@'%'")

            cur.execute("FLUSH PRIVILEGES")
    conn.commit()


def seed_empty_target_tables(conn: pymysql.Connection, source_db: str, target_dbs: Dict[str, str]) -> None:
    if not schema_exists(conn, source_db):
        print(f"[DB-BOOTSTRAP] Source database `{source_db}` not present; skipping initial seed copy.")
        return

    for svc, cfg in SERVICE_SCHEMAS.items():
        target_db = target_dbs[svc]
        for t in cfg["tables"]:
            tbl = t["name"]
            with conn.cursor() as cur:
                cur.execute(f"SELECT COUNT(*) AS cnt FROM `{target_db}`.`{tbl}`")
                tgt_cnt = int(cur.fetchone()["cnt"])

            if tgt_cnt > 0:
                print(f"  [SEED SKIP] `{target_db}`.`{tbl}` already initialized ({tgt_cnt} rows) — preserving live data.")
                continue

            if not table_exists(conn, source_db, tbl):
                print(f"  [SEED SKIP] `{source_db}`.`{tbl}` not found; `{target_db}`.`{tbl}` starts empty.")
                continue

            migrate_table(
                conn,
                source_db=source_db,
                target_db=target_db,
                table_name=tbl,
                pk_col=t["pk"],
                auto_inc=t["auto_inc"],
                allow_sync=False,
                reconcile_deletes=False,
            )


def main() -> int:
    source_db = os.getenv("SOURCE_DB_NAME", "movieloom_db")
    provision_test_dbs = env_bool("PROVISION_TEST_DBS", False)
    skip_users = env_bool("SKIP_USER_PROVISIONING", False)

    target_dbs = {
        svc: os.getenv(cfg["db_env"], cfg["default_db"])
        for svc, cfg in SERVICE_SCHEMAS.items()
    }

    conn = connect_admin_with_retry()
    try:
        print("[DB-BOOTSTRAP] Step 1/3: Provisioning isolated databases and least-privilege accounts...")
        provision_databases_and_users(conn, target_dbs, provision_test_dbs, skip_users)

        print("[DB-BOOTSTRAP] Step 2/3: Applying idempotent V1 schemas...")
        for svc, cfg in SERVICE_SCHEMAS.items():
            prod_db = target_dbs[svc]
            apply_schema(conn, prod_db, cfg["sql_file"])
            print(f"  [SCHEMA OK] `{prod_db}`")
            if provision_test_dbs:
                test_db = cfg["test_db"]
                apply_schema(conn, test_db, cfg["sql_file"])

        print(f"[DB-BOOTSTRAP] Step 3/3: Seeding empty tables from `{source_db}` (if needed)...")
        seed_empty_target_tables(conn, source_db, target_dbs)

        print("[DB-BOOTSTRAP] All 5 service databases and accounts are ready.")
        return 0
    finally:
        conn.close()


if __name__ == "__main__":
    sys.exit(main())
