"""
migrations/tests/test_database_isolation.py
Automated Runtime Database Isolation & Least-Privilege Verification Suite (R4.DB-5).

Tests against real MySQL server privileges using credentials from .env (never hardcoded).
"""

import os
import sys
import unittest

import pymysql
import yaml

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def load_root_env() -> dict:
    env = {}
    env_path = os.path.join(ROOT_DIR, ".env")
    if os.path.exists(env_path):
        with open(env_path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, v = line.split("=", 1)
                    env[k.strip()] = v.strip()
    return env


ENV = load_root_env()
DB_HOST = os.getenv("DB_HOST", "127.0.0.1")
DB_PORT = int(os.getenv("DB_PORT_HOST") or ENV.get("DB_PORT_HOST") or "3307")


def connect_as(user: str, password: str, database: str = "") -> pymysql.Connection:
    return pymysql.connect(
        host=DB_HOST,
        port=DB_PORT,
        user=user,
        password=password,
        database=database or None,
        charset="utf8mb4",
    )


class TestMySQLDatabaseIsolation(unittest.TestCase):
    def assert_denied(self, conn: pymysql.Connection, sql: str) -> None:
        with self.assertRaises(pymysql.err.OperationalError) as ctx:
            with conn.cursor() as cur:
                cur.execute(sql)
        # 1044 = DB access denied, 1142 = command denied to user
        self.assertIn(ctx.exception.args[0], (1044, 1142), f"Expected MySQL access denied for SQL: {sql}")

    def test_identity_user_isolation(self):
        conn = connect_as(ENV["IDENTITY_DB_USER"], ENV["IDENTITY_DB_PASS"], ENV["IDENTITY_DB_NAME"])
        try:
            with conn.cursor() as cur:
                cur.execute("SELECT COUNT(*) FROM users")
                count = cur.fetchone()[0]
                self.assertGreaterEqual(count, 0)
            self.assert_denied(conn, "SELECT COUNT(*) FROM movieloom_movie_db.movies")
            self.assert_denied(conn, "SELECT COUNT(*) FROM movieloom_interaction_db.movie_ratings")
            self.assert_denied(conn, "SELECT COUNT(*) FROM movieloom_ticket_db.bookings")
            self.assert_denied(conn, "SELECT COUNT(*) FROM movieloom_payment_db.payment_transactions")
            self.assert_denied(conn, "SELECT COUNT(*) FROM movieloom_db.users")
            self.assert_denied(conn, "CREATE TABLE should_fail (id INT)")
        finally:
            conn.close()

    def test_movie_user_isolation(self):
        conn = connect_as(ENV["MOVIE_DB_USER"], ENV["MOVIE_DB_PASS"], ENV["MOVIE_DB_NAME"])
        try:
            with conn.cursor() as cur:
                cur.execute("SELECT COUNT(*) FROM movies")
                count = cur.fetchone()[0]
                self.assertGreaterEqual(count, 0)
            self.assert_denied(conn, "SELECT COUNT(*) FROM movieloom_identity_db.users")
            self.assert_denied(conn, "SELECT COUNT(*) FROM movieloom_interaction_db.movie_ratings")
            self.assert_denied(conn, "SELECT COUNT(*) FROM movieloom_ticket_db.bookings")
            self.assert_denied(conn, "SELECT COUNT(*) FROM movieloom_payment_db.payment_transactions")
            self.assert_denied(conn, "SELECT COUNT(*) FROM movieloom_db.movies")
            self.assert_denied(conn, "CREATE TABLE should_fail (id INT)")
        finally:
            conn.close()

    def test_interaction_user_isolation(self):
        conn = connect_as(ENV["INTERACTION_DB_USER"], ENV["INTERACTION_DB_PASS"], ENV["INTERACTION_DB_NAME"])
        try:
            with conn.cursor() as cur:
                cur.execute("SELECT COUNT(*) FROM movie_ratings")
                count = cur.fetchone()[0]
                self.assertGreaterEqual(count, 0)
            self.assert_denied(conn, "SELECT COUNT(*) FROM movieloom_identity_db.users")
            self.assert_denied(conn, "SELECT COUNT(*) FROM movieloom_movie_db.movies")
            self.assert_denied(conn, "SELECT COUNT(*) FROM movieloom_ticket_db.bookings")
            self.assert_denied(conn, "SELECT COUNT(*) FROM movieloom_payment_db.payment_transactions")
            self.assert_denied(conn, "SELECT COUNT(*) FROM movieloom_db.movie_ratings")
            self.assert_denied(conn, "CREATE TABLE should_fail (id INT)")
        finally:
            conn.close()

    def test_ticket_user_isolation(self):
        conn = connect_as(ENV["TICKET_DB_USER"], ENV["TICKET_DB_PASS"], ENV["TICKET_DB_NAME"])
        try:
            with conn.cursor() as cur:
                cur.execute("SELECT COUNT(*) FROM bookings")
                b_count = cur.fetchone()[0]
                self.assertGreaterEqual(b_count, 0)
                cur.execute("SELECT COUNT(*) FROM booking_seats")
                s_count = cur.fetchone()[0]
                self.assertGreaterEqual(s_count, 0)
            self.assert_denied(conn, "SELECT COUNT(*) FROM movieloom_payment_db.payment_transactions")
            self.assert_denied(conn, "INSERT INTO movieloom_payment_db.payment_transactions (id, booking_id, user_id, amount) VALUES ('x','b','u',1)")
            self.assert_denied(conn, "SELECT COUNT(*) FROM movieloom_identity_db.users")
            self.assert_denied(conn, "SELECT COUNT(*) FROM movieloom_movie_db.movies")
            self.assert_denied(conn, "SELECT COUNT(*) FROM movieloom_interaction_db.movie_ratings")
            self.assert_denied(conn, "SELECT COUNT(*) FROM movieloom_db.bookings")
            self.assert_denied(conn, "CREATE TABLE should_fail (id INT)")
        finally:
            conn.close()

    def test_payment_user_isolation(self):
        conn = connect_as(ENV["PAYMENT_DB_USER"], ENV["PAYMENT_DB_PASS"], ENV["PAYMENT_DB_NAME"])
        try:
            with conn.cursor() as cur:
                cur.execute("SELECT COUNT(*) FROM payment_transactions")
                count = cur.fetchone()[0]
                self.assertGreaterEqual(count, 0)
            self.assert_denied(conn, "SELECT COUNT(*) FROM movieloom_ticket_db.bookings")
            self.assert_denied(conn, "UPDATE movieloom_ticket_db.bookings SET status='CONFIRMED' WHERE id='x'")
            self.assert_denied(conn, "SELECT COUNT(*) FROM movieloom_identity_db.users")
            self.assert_denied(conn, "SELECT COUNT(*) FROM movieloom_movie_db.movies")
            self.assert_denied(conn, "SELECT COUNT(*) FROM movieloom_interaction_db.movie_ratings")
            self.assert_denied(conn, "SELECT COUNT(*) FROM movieloom_db.payment_transactions")
            self.assert_denied(conn, "CREATE TABLE should_fail (id INT)")
        finally:
            conn.close()

    def test_test_accounts_isolation(self):
        t_conn = connect_as(ENV["TICKET_TEST_DB_USER"], ENV["TICKET_TEST_DB_PASS"], ENV["TICKET_TEST_DB_NAME"])
        try:
            self.assert_denied(t_conn, "SELECT COUNT(*) FROM movieloom_payment_test_db.payment_transactions")
            self.assert_denied(t_conn, "SELECT COUNT(*) FROM movieloom_ticket_db.bookings")
            self.assert_denied(t_conn, "SELECT COUNT(*) FROM movieloom_db.bookings")
        finally:
            t_conn.close()

        p_conn = connect_as(ENV["PAYMENT_TEST_DB_USER"], ENV["PAYMENT_TEST_DB_PASS"], ENV["PAYMENT_TEST_DB_NAME"])
        try:
            self.assert_denied(p_conn, "SELECT COUNT(*) FROM movieloom_ticket_test_db.bookings")
            self.assert_denied(p_conn, "SELECT COUNT(*) FROM movieloom_payment_db.payment_transactions")
            self.assert_denied(p_conn, "SELECT COUNT(*) FROM movieloom_db.payment_transactions")
        finally:
            p_conn.close()

    def test_recommend_service_has_no_db_config_in_docker_compose(self):
        compose_path = os.path.join(ROOT_DIR, "docker-compose.yml")
        with open(compose_path, "r", encoding="utf-8") as f:
            cfg = yaml.safe_load(f)
        rec = cfg["services"]["recommend-service"]
        env_str = "\n".join(str(x) for x in rec.get("environment", []))
        self.assertNotIn("DB_HOST", env_str)
        self.assertNotIn("DB_USER", env_str)
        self.assertNotIn("DB_PASS", env_str)
        self.assertNotIn("DB_NAME", env_str)
        self.assertIn("IDENTITY_SERVICE_URL", env_str)
        self.assertIn("INTERACTION_SERVICE_URL", env_str)
        self.assertIn("TICKET_SERVICE_URL", env_str)


if __name__ == "__main__":
    unittest.main(verbosity=2)
