/**
 * db.js — MySQL Database connection and table initialization for Ticket Service
 *
 * Kết nối tới MySQL database (movieloom_db) sử dụng connection pool
 * và tự động tạo bảng, cập nhật schema nếu chưa có.
 */

require('dotenv').config();
const mysql = require('mysql2/promise');

const pool = mysql.createPool({
    host: process.env.DB_HOST || '127.0.0.1',
    port: parseInt(process.env.DB_PORT || '3306', 10),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD !== undefined ? process.env.DB_PASSWORD : '01238780545',
    database: process.env.DB_NAME || 'movieloom_db',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 0,
});

/**
 * Khởi tạo cấu trúc bảng trong cơ sở dữ liệu nếu chưa tồn tại
 */
async function initDatabase() {
    let connection;
    try {
        connection = await pool.getConnection();
        console.log('[DB] Kết nối thành công đến MySQL database: movieloom_db');

        // 1. Tạo bảng bookings
        await connection.query(`
            CREATE TABLE IF NOT EXISTS bookings (
                id VARCHAR(50) PRIMARY KEY COMMENT 'Mã đặt vé duy nhất (ví dụ: BK...)',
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
                status VARCHAR(20) NOT NULL DEFAULT 'CONFIRMED' COMMENT 'PENDING_PAYMENT, CONFIRMED, CANCELLED',
                booked_at DATETIME NOT NULL,
                cancelled_at DATETIME DEFAULT NULL,
                qr_code VARCHAR(100),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_user_id (user_id),
                INDEX idx_showtime_id (showtime_id),
                INDEX idx_status (status)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);
        console.log('[DB] Đã kiểm tra / khởi tạo bảng: bookings');

        // Migration thêm cột thanh toán vào bảng bookings nếu đã tồn tại từ trước
        const [columns] = await connection.query(`
            SELECT COLUMN_NAME FROM information_schema.COLUMNS 
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bookings'
        `);
        const colNames = columns.map(c => c.COLUMN_NAME);

        if (!colNames.includes('payment_method')) {
            await connection.query(`ALTER TABLE bookings ADD COLUMN payment_method VARCHAR(30) DEFAULT 'VNPAY' AFTER total_amount`);
            console.log('[DB MIGRATION] Đã thêm cột payment_method vào bookings');
        }
        if (!colNames.includes('payment_status')) {
            await connection.query(`ALTER TABLE bookings ADD COLUMN payment_status VARCHAR(30) DEFAULT 'UNPAID' AFTER payment_method`);
            console.log('[DB MIGRATION] Đã thêm cột payment_status vào bookings');
        }
        if (!colNames.includes('payment_transaction_no')) {
            await connection.query(`ALTER TABLE bookings ADD COLUMN payment_transaction_no VARCHAR(100) DEFAULT NULL AFTER payment_status`);
            console.log('[DB MIGRATION] Đã thêm cột payment_transaction_no vào bookings');
        }
        if (!colNames.includes('payment_bank_code')) {
            await connection.query(`ALTER TABLE bookings ADD COLUMN payment_bank_code VARCHAR(50) DEFAULT NULL AFTER payment_transaction_no`);
            console.log('[DB MIGRATION] Đã thêm cột payment_bank_code vào bookings');
        }
        if (!colNames.includes('payment_time')) {
            await connection.query(`ALTER TABLE bookings ADD COLUMN payment_time DATETIME DEFAULT NULL AFTER payment_bank_code`);
            console.log('[DB MIGRATION] Đã thêm cột payment_time vào bookings');
        }

        // 2. Tạo bảng booking_seats (chi tiết ghế để tra cứu và chống đặt trùng)
        await connection.query(`
            CREATE TABLE IF NOT EXISTS booking_seats (
                id BIGINT AUTO_INCREMENT PRIMARY KEY,
                booking_id VARCHAR(50) NOT NULL,
                showtime_id VARCHAR(191) NOT NULL,
                seat_code VARCHAR(10) NOT NULL,
                seat_type VARCHAR(30) DEFAULT 'STANDARD',
                price DECIMAL(12, 2) NOT NULL,
                status VARCHAR(20) NOT NULL DEFAULT 'CONFIRMED',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_showtime_status (showtime_id, status),
                INDEX idx_booking_id (booking_id),
                CONSTRAINT fk_booking_seats_booking FOREIGN KEY (booking_id) 
                    REFERENCES bookings(id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);
        console.log('[DB] Đã kiểm tra / khởi tạo bảng: booking_seats');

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
