-- ==============================================================================
-- Ticket Service (ticket-service) — V1 Schema
-- Target database: movieloom_ticket_db / movieloom_ticket_test_db
-- ==============================================================================

CREATE TABLE IF NOT EXISTS `bookings` (
  `id` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'Mã đặt vé duy nhất',
  `user_id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'Email hoặc userId của người đặt',
  `movie_id` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'ID của phim',
  `movie_title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `movie_poster` text COLLATE utf8mb4_unicode_ci,
  `showtime_id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'ID suất chiếu',
  `cinema_id` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `cinema_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `hall_name` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `hall_type` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `booking_date` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'Ngày chiếu YYYY-MM-DD',
  `start_time` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `end_time` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `seats` json NOT NULL COMMENT 'Danh sách thông tin ghế đặt [{code, type, price}]',
  `total_amount` decimal(12,2) NOT NULL,
  `payment_method` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT 'VNPAY' COMMENT 'Phương thức thanh toán',
  `payment_status` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT 'UNPAID' COMMENT 'UNPAID, PAID, FAILED',
  `payment_transaction_no` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Mã giao dịch từ cổng thanh toán',
  `payment_bank_code` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Mã ngân hàng (NCB, VCB...)',
  `payment_time` datetime DEFAULT NULL COMMENT 'Thời gian thanh toán',
  `status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'PENDING_PAYMENT' COMMENT 'PENDING_PAYMENT, CONFIRMED, CANCELLED',
  `booked_at` datetime NOT NULL,
  `cancelled_at` datetime DEFAULT NULL,
  `qr_code` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user_id` (`user_id`),
  KEY `idx_showtime_id` (`showtime_id`),
  KEY `idx_status` (`status`),
  KEY `idx_payment_txn` (`payment_transaction_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `booking_seats` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `booking_id` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `showtime_id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL,
  `seat_code` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `seat_type` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT 'STANDARD',
  `price` decimal(12,2) NOT NULL,
  `status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'PENDING_PAYMENT',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_showtime_status` (`showtime_id`,`status`),
  KEY `idx_showtime_seat_status` (`showtime_id`,`seat_code`,`status`),
  KEY `idx_booking_id` (`booking_id`),
  CONSTRAINT `fk_booking_seats_booking` FOREIGN KEY (`booking_id`) REFERENCES `bookings` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
