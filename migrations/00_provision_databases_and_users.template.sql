-- ==============================================================================
-- MovieLoom R4.DB-2: Provision Logical Databases & Least-Privilege Accounts
-- Template script (replace <PLACEHOLDER_PASSWORD> via environment/secrets;
-- NEVER commit real passwords to source control).
-- ==============================================================================

-- 1. Production / Staging Target Databases
CREATE DATABASE IF NOT EXISTS `movieloom_identity_db`
  CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE DATABASE IF NOT EXISTS `movieloom_movie_db`
  CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE DATABASE IF NOT EXISTS `movieloom_interaction_db`
  CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE DATABASE IF NOT EXISTS `movieloom_ticket_db`
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS `movieloom_payment_db`
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- 2. Isolated Test Databases
CREATE DATABASE IF NOT EXISTS `movieloom_identity_test_db`
  CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE DATABASE IF NOT EXISTS `movieloom_movie_test_db`
  CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE DATABASE IF NOT EXISTS `movieloom_interaction_test_db`
  CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE DATABASE IF NOT EXISTS `movieloom_ticket_test_db`
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS `movieloom_payment_test_db`
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- 3. Dedicated Schema Migrator Account (DDL + Backfill only; NOT used by runtime apps)
CREATE USER IF NOT EXISTS 'ml_migrator'@'%' IDENTIFIED BY '<MIGRATOR_PASSWORD>';
GRANT SELECT ON `movieloom_db`.* TO 'ml_migrator'@'%';
GRANT ALL PRIVILEGES ON `movieloom_identity_db`.* TO 'ml_migrator'@'%';
GRANT ALL PRIVILEGES ON `movieloom_movie_db`.* TO 'ml_migrator'@'%';
GRANT ALL PRIVILEGES ON `movieloom_interaction_db`.* TO 'ml_migrator'@'%';
GRANT ALL PRIVILEGES ON `movieloom_ticket_db`.* TO 'ml_migrator'@'%';
GRANT ALL PRIVILEGES ON `movieloom_payment_db`.* TO 'ml_migrator'@'%';
GRANT ALL PRIVILEGES ON `movieloom_identity_test_db`.* TO 'ml_migrator'@'%';
GRANT ALL PRIVILEGES ON `movieloom_movie_test_db`.* TO 'ml_migrator'@'%';
GRANT ALL PRIVILEGES ON `movieloom_interaction_test_db`.* TO 'ml_migrator'@'%';
GRANT ALL PRIVILEGES ON `movieloom_ticket_test_db`.* TO 'ml_migrator'@'%';
GRANT ALL PRIVILEGES ON `movieloom_payment_test_db`.* TO 'ml_migrator'@'%';

-- 4. Least-Privilege Runtime Accounts (DML only on owned DB; zero cross-DB access)
CREATE USER IF NOT EXISTS 'ml_identity'@'%' IDENTIFIED BY '<IDENTITY_DB_PASS>';
GRANT SELECT, INSERT, UPDATE, DELETE ON `movieloom_identity_db`.* TO 'ml_identity'@'%';

CREATE USER IF NOT EXISTS 'ml_movie'@'%' IDENTIFIED BY '<MOVIE_DB_PASS>';
GRANT SELECT, INSERT, UPDATE, DELETE ON `movieloom_movie_db`.* TO 'ml_movie'@'%';

CREATE USER IF NOT EXISTS 'ml_interaction'@'%' IDENTIFIED BY '<INTERACTION_DB_PASS>';
GRANT SELECT, INSERT, UPDATE, DELETE ON `movieloom_interaction_db`.* TO 'ml_interaction'@'%';

CREATE USER IF NOT EXISTS 'ml_ticket'@'%' IDENTIFIED BY '<TICKET_DB_PASS>';
GRANT SELECT, INSERT, UPDATE, DELETE ON `movieloom_ticket_db`.* TO 'ml_ticket'@'%';

CREATE USER IF NOT EXISTS 'ml_payment'@'%' IDENTIFIED BY '<PAYMENT_DB_PASS>';
GRANT SELECT, INSERT, UPDATE, DELETE ON `movieloom_payment_db`.* TO 'ml_payment'@'%';

-- 5. Least-Privilege Test Accounts (Scoped strictly to own *_test_db)
CREATE USER IF NOT EXISTS 'ml_ticket_test'@'%' IDENTIFIED BY '<TICKET_TEST_DB_PASS>';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, INDEX, ALTER ON `movieloom_ticket_test_db`.* TO 'ml_ticket_test'@'%';

CREATE USER IF NOT EXISTS 'ml_payment_test'@'%' IDENTIFIED BY '<PAYMENT_TEST_DB_PASS>';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, INDEX, ALTER ON `movieloom_payment_test_db`.* TO 'ml_payment_test'@'%';

FLUSH PRIVILEGES;
