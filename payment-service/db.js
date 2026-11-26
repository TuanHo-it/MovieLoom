/**
 * db.js — MySQL Database connection and table initialization for Payment Service
 *
 * Owns table: payment_transactions
 */

const mysql = require('mysql2/promise');
const { DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME, DB_SSL, DB_SSL_REJECT_UNAUTHORIZED, NODE_ENV } = require('./config/env');

if (NODE_ENV === 'test' && (DB_NAME === 'movieloom_db' || DB_NAME === 'movieloom_payment_db')) {
    throw new Error(`[SECURITY FATAL] Tuyệt đối không được kết nối đến ${DB_NAME} trong môi trường kiểm thử!`);
}

const pool = mysql.createPool({
    host: DB_HOST,
    port: DB_PORT,
    user: DB_USER,
    password: DB_PASSWORD,
    database: DB_NAME,
    ...(DB_SSL ? { ssl: { rejectUnauthorized: DB_SSL_REJECT_UNAUTHORIZED } } : {}),
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 0,
});

async function initDatabase() {
    let connection;
    try {
        connection = await pool.getConnection();
        console.log(`[PAYMENT DB] Kết nối thành công đến MySQL database: ${DB_NAME} (Môi trường: ${NODE_ENV})`);

        const shouldAutoInit = NODE_ENV === 'test' || process.env.DB_AUTO_INIT === 'true';
        if (!shouldAutoInit) {
            // Schema được quản lý bằng versioned migrations; tài khoản runtime chỉ có quyền DML.
            await connection.query('SELECT 1 FROM payment_transactions LIMIT 1');
            console.log(`[PAYMENT DB] Đã xác thực schema payment_transactions trên ${DB_NAME} (validate mode)`);
            return true;
        }

        // Tạo bảng payment_transactions
        await connection.query(`
            CREATE TABLE IF NOT EXISTS payment_transactions (
                id VARCHAR(50) PRIMARY KEY COMMENT 'Mã giao dịch nội bộ (UUID hoặc PK)',
                booking_id VARCHAR(50) NOT NULL COMMENT 'Mã đơn vé từ Ticket Service',
                user_id VARCHAR(191) NOT NULL COMMENT 'Người thanh toán',
                amount DECIMAL(12, 2) NOT NULL COMMENT 'Số tiền thanh toán',
                payment_method VARCHAR(30) DEFAULT 'VNPAY',
                payment_transaction_no VARCHAR(100) DEFAULT NULL COMMENT 'Mã giao dịch từ VNPay (vnp_TransactionNo)',
                payment_bank_code VARCHAR(50) DEFAULT NULL COMMENT 'Mã ngân hàng (NCB, VCB...)',
                pay_date VARCHAR(20) DEFAULT NULL COMMENT 'Thời gian thanh toán YYYYMMDDHHmmss',
                order_info TEXT COMMENT 'Nội dung thanh toán',
                status VARCHAR(30) NOT NULL DEFAULT 'INITIATED' COMMENT 'INITIATED, SUCCESS, FAILED, PENDING',
                response_code VARCHAR(10) DEFAULT NULL COMMENT 'Mã phản hồi VNPay',
                transaction_status VARCHAR(10) DEFAULT NULL COMMENT 'Mã trạng thái giao dịch VNPay',
                raw_vnpay_params JSON DEFAULT NULL COMMENT 'Toàn bộ params từ VNPay',
                ticket_synced BOOLEAN DEFAULT FALSE COMMENT 'Đã đồng bộ sang Ticket Service chưa',
                sync_retry_count INT DEFAULT 0 COMMENT 'Số lần retry đồng bộ',
                last_sync_error TEXT DEFAULT NULL COMMENT 'Lỗi đồng bộ gần nhất',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY uq_payment_txn (payment_transaction_no),
                INDEX idx_booking_id (booking_id),
                INDEX idx_user_id (user_id),
                INDEX idx_status (status),
                INDEX idx_sync (ticket_synced, status)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        return true;
    } catch (error) {
        console.error('[PAYMENT DB ERROR] Lỗi khởi tạo cơ sở dữ liệu:', error.message);
        throw error;
    } finally {
        if (connection) connection.release();
    }
}

module.exports = {
    pool,
    initDatabase,
};
