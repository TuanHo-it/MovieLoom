/**
 * db.js - MySQL Database connection and table initialization for Ticket Service
 *
 * Ket noi toi MySQL database su dung connection pool.
 * Dam bao co lap database kiem thu va an toan schema.
 */

const mysql = require('mysql2/promise');
const { DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME, DB_SSL, DB_SSL_REJECT_UNAUTHORIZED, NODE_ENV } = require('./config/env');

// Kiem tra phong ngua loi ghi nham vao production/development database khi chay test
if (NODE_ENV === 'test' && (DB_NAME === 'movieloom_db' || DB_NAME === 'movieloom_ticket_db')) {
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

/**
 * Khoi tao cau truc bang trong co so du lieu neu chua ton tai
 */
async function initDatabase() {
    let connection;
    try {
        connection = await pool.getConnection();
        console.log(`[DB] Kết nối thành công đến MySQL database: ${DB_NAME} (Môi trường: ${NODE_ENV})`);

        const shouldAutoInit = NODE_ENV === 'test' || process.env.DB_AUTO_INIT === 'true';
        if (!shouldAutoInit) {
            // Schema duoc quan ly bang versioned migrations; tai khoan runtime chi co quyen DML.
            await connection.query('SELECT 1 FROM bookings LIMIT 1');
            await connection.query('SELECT 1 FROM booking_seats LIMIT 1');
            console.log(`[DB] Đã xác thực schema bookings & booking_seats trên ${DB_NAME} (validate mode)`);
            return true;
        }

        // 1. Tao bang bookings
        await connection.query(`
            CREATE TABLE IF NOT EXISTS bookings (
                id VARCHAR(50) PRIMARY KEY COMMENT 'Mã đặt vé duy nhất',
                user_id VARCHAR(191) NOT NULL COMMENT 'Email hoặc userId của người đặt',
                movie_id VARCHAR(50) NOT NULL COMMENT 'ID của phim',
                movie_title VARCHAR(255) NOT NULL,
                movie_poster TEXT,
                showtime_id VARCHAR(191) NOT NULL COMMENT 'ID suất chiếu',
                cinema_id VARCHAR(100) NOT NULL,
                cinema_name VARCHAR(255) NOT NULL,
                hall_name VARCHAR(100),
                hall_type VARCHAR(50),
                booking_date VARCHAR(20) NOT NULL COMMENT 'Ngày chiếu YYYY-MM-DD',
                start_time VARCHAR(20) NOT NULL,
                end_time VARCHAR(20),
                seats JSON NOT NULL COMMENT 'Danh sách thông tin ghế đặt [{code, type, price}]',
                total_amount DECIMAL(12, 2) NOT NULL,
                payment_method VARCHAR(30) DEFAULT 'VNPAY' COMMENT 'Phương thức thanh toán',
                payment_status VARCHAR(30) DEFAULT 'UNPAID' COMMENT 'UNPAID, PAID, FAILED',
                payment_transaction_no VARCHAR(100) DEFAULT NULL COMMENT 'Mã giao dịch từ cổng thanh toán',
                payment_bank_code VARCHAR(50) DEFAULT NULL COMMENT 'Mã ngân hàng (NCB, VCB...)',
                payment_time DATETIME DEFAULT NULL COMMENT 'Thời gian thanh toán',
                status VARCHAR(20) NOT NULL DEFAULT 'PENDING_PAYMENT' COMMENT 'PENDING_PAYMENT, CONFIRMED, CANCELLED',
                booked_at DATETIME NOT NULL,
                cancelled_at DATETIME DEFAULT NULL,
                qr_code VARCHAR(100),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_user_id (user_id),
                INDEX idx_showtime_id (showtime_id),
                INDEX idx_status (status),
                INDEX idx_payment_txn (payment_transaction_no)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        // 2. Tao bang booking_seats (chi tiet ghe de tra cuu va chong dat trung)
        await connection.query(`
            CREATE TABLE IF NOT EXISTS booking_seats (
                id BIGINT AUTO_INCREMENT PRIMARY KEY,
                booking_id VARCHAR(50) NOT NULL,
                showtime_id VARCHAR(191) NOT NULL,
                seat_code VARCHAR(10) NOT NULL,
                seat_type VARCHAR(30) DEFAULT 'STANDARD',
                price DECIMAL(12, 2) NOT NULL,
                status VARCHAR(20) NOT NULL DEFAULT 'PENDING_PAYMENT',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_showtime_status (showtime_id, status),
                INDEX idx_showtime_seat_status (showtime_id, seat_code, status),
                INDEX idx_booking_id (booking_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        return true;
    } catch (error) {
        console.error('[DB ERROR] Lỗi khởi tạo cơ sở dữ liệu:', error.message);
        throw error;
    } finally {
        if (connection) connection.release();
    }
}

module.exports = {
    pool,
    initDatabase,
};
