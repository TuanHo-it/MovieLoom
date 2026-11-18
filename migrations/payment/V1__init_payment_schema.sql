-- ==============================================================================
-- Payment Service (payment-service) — V1 Schema
-- Target database: movieloom_payment_db / movieloom_payment_test_db
-- ==============================================================================

CREATE TABLE IF NOT EXISTS `payment_transactions` (
  `id` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'Mã giao dịch nội bộ (UUID hoặc PK)',
  `booking_id` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'Mã đơn vé từ Ticket Service',
  `user_id` varchar(191) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'Người thanh toán',
  `amount` decimal(12,2) NOT NULL COMMENT 'Số tiền thanh toán',
  `payment_method` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT 'VNPAY',
  `payment_transaction_no` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Mã giao dịch từ VNPay (vnp_TransactionNo)',
  `payment_bank_code` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Mã ngân hàng (NCB, VCB...)',
  `pay_date` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Thời gian thanh toán YYYYMMDDHHmmss',
  `order_info` text COLLATE utf8mb4_unicode_ci COMMENT 'Nội dung thanh toán',
  `status` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'INITIATED' COMMENT 'INITIATED, SUCCESS, FAILED, PENDING',
  `response_code` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Mã phản hồi VNPay',
  `transaction_status` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'Mã trạng thái giao dịch VNPay',
  `raw_vnpay_params` json DEFAULT NULL COMMENT 'Toàn bộ params từ VNPay',
  `ticket_synced` tinyint(1) DEFAULT '0' COMMENT 'Đã đồng bộ sang Ticket Service chưa',
  `sync_retry_count` int DEFAULT '0' COMMENT 'Số lần retry đồng bộ',
  `last_sync_error` text COLLATE utf8mb4_unicode_ci COMMENT 'Lỗi đồng bộ gần nhất',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_payment_txn` (`payment_transaction_no`),
  KEY `idx_booking_id` (`booking_id`),
  KEY `idx_user_id` (`user_id`),
  KEY `idx_status` (`status`),
  KEY `idx_sync` (`ticket_synced`,`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
