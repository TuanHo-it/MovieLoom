"""
migrations/tests/test_migration_sync.py
Regression Test Suite for Safe Migration & Incremental Synchronization (R4 Final Acceptance Hotfix - FIX 1).

Tests on isolated temporary tables in test database (movieloom_ticket_test_db).
NEVER modifies, touches, or queries movieloom_db for mutation tests.
"""

import os
import sys
import unittest

import pymysql

# Add project root and migrations directory to sys.path
ROOT_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from migrations.scripts.migrate_and_verify import (
    get_connection,
    migrate_table,
    table_digest_and_pks,
    get_columns,
)


class TestSafeMigrationIncrementalSync(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.conn = get_connection()
        cls.test_db = os.getenv("TICKET_TEST_DB_NAME", "movieloom_ticket_test_db")
        cls.src_table = "test_fixture_sync_src"
        cls.tgt_table = "test_fixture_sync_tgt"

        with cls.conn.cursor() as cur:
            cur.execute(f"DROP TABLE IF EXISTS `{cls.test_db}`.`{cls.src_table}`")
            cur.execute(f"DROP TABLE IF EXISTS `{cls.test_db}`.`{cls.tgt_table}`")

            ddl = f"""
            CREATE TABLE `{cls.test_db}`.`{cls.src_table}` (
                `id` bigint NOT NULL AUTO_INCREMENT,
                `name` varchar(100) NOT NULL,
                `amount` decimal(10,2) NOT NULL,
                `status` varchar(20) NOT NULL DEFAULT 'ACTIVE',
                PRIMARY KEY (`id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            """
            cur.execute(ddl)

            # Target schema matches source
            ddl_tgt = ddl.replace(cls.src_table, cls.tgt_table)
            cur.execute(ddl_tgt)

        cls.conn.commit()

    @classmethod
    def tearDownClass(cls):
        with cls.conn.cursor() as cur:
            cur.execute(f"DROP TABLE IF EXISTS `{cls.test_db}`.`{cls.src_table}`")
            cur.execute(f"DROP TABLE IF EXISTS `{cls.test_db}`.`{cls.tgt_table}`")
        cls.conn.commit()
        cls.conn.close()

    def setUp(self):
        # Reset source and target fixtures
        with self.conn.cursor() as cur:
            cur.execute(f"TRUNCATE TABLE `{self.test_db}`.`{self.src_table}`")
            cur.execute(f"TRUNCATE TABLE `{self.test_db}`.`{self.tgt_table}`")

            # Seed 5 baseline records in source
            seed_sql = f"""
            INSERT INTO `{self.test_db}`.`{self.src_table}` (id, name, amount, status) VALUES
            (1, 'Item Alpha', 100.50, 'ACTIVE'),
            (2, 'Item Beta', 250.00, 'PENDING'),
            (3, 'Item Gamma', 75.25, 'ACTIVE'),
            (4, 'Item Delta', 420.00, 'COMPLETED'),
            (5, 'Item Epsilon', 15.00, 'CANCELLED')
            """
            cur.execute(seed_sql)
        self.conn.commit()

    def test_full_flow_incremental_sync_regression(self):
        """
        Covers all required regression steps (1-8):
        1. Full copy source -> target
        2. Insert new record in source
        3. Update old record in source
        4. Delete record in source
        5. Fail-closed without --sync flag
        6. Final sync with --sync flag
        7. Verify PK set and SHA-256 checksum match 100%
        8. Idempotency: re-running does not duplicate or alter data
        """
        cols = get_columns(self.conn, self.test_db, self.src_table)

        # 1. Full initial copy from clean target
        copied = migrate_table(
            self.conn,
            source_db=self.test_db,
            target_db=self.test_db,
            table_name=self.tgt_table,
            source_table=self.src_table,
            pk_col="id",
            auto_inc=True,
            allow_sync=False,
        )
        self.assertEqual(copied, 5)

        src_cnt, src_pks, src_hash = table_digest_and_pks(self.conn, self.test_db, self.src_table, "id", cols)
        tgt_cnt, tgt_pks, tgt_hash = table_digest_and_pks(self.conn, self.test_db, self.tgt_table, "id", cols)
        self.assertEqual(src_cnt, tgt_cnt)
        self.assertEqual(src_pks, tgt_pks)
        self.assertEqual(src_hash, tgt_hash)

        # 2. Insert new record in source (id=6)
        # 3. Update existing record in source (id=1 amount from 100.50 -> 999.99)
        # 4. Delete record in source (id=2 deleted)
        with self.conn.cursor() as cur:
            cur.execute(
                f"INSERT INTO `{self.test_db}`.`{self.src_table}` (id, name, amount, status) VALUES (6, 'Item Zeta', 888.00, 'ACTIVE')"
            )
            cur.execute(
                f"UPDATE `{self.test_db}`.`{self.src_table}` SET amount = 999.99, status = 'UPDATED' WHERE id = 1"
            )
            cur.execute(
                f"DELETE FROM `{self.test_db}`.`{self.src_table}` WHERE id = 2"
            )
        self.conn.commit()

        # 5. Fail-closed verification: Without allow_sync, script MUST refuse to touch target
        with self.assertRaises(RuntimeError) as ctx:
            migrate_table(
                self.conn,
                source_db=self.test_db,
                target_db=self.test_db,
                table_name=self.tgt_table,
                source_table=self.src_table,
                pk_col="id",
                auto_inc=True,
                allow_sync=False,
            )
        self.assertIn("FAIL-CLOSED", str(ctx.exception))

        # Target must remain unchanged before sync
        pre_cnt, pre_pks, pre_hash = table_digest_and_pks(self.conn, self.test_db, self.tgt_table, "id", cols)
        self.assertEqual(pre_cnt, 5)
        self.assertEqual(pre_hash, tgt_hash)

        # 6. Execute safe incremental sync with allow_sync=True
        synced_cnt = migrate_table(
            self.conn,
            source_db=self.test_db,
            target_db=self.test_db,
            table_name=self.tgt_table,
            source_table=self.src_table,
            pk_col="id",
            auto_inc=True,
            allow_sync=True,
            reconcile_deletes=True,
        )
        self.assertEqual(synced_cnt, 5)  # 5 rows in source (1 updated, 1 new, 1 deleted)

        # 7. Check PK sets and full-row SHA256 checksums
        post_src_cnt, post_src_pks, post_src_hash = table_digest_and_pks(self.conn, self.test_db, self.src_table, "id", cols)
        post_tgt_cnt, post_tgt_pks, post_tgt_hash = table_digest_and_pks(self.conn, self.test_db, self.tgt_table, "id", cols)
        self.assertEqual(post_src_cnt, post_tgt_cnt)
        self.assertEqual(post_src_pks, post_tgt_pks)
        self.assertEqual(post_src_pks, [1, 3, 4, 5, 6])
        self.assertEqual(post_src_hash, post_tgt_hash)

        # Verify specific updated row value
        with self.conn.cursor() as cur:
            cur.execute(f"SELECT amount, status FROM `{self.test_db}`.`{self.tgt_table}` WHERE id = 1")
            row1 = cur.fetchone()
            self.assertEqual(float(row1["amount"]), 999.99)
            self.assertEqual(row1["status"], "UPDATED")

            # Verify deleted row is gone from target
            cur.execute(f"SELECT COUNT(*) AS cnt FROM `{self.test_db}`.`{self.tgt_table}` WHERE id = 2")
            self.assertEqual(int(cur.fetchone()["cnt"]), 0)

            # Verify new row exists
            cur.execute(f"SELECT name, amount FROM `{self.test_db}`.`{self.tgt_table}` WHERE id = 6")
            row6 = cur.fetchone()
            self.assertEqual(row6["name"], "Item Zeta")
            self.assertEqual(float(row6["amount"]), 888.00)

        # 8. Idempotency test: Re-running sync must detect IN-SYNC, not double data or mutate rows
        re_synced_cnt = migrate_table(
            self.conn,
            source_db=self.test_db,
            target_db=self.test_db,
            table_name=self.tgt_table,
            source_table=self.src_table,
            pk_col="id",
            auto_inc=True,
            allow_sync=True,
        )
        self.assertEqual(re_synced_cnt, 5)
        idem_tgt_cnt, idem_tgt_pks, idem_tgt_hash = table_digest_and_pks(self.conn, self.test_db, self.tgt_table, "id", cols)
        self.assertEqual(idem_tgt_cnt, post_tgt_cnt)
        self.assertEqual(idem_tgt_pks, post_tgt_pks)
        self.assertEqual(idem_tgt_hash, post_tgt_hash)

    def test_retry_recovery_after_simulated_failure(self):
        """Step 8b: Giả lập lỗi giữa quá trình migration và xác minh khả năng recovery."""
        cols = get_columns(self.conn, self.test_db, self.src_table)

        # Seed target with incomplete/corrupted state
        with self.conn.cursor() as cur:
            cur.execute(
                f"INSERT INTO `{self.test_db}`.`{self.tgt_table}` (id, name, amount, status) VALUES (1, 'Partial Alpha', 10.0, 'PARTIAL')"
            )
        self.conn.commit()

        # Without sync -> fails closed
        with self.assertRaises(RuntimeError):
            migrate_table(
                self.conn,
                source_db=self.test_db,
                target_db=self.test_db,
                table_name=self.tgt_table,
                source_table=self.src_table,
                pk_col="id",
                auto_inc=True,
                allow_sync=False,
            )

        # Recovery run with sync -> brings target into exact 100% parity with source
        recovered_cnt = migrate_table(
            self.conn,
            source_db=self.test_db,
            target_db=self.test_db,
            table_name=self.tgt_table,
            source_table=self.src_table,
            pk_col="id",
            auto_inc=True,
            allow_sync=True,
            reconcile_deletes=True,
        )
        self.assertEqual(recovered_cnt, 5)

        src_cnt, src_pks, src_hash = table_digest_and_pks(self.conn, self.test_db, self.src_table, "id", cols)
        tgt_cnt, tgt_pks, tgt_hash = table_digest_and_pks(self.conn, self.test_db, self.tgt_table, "id", cols)
        self.assertEqual(src_hash, tgt_hash)
        self.assertEqual(src_pks, tgt_pks)

    def test_payment_transactions_ledger_metadata_preservation(self):
        """TASK 3: Fixture có dữ liệu payment_transactions khác rỗng (SUCCESS, INITIATED, manual-review)."""
        pay_src = "test_fixture_pay_src"
        pay_tgt = "test_fixture_pay_tgt"

        with self.conn.cursor() as cur:
            cur.execute(f"DROP TABLE IF EXISTS `{self.test_db}`.`{pay_src}`")
            cur.execute(f"DROP TABLE IF EXISTS `{self.test_db}`.`{pay_tgt}`")

            ddl = f"""
            CREATE TABLE `{self.test_db}`.`{pay_src}` (
                `id` varchar(50) NOT NULL,
                `booking_id` varchar(50) NOT NULL,
                `user_id` varchar(191) NOT NULL,
                `amount` decimal(12,2) NOT NULL,
                `vnpay_transaction_no` varchar(100) DEFAULT NULL,
                `vnpay_bank_code` varchar(50) DEFAULT NULL,
                `payment_attempt_id` varchar(100) DEFAULT NULL,
                `status` varchar(20) NOT NULL DEFAULT 'INITIATED',
                `response_code` varchar(10) DEFAULT NULL,
                `ticket_synced` tinyint(1) NOT NULL DEFAULT '0',
                `sync_retry_count` int NOT NULL DEFAULT '0',
                `raw_vnpay_params` json DEFAULT NULL,
                `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (`id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            """
            cur.execute(ddl)
            cur.execute(ddl.replace(pay_src, pay_tgt))

            # Seed 3 payment records: SUCCESS, INITIATED, MANUAL-REVIEW (retry >= 999)
            seed_sql = f"""
            INSERT INTO `{self.test_db}`.`{pay_src}` 
            (id, booking_id, user_id, amount, vnpay_transaction_no, vnpay_bank_code, payment_attempt_id, status, response_code, ticket_synced, sync_retry_count, raw_vnpay_params)
            VALUES
            ('TX_001', 'BK_001', 'user_1', 150000.00, 'VNP_991', 'NCB', 'ATT_01', 'SUCCESS', '00', 1, 0, '{{"vnp_Amount": "15000000", "vnp_ResponseCode": "00"}}'),
            ('TX_002', 'BK_002', 'user_2', 85000.50, NULL, NULL, 'ATT_02', 'INITIATED', NULL, 0, 0, NULL),
            ('TX_003', 'BK_003', 'user_3', 210000.00, 'VNP_993', 'SCB', 'ATT_03', 'FAILED', '24', 0, 999, '{{"vnp_Amount": "21000000", "vnp_ResponseCode": "24"}}')
            """
            cur.execute(seed_sql)
        self.conn.commit()

        try:
            pay_cols = get_columns(self.conn, self.test_db, pay_src)

            # 1. Full copy from clean target
            copied = migrate_table(
                self.conn,
                source_db=self.test_db,
                target_db=self.test_db,
                table_name=pay_tgt,
                source_table=pay_src,
                pk_col="id",
                auto_inc=False,
                allow_sync=False,
            )
            self.assertEqual(copied, 3)

            # 2. Verify SHA-256 and PK digests
            s_cnt, s_pks, s_hash = table_digest_and_pks(self.conn, self.test_db, pay_src, "id", pay_cols)
            t_cnt, t_pks, t_hash = table_digest_and_pks(self.conn, self.test_db, pay_tgt, "id", pay_cols)
            self.assertEqual(s_cnt, t_cnt)
            self.assertEqual(s_pks, t_pks)
            self.assertEqual(s_hash, t_hash)

            # 3. Verify exact metadata preservation
            with self.conn.cursor() as cur:
                # Check manual review record integrity
                cur.execute(f"SELECT * FROM `{self.test_db}`.`{pay_tgt}` WHERE id = 'TX_003'")
                tx3 = cur.fetchone()
                self.assertEqual(tx3["sync_retry_count"], 999)
                self.assertEqual(tx3["status"], "FAILED")
                self.assertEqual(tx3["response_code"], "24")
                self.assertEqual(tx3["ticket_synced"], 0)
                self.assertEqual(float(tx3["amount"]), 210000.00)

                # Check decimal precision on TX_002
                cur.execute(f"SELECT amount, status FROM `{self.test_db}`.`{pay_tgt}` WHERE id = 'TX_002'")
                tx2 = cur.fetchone()
                self.assertEqual(float(tx2["amount"]), 85000.50)
                self.assertEqual(tx2["status"], "INITIATED")

            # 4. Mutate source and run incremental sync
            with self.conn.cursor() as cur:
                # Insert 1 new record
                cur.execute(
                    f"INSERT INTO `{self.test_db}`.`{pay_src}` (id, booking_id, user_id, amount, status, ticket_synced) "
                    f"VALUES ('TX_004', 'BK_004', 'user_4', 90000.00, 'SUCCESS', 1)"
                )
                # Update TX_002 from INITIATED to SUCCESS
                cur.execute(
                    f"UPDATE `{self.test_db}`.`{pay_src}` SET status = 'SUCCESS', ticket_synced = 1 WHERE id = 'TX_002'"
                )
            self.conn.commit()

            # Incremental sync with allow_sync=True
            synced = migrate_table(
                self.conn,
                source_db=self.test_db,
                target_db=self.test_db,
                table_name=pay_tgt,
                source_table=pay_src,
                pk_col="id",
                auto_inc=False,
                allow_sync=True,
                reconcile_deletes=True,
            )
            self.assertEqual(synced, 4)

            # Verify post-sync parity: 100% SHA-256 match
            s_cnt2, s_pks2, s_hash2 = table_digest_and_pks(self.conn, self.test_db, pay_src, "id", pay_cols)
            t_cnt2, t_pks2, t_hash2 = table_digest_and_pks(self.conn, self.test_db, pay_tgt, "id", pay_cols)
            self.assertEqual(s_cnt2, t_cnt2)
            self.assertEqual(s_pks2, t_pks2)
            self.assertEqual(s_pks2, ['TX_001', 'TX_002', 'TX_003', 'TX_004'])
            self.assertEqual(s_hash2, t_hash2)

        finally:
            with self.conn.cursor() as cur:
                cur.execute(f"DROP TABLE IF EXISTS `{self.test_db}`.`{pay_src}`")
                cur.execute(f"DROP TABLE IF EXISTS `{self.test_db}`.`{pay_tgt}`")
            self.conn.commit()

    def test_parent_child_fk_order_and_cascade_safety(self):
        """
        Verify:
        - INSERT parent before child (prevents FK violation)
        - DELETE child before parent (prevents cascade data loss)
        - 100% parity across parent and child tables
        """
        p_src = "test_fixture_parent_src"
        c_src = "test_fixture_child_src"
        p_tgt = "test_fixture_parent_tgt"
        c_tgt = "test_fixture_child_tgt"

        with self.conn.cursor() as cur:
            cur.execute(f"DROP TABLE IF EXISTS `{self.test_db}`.`{c_src}`")
            cur.execute(f"DROP TABLE IF EXISTS `{self.test_db}`.`{p_src}`")
            cur.execute(f"DROP TABLE IF EXISTS `{self.test_db}`.`{c_tgt}`")
            cur.execute(f"DROP TABLE IF EXISTS `{self.test_db}`.`{p_tgt}`")

            # Create parent tables
            p_ddl = f"""
            CREATE TABLE `{self.test_db}`.`{p_src}` (
                `id` varchar(50) NOT NULL,
                `total` decimal(10,2) NOT NULL,
                PRIMARY KEY (`id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            """
            cur.execute(p_ddl)
            cur.execute(p_ddl.replace(p_src, p_tgt))

            # Create child tables with FK and ON DELETE CASCADE
            c_ddl = f"""
            CREATE TABLE `{self.test_db}`.`{c_src}` (
                `id` bigint NOT NULL AUTO_INCREMENT,
                `parent_id` varchar(50) NOT NULL,
                `seat` varchar(10) NOT NULL,
                PRIMARY KEY (`id`),
                CONSTRAINT `fk_{c_src}` FOREIGN KEY (`parent_id`) REFERENCES `{self.test_db}`.`{p_src}` (`id`) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            """
            cur.execute(c_ddl)
            c_ddl_tgt = f"""
            CREATE TABLE `{self.test_db}`.`{c_tgt}` (
                `id` bigint NOT NULL AUTO_INCREMENT,
                `parent_id` varchar(50) NOT NULL,
                `seat` varchar(10) NOT NULL,
                PRIMARY KEY (`id`),
                CONSTRAINT `fk_{c_tgt}` FOREIGN KEY (`parent_id`) REFERENCES `{self.test_db}`.`{p_tgt}` (`id`) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            """
            cur.execute(c_ddl_tgt)

            # Seed parent & child
            cur.execute(f"INSERT INTO `{self.test_db}`.`{p_src}` VALUES ('P1', 100.0), ('P2', 200.0)")
            cur.execute(f"INSERT INTO `{self.test_db}`.`{c_src}` VALUES (1, 'P1', 'A1'), (2, 'P1', 'A2'), (3, 'P2', 'B1')")
        self.conn.commit()

        try:
            # 1. Full copy: Parent first, then child
            migrate_table(self.conn, self.test_db, self.test_db, p_tgt, "id", False, allow_sync=False, source_table=p_src)
            migrate_table(self.conn, self.test_db, self.test_db, c_tgt, "id", True, allow_sync=False, source_table=c_src)

            # 2. Mutate: delete P1 and its seats in source, add P3 with seat C1
            with self.conn.cursor() as cur:
                cur.execute(f"DELETE FROM `{self.test_db}`.`{c_src}` WHERE parent_id = 'P1'")
                cur.execute(f"DELETE FROM `{self.test_db}`.`{p_src}` WHERE id = 'P1'")
                cur.execute(f"INSERT INTO `{self.test_db}`.`{p_src}` VALUES ('P3', 300.0)")
                cur.execute(f"INSERT INTO `{self.test_db}`.`{c_src}` VALUES (4, 'P3', 'C1')")
            self.conn.commit()

            # 3. Two-phase sync: Child-first delete phase, then parent-first upsert phase
            # Delete child seats first
            migrate_table(self.conn, self.test_db, self.test_db, c_tgt, "id", True, allow_sync=True, reconcile_deletes=True, source_table=c_src, phase="delete_only")
            # Delete parent bookings
            migrate_table(self.conn, self.test_db, self.test_db, p_tgt, "id", False, allow_sync=True, reconcile_deletes=True, source_table=p_src, phase="delete_only")

            # Upsert parent bookings first
            migrate_table(self.conn, self.test_db, self.test_db, p_tgt, "id", False, allow_sync=True, reconcile_deletes=False, source_table=p_src, phase="upsert_only")
            # Upsert child seats
            migrate_table(self.conn, self.test_db, self.test_db, c_tgt, "id", True, allow_sync=True, reconcile_deletes=False, source_table=c_src, phase="upsert_only")

            # 4. Verify post-sync parity
            p_cols = get_columns(self.conn, self.test_db, p_src)
            c_cols = get_columns(self.conn, self.test_db, c_src)
            s_p_cnt, _, s_p_hash = table_digest_and_pks(self.conn, self.test_db, p_src, "id", p_cols)
            t_p_cnt, _, t_p_hash = table_digest_and_pks(self.conn, self.test_db, p_tgt, "id", p_cols)
            self.assertEqual(s_p_cnt, t_p_cnt)
            self.assertEqual(s_p_hash, t_p_hash)

            s_c_cnt, _, s_c_hash = table_digest_and_pks(self.conn, self.test_db, c_src, "id", c_cols)
            t_c_cnt, _, t_c_hash = table_digest_and_pks(self.conn, self.test_db, c_tgt, "id", c_cols)
            self.assertEqual(s_c_cnt, t_c_cnt)
            self.assertEqual(s_c_hash, t_c_hash)

        finally:
            with self.conn.cursor() as cur:
                cur.execute(f"DROP TABLE IF EXISTS `{self.test_db}`.`{c_src}`")
                cur.execute(f"DROP TABLE IF EXISTS `{self.test_db}`.`{p_src}`")
                cur.execute(f"DROP TABLE IF EXISTS `{self.test_db}`.`{c_tgt}`")
                cur.execute(f"DROP TABLE IF EXISTS `{self.test_db}`.`{p_tgt}`")
            self.conn.commit()

    def test_reverse_sync_forward_recovery_on_target_writes(self):
        """
        Verify that new customer writes occurring on target isolated databases post-cutover
        can be safely synchronized back to the monolithic database (Forward Recovery Rollback).
        """
        rev_mono = "test_fixture_rev_mono"
        rev_isolated = "test_fixture_rev_isolated"

        with self.conn.cursor() as cur:
            cur.execute(f"DROP TABLE IF EXISTS `{self.test_db}`.`{rev_mono}`")
            cur.execute(f"DROP TABLE IF EXISTS `{self.test_db}`.`{rev_isolated}`")

            ddl = f"""
            CREATE TABLE `{self.test_db}`.`%s` (
                `id` bigint NOT NULL AUTO_INCREMENT,
                `code` varchar(50) NOT NULL,
                `amount` decimal(10,2) NOT NULL,
                `status` varchar(20) NOT NULL,
                PRIMARY KEY (`id`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            """
            cur.execute(ddl % rev_mono)
            cur.execute(ddl % rev_isolated)

            # Pre-cutover state in monolithic DB
            cur.execute(f"INSERT INTO `{self.test_db}`.`{rev_mono}` (id, code, amount, status) VALUES (1, 'TX1', 100.0, 'PAID')")
            # Cutover state in isolated DB
            cur.execute(f"INSERT INTO `{self.test_db}`.`{rev_isolated}` (id, code, amount, status) VALUES (1, 'TX1', 100.0, 'PAID')")
        self.conn.commit()

        try:
            # Post-cutover customer writes occur on isolated database
            with self.conn.cursor() as cur:
                cur.execute(f"INSERT INTO `{self.test_db}`.`{rev_isolated}` (id, code, amount, status) VALUES (2, 'TX2_POST_CUTOVER', 250.0, 'SUCCESS')")
                cur.execute(f"UPDATE `{self.test_db}`.`{rev_isolated}` SET status = 'CANCELLED' WHERE id = 1")
            self.conn.commit()

            # Execute reverse-sync from isolated target back to monolithic
            cols = get_columns(self.conn, self.test_db, rev_isolated)
            migrate_table(
                self.conn,
                source_db=self.test_db,
                target_db=self.test_db,
                table_name=rev_mono,
                pk_col="id",
                auto_inc=True,
                allow_sync=True,
                reconcile_deletes=True,
                source_table=rev_isolated,
            )

            # Verify monolithic now has the post-cutover write and status update
            with self.conn.cursor() as cur:
                cur.execute(f"SELECT * FROM `{self.test_db}`.`{rev_mono}` ORDER BY id ASC")
                mono_rows = cur.fetchall()

            self.assertEqual(len(mono_rows), 2)
            self.assertEqual(mono_rows[0]["status"], "CANCELLED")
            self.assertEqual(mono_rows[1]["code"], "TX2_POST_CUTOVER")
            self.assertEqual(float(mono_rows[1]["amount"]), 250.0)

            # Checksums match between isolated and recovered monolithic
            iso_cnt, _, iso_hash = table_digest_and_pks(self.conn, self.test_db, rev_isolated, "id", cols)
            mono_cnt, _, mono_hash = table_digest_and_pks(self.conn, self.test_db, rev_mono, "id", cols)
            self.assertEqual(iso_cnt, mono_cnt)
            self.assertEqual(iso_hash, mono_hash)
        finally:
            with self.conn.cursor() as cur:
                cur.execute(f"DROP TABLE IF EXISTS `{self.test_db}`.`{rev_mono}`")
                cur.execute(f"DROP TABLE IF EXISTS `{self.test_db}`.`{rev_isolated}`")
            self.conn.commit()


if __name__ == "__main__":
    unittest.main(verbosity=2)
