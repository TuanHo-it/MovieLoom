/**
 * routes/payments.js — Router quản lý thanh toán VNPay Sandbox
 */

const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { buildPaymentUrl, verifyReturnUrl } = require('../utils/vnpay');

/**
 * Chuyển đổi dữ liệu từ cột MySQL snake_case sang camelCase
 */
function mapBookingRow(row) {
    if (!row) return null;
    let seats = [];
    if (typeof row.seats === 'string') {
        try {
            seats = JSON.parse(row.seats);
        } catch (e) {
            seats = [];
        }
    } else if (Array.isArray(row.seats)) {
        seats = row.seats;
    }

    return {
        id: row.id,
        userId: row.user_id,
        movieId: row.movie_id,
        movieTitle: row.movie_title,
        moviePoster: row.movie_poster,
        showtimeId: row.showtime_id,
        cinemaId: row.cinema_id,
        cinemaName: row.cinema_name,
        hallName: row.hall_name,
        hallType: row.hall_type,
        date: row.booking_date,
        startTime: row.start_time,
        endTime: row.end_time,
        seats,
        totalAmount: Number(row.total_amount),
        paymentMethod: row.payment_method || 'VNPAY',
        paymentStatus: row.payment_status || 'UNPAID',
        paymentTransactionNo: row.payment_transaction_no,
        paymentBankCode: row.payment_bank_code,
        paymentTime: row.payment_time ? new Date(row.payment_time).toISOString() : null,
        status: row.status,
        bookedAt: row.booked_at ? new Date(row.booked_at).toISOString() : null,
        cancelledAt: row.cancelled_at ? new Date(row.cancelled_at).toISOString() : null,
        qrCode: row.qr_code,
    };
}

/**
 * POST /payments/create-url
 * Tạo URL thanh toán VNPay Sandbox cho một đơn vé đã tồn tại
 * Body: { bookingId, returnUrl, bankCode }
 */
router.post('/create-url', async (req, res) => {
    const { bookingId, returnUrl, bankCode } = req.body;

    if (!bookingId) {
        return res.status(400).json({ error: 'Thiếu bookingId' });
    }

    try {
        const [rows] = await pool.query('SELECT * FROM bookings WHERE id = ?', [bookingId]);
        if (rows.length === 0) {
            return res.status(404).json({ error: 'Không tìm thấy vé trong hệ thống' });
        }

        const booking = rows[0];

        // Lấy client IP
        const clientIp =
            req.headers['x-forwarded-for'] ||
            req.connection.remoteAddress ||
            req.socket.remoteAddress ||
            '127.0.0.1';

        const paymentUrl = buildPaymentUrl({
            bookingId: booking.id,
            totalAmount: booking.total_amount,
            movieTitle: booking.movie_title,
            ipAddr: typeof clientIp === 'string' ? clientIp.split(',')[0].trim() : '127.0.0.1',
            returnUrl,
            bankCode,
        });

        return res.json({
            success: true,
            bookingId: booking.id,
            totalAmount: booking.total_amount,
            paymentUrl,
        });
    } catch (err) {
        console.error('[VNPAY CREATE URL ERROR]', err);
        return res.status(500).json({ error: 'Lỗi khi tạo URL thanh toán: ' + err.message });
    }
});

/**
 * GET /payments/vnpay-return
 * Tiếp nhận callback từ cổng VNPay Sandbox khi người dùng hoàn tất / hủy thanh toán
 * Xác thực chữ ký số HMAC-SHA512 và cập nhật trạng thái trong MySQL
 */
