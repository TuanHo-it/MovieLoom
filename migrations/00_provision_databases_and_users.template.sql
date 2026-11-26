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

-- 2. Least-Privilege Runtime Accounts (DML only on owned DB; zero cross-DB access)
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

FLUSH PRIVILEGES;