router.get('/vnpay-return', async (req, res) => {
    const queryParams = req.query;
    console.log('[VNPAY RETURN CALLBACK]', queryParams);

    const bookingId = queryParams.vnp_TxnRef;
    if (!bookingId) {
        return res.status(400).json({
            success: false,
            error: 'Thiếu mã đơn hàng vnp_TxnRef trong tham số phản hồi của VNPay',
        });
    }

    try {
        // 1. Xác thực tính toàn vẹn của chữ ký số (Checksum)
        const verifyResult = verifyReturnUrl(queryParams);
        console.log('[VNPAY VERIFY RESULT]', verifyResult);

        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();

            const [rows] = await conn.query('SELECT * FROM bookings WHERE id = ? FOR UPDATE', [bookingId]);
            if (rows.length === 0) {
                await conn.rollback();
                return res.status(404).json({ success: false, error: 'Không tìm thấy đơn vé: ' + bookingId });
            }

            const currentBooking = rows[0];

            if (verifyResult.isSuccess) {
                // 2A. Giao dịch THÀNH CÔNG (vnp_ResponseCode == '00')
                const paymentTime = new Date();
                await conn.query(
                    `UPDATE bookings 
                     SET status = 'CONFIRMED', 
                         payment_status = 'PAID', 
                         payment_transaction_no = ?, 
                         payment_bank_code = ?, 
                         payment_time = ? 
                     WHERE id = ?`,
                    [
                        queryParams.vnp_TransactionNo || null,
                        queryParams.vnp_BankCode || null,
                        paymentTime,
                        bookingId,
                    ]
                );

                // Cập nhật trạng thái ghế sang CONFIRMED
                await conn.query(
                    `UPDATE booking_seats SET status = 'CONFIRMED' WHERE booking_id = ?`,
                    [bookingId]
                );

                await conn.commit();

                // Lấy đơn vé mới nhất
                const [updatedRows] = await pool.query('SELECT * FROM bookings WHERE id = ?', [bookingId]);
                const updatedBooking = mapBookingRow(updatedRows[0]);

                return res.json({
                    success: true,
                    isVerified: verifyResult.isVerified,
                    isSuccess: true,
                    message: 'Thanh toán vé xem phim thành công!',
                    booking: updatedBooking,
                    transaction: {
                        transactionNo: queryParams.vnp_TransactionNo,
                        bankCode: queryParams.vnp_BankCode,
                        amount: Number(queryParams.vnp_Amount) / 100,
                        payDate: queryParams.vnp_PayDate,
                        orderInfo: queryParams.vnp_OrderInfo,
                    },
                });
            } else {
                // 2B. Giao dịch THẤT BẠI HOẶC BỊ HỦY
                const cancelledAt = new Date();
                await conn.query(
                    `UPDATE bookings 
                     SET status = 'CANCELLED', 
                         payment_status = 'FAILED', 
                         cancelled_at = ? 
                     WHERE id = ?`,
                    [cancelledAt, bookingId]
                );

                // GIẢI PHÓNG GHẾ để khách hàng khác có thể đặt
                await conn.query(
                    `UPDATE booking_seats SET status = 'CANCELLED' WHERE booking_id = ?`,
                    [bookingId]
                );

                await conn.commit();

                return res.json({
                    success: false,
                    isVerified: verifyResult.isVerified,
                    isSuccess: false,
                    error: verifyResult.message || 'Giao dịch thanh toán không thành công hoặc đã bị hủy.',
                    bookingId,
                    movieId: currentBooking.movie_id,
                    movieTitle: currentBooking.movie_title,
                    booking: mapBookingRow({
                        ...currentBooking,
                        status: 'CANCELLED',
                        payment_status: 'FAILED',
                        cancelled_at: cancelledAt,
                    }),
                    responseCode: queryParams.vnp_ResponseCode,
                });
            }
        } catch (txErr) {
            await conn.rollback();
            throw txErr;
        } finally {
            conn.release();
        }
    } catch (err) {
        console.error('[VNPAY RETURN ERROR]', err);
        return res.status(500).json({
            success: false,
            error: 'Lỗi máy chủ khi xử lý kết quả thanh toán: ' + err.message,
        });
    }
});

module.exports = router;
