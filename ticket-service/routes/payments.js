/**
 * routes/payments.js — Router Quản lý Thanh toán VNPay Sandbox
 * Tuân thủ chuẩn VNPay v2.1.0, đối soát số tiền chính xác, Transaction Uniqueness và phân định Return/IPN
 */

const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { buildPaymentUrl, verifyReturnUrl } = require('../utils/vnpay');
const { requireAuth } = require('../middleware/auth');
const { VNPAY_TMN_CODE } = require('../config/env');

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
 */
router.post('/create-url', requireAuth, async (req, res) => {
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

        // Kiểm tra quyền sở hữu đơn vé
        const isOwner = (booking.user_id === req.user.id || booking.user_id === req.user.email);
        if (!isOwner && req.user.role !== 'ADMIN') {
            return res.status(403).json({ error: 'Bạn không có quyền thanh toán cho đơn vé này' });
        }

        if (booking.status === 'CANCELLED') {
            return res.status(400).json({ error: 'Đơn vé đã bị hủy, không thể tạo link thanh toán' });
        }

        if (booking.payment_status === 'PAID' || booking.status === 'CONFIRMED') {
            return res.status(400).json({ error: 'Đơn vé đã được thanh toán trước đó' });
        }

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
        console.error('[VNPAY CREATE URL ERROR]', err.message);
        return res.status(500).json({ error: 'Lỗi hệ thống khi tạo URL thanh toán' });
    }
});

/**
 * GET /payments/vnpay-return
 * Tiếp nhận callback từ cổng VNPay Sandbox khi trình duyệt người dùng quay lại
 * Xử lý an toàn: Chữ ký không hợp lệ bị từ chối ngay, không hủy vé hay giải phóng ghế
 */
router.get('/vnpay-return', async (req, res) => {
    const queryParams = req.query;

    const bookingId = queryParams.vnp_TxnRef;
    if (!bookingId) {
        return res.status(400).json({
            success: false,
            error: 'Thiếu mã đơn hàng vnp_TxnRef trong tham số phản hồi của VNPay',
        });
    }

    try {
        // 1. Xác thực tính toàn vẹn của chữ ký số (Checksum HMAC-SHA512)
        const verifyResult = verifyReturnUrl(queryParams);

        if (!verifyResult.isVerified) {
            console.warn('[VNPAY SECURITY ALERT] Chữ ký không hợp lệ từ return callback');
            return res.status(400).json({
                success: false,
                isVerified: false,
                isSuccess: false,
                error: verifyResult.message || 'Chữ ký giao dịch không hợp lệ (Invalid Checksum). Yêu cầu bị từ chối.',
            });
        }

        const conn = await pool.getConnection();
        let inTransaction = false;

        try {
            await conn.beginTransaction();
            inTransaction = true;

            const [rows] = await conn.query('SELECT * FROM bookings WHERE id = ? FOR UPDATE', [bookingId]);
            if (rows.length === 0) {
                await conn.rollback();
                inTransaction = false;
                return res.status(404).json({ success: false, error: 'Không tìm thấy đơn vé: ' + bookingId });
            }

            const currentBooking = rows[0];

            // 2. Đối soát số tiền thanh toán chính xác tuyệt đối (không làm tròn số)
            const expectedVnpAmount = String(Math.round(Number(currentBooking.total_amount)) * 100);
            if (String(queryParams.vnp_Amount) !== expectedVnpAmount) {
                await conn.rollback();
                inTransaction = false;
                console.warn(`[VNPAY AMOUNT MISMATCH] Đơn ${bookingId}: Cổng gửi ${queryParams.vnp_Amount} != Kỳ vọng ${expectedVnpAmount}`);
                return res.status(400).json({
                    success: false,
                    isVerified: true,
                    isSuccess: false,
                    error: 'Số tiền thanh toán không khớp với giá trị đơn vé',
                });
            }

            // 3. Kiểm tra Idempotency & Bảo vệ đơn vé đã thanh toán (Tránh xử lý lặp khi đã PAID)
            if (currentBooking.payment_status === 'PAID') {
                await conn.rollback();
                inTransaction = false;
                return res.json({
                    success: true,
                    isVerified: true,
                    isSuccess: true,
                    message: 'Đơn vé đã được xác nhận thanh toán trước đó.',
                    booking: mapBookingRow(currentBooking),
                    transaction: {
                        transactionNo: queryParams.vnp_TransactionNo || currentBooking.payment_transaction_no,
                        bankCode: queryParams.vnp_BankCode || currentBooking.payment_bank_code,
                        amount: Number(currentBooking.total_amount),
                        payDate: queryParams.vnp_PayDate,
                        orderInfo: queryParams.vnp_OrderInfo,
                    },
                });
            }

            // 4. Kiểm tra tính duy nhất của mã giao dịch (Payment Transaction Uniqueness)
            if (queryParams.vnp_TransactionNo && queryParams.vnp_TransactionNo !== '0') {
                const [dupTxnRows] = await conn.query(
                    'SELECT id FROM bookings WHERE payment_transaction_no = ? AND id != ?',
                    [queryParams.vnp_TransactionNo, bookingId]
                );
                if (dupTxnRows.length > 0) {
                    await conn.rollback();
                    inTransaction = false;
                    console.warn(`[VNPAY DUPLICATE TXN] Mã giao dịch ${queryParams.vnp_TransactionNo} đã dùng cho đơn ${dupTxnRows[0].id}`);
                    return res.status(400).json({
                        success: false,
                        isVerified: true,
                        isSuccess: false,
                        error: 'Mã giao dịch thanh toán đã được sử dụng cho một đơn vé khác!',
                    });
                }
            }

            // Nếu đơn vé đã bị hủy trước đó, không tự ý khôi phục thành PAID
            if (currentBooking.status === 'CANCELLED') {
                await conn.rollback();
                inTransaction = false;
                return res.status(400).json({
                    success: false,
                    isVerified: true,
                    isSuccess: false,
                    error: 'Đơn vé đã bị hủy trước đó. Không thể hoàn tất thanh toán.',
                });
            }

            // 5. Xử lý kết quả giao dịch theo phân định trạng thái VNPay chuẩn v2.1.0 (High Fix D)
            if (verifyResult.isSuccess) {
                // 5A. Giao dịch THÀNH CÔNG (cả ResponseCode == '00' và TransactionStatus == '00')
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
                inTransaction = false;

                const [updatedRows] = await pool.query('SELECT * FROM bookings WHERE id = ?', [bookingId]);
                const updatedBooking = mapBookingRow(updatedRows[0]);

                return res.json({
                    success: true,
                    isVerified: true,
                    isSuccess: true,
                    message: 'Thanh toán vé xem phim thành công!',
                    booking: updatedBooking,
                    transaction: {
                        transactionNo: queryParams.vnp_TransactionNo,
                        bankCode: queryParams.vnp_BankCode,
                        amount: Number(currentBooking.total_amount),
                        payDate: queryParams.vnp_PayDate,
                        orderInfo: queryParams.vnp_OrderInfo,
                    },
                });
            } else if (verifyResult.isFinalFailure) {
                // Bảo vệ: Tuyệt đối không hủy đơn vé nếu đã được ghi nhận PAID trước đó
                if (currentBooking.payment_status === 'PAID') {
                    await conn.rollback();
                    inTransaction = false;
                    return res.json({
                        success: true,
                        isVerified: true,
                        isSuccess: true,
                        message: 'Đơn vé đã được thanh toán thành công (PAID). Bỏ qua callback thất bại đến muộn.',
                        booking: mapBookingRow(currentBooking),
                    });
                }

                // 5B. Giao dịch THẤT BẠI CUỐI CÙNG HOẶC KHÁCH HÀNG CHỦ ĐỘNG HỦY (ResponseCode = '24')
                const cancelledAt = new Date();
                await conn.query(
                    `UPDATE bookings
                     SET status = 'CANCELLED',
                         payment_status = 'FAILED',
                         cancelled_at = ?
                     WHERE id = ?`,
                    [cancelledAt, bookingId]
                );

                // GIẢI PHÓNG GHẾ vì giao dịch đã thất bại dứt khoát
                await conn.query(
                    `UPDATE booking_seats SET status = 'CANCELLED' WHERE booking_id = ?`,
                    [bookingId]
                );

                await conn.commit();
                inTransaction = false;

                return res.json({
                    success: false,
                    isVerified: true,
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
            } else {
                // 5C. Giao dịch CHƯA HOÀN TẤT, ĐANG XỬ LÝ HOẶC NGHI VẤN: TUYỆT ĐỐI KHÔNG HỦY VÉ, KHÔNG GIẢI PHÓNG GHẾ
                await conn.rollback();
                inTransaction = false;
                return res.json({
                    success: false,
                    isVerified: true,
                    isSuccess: false,
                    error: verifyResult.message || 'Giao dịch chưa hoàn tất hoặc đang được ngân hàng đối soát.',
                    bookingId,
                    booking: mapBookingRow(currentBooking),
                    responseCode: queryParams.vnp_ResponseCode,
                });
            }
        } catch (txErr) {
            if (inTransaction) {
                try { await conn.rollback(); } catch (ignored) {}
            }
            throw txErr;
        } finally {
            conn.release(); // Giải phóng kết nối an toàn duy nhất
        }
    } catch (err) {
        console.error('[VNPAY RETURN ERROR]', err.message);
        return res.status(500).json({
            success: false,
            error: 'Lỗi hệ thống khi xử lý kết quả thanh toán',
        });
    }
});

/**
 * GET /payments/vnpay-ipn
 * Webhook Server-to-Server từ cổng thanh toán VNPay
 * Phản hồi JSON theo chuẩn giao thức VNPay: { RspCode: '00', Message: '...' }
 */
router.get('/vnpay-ipn', async (req, res) => {
    const queryParams = req.query;

    const bookingId = queryParams.vnp_TxnRef;
    if (!bookingId) {
        return res.status(200).json({ RspCode: '01', Message: 'Order not found' });
    }

    try {
        // 1. Xác thực chữ ký số HMAC-SHA512
        const verifyResult = verifyReturnUrl(queryParams);
        if (!verifyResult.isVerified) {
            console.warn('[VNPAY IPN SECURITY ALERT] Chữ ký không hợp lệ từ IPN');
            return res.status(200).json({ RspCode: '97', Message: 'Invalid Checksum' });
        }

        const conn = await pool.getConnection();
        let inTransaction = false;

        try {
            await conn.beginTransaction();
            inTransaction = true;

            const [rows] = await conn.query('SELECT * FROM bookings WHERE id = ? FOR UPDATE', [bookingId]);
            if (rows.length === 0) {
                await conn.rollback();
                inTransaction = false;
                return res.status(200).json({ RspCode: '01', Message: 'Order not found' });
            }

            const currentBooking = rows[0];

            // 2. Xác thực số tiền chính xác
            const expectedVnpAmount = String(Math.round(Number(currentBooking.total_amount)) * 100);
            if (String(queryParams.vnp_Amount) !== expectedVnpAmount) {
                await conn.rollback();
                inTransaction = false;
                return res.status(200).json({ RspCode: '04', Message: 'Invalid amount' });
            }

            // 3. Kiểm tra Idempotency & Bảo vệ đơn vé đã thanh toán
            if (currentBooking.payment_status === 'PAID') {
                await conn.rollback();
                inTransaction = false;
                return res.status(200).json({ RspCode: '02', Message: 'Order already confirmed' });
            }

            // 4. Kiểm tra tính duy nhất của mã giao dịch VNPay
            if (queryParams.vnp_TransactionNo && queryParams.vnp_TransactionNo !== '0') {
                const [dupTxnRows] = await conn.query(
                    'SELECT id FROM bookings WHERE payment_transaction_no = ? AND id != ?',
                    [queryParams.vnp_TransactionNo, bookingId]
                );
                if (dupTxnRows.length > 0) {
                    await conn.rollback();
                    inTransaction = false;
                    return res.status(200).json({ RspCode: '02', Message: 'Transaction number already used' });
                }
            }

            if (currentBooking.status === 'CANCELLED') {
                await conn.rollback();
                inTransaction = false;
                return res.status(200).json({ RspCode: '02', Message: 'Order already cancelled' });
            }

            // 5. Xử lý trạng thái thanh toán theo giao thức
            if (verifyResult.isSuccess) {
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

                await conn.query(
                    `UPDATE booking_seats SET status = 'CONFIRMED' WHERE booking_id = ?`,
                    [bookingId]
                );

                await conn.commit();
                inTransaction = false;
                return res.status(200).json({ RspCode: '00', Message: 'Confirm Success' });
            } else if (verifyResult.isFinalFailure) {
                // Bảo vệ: Tuyệt đối không hủy đơn vé nếu đã được ghi nhận PAID trước đó
                if (currentBooking.payment_status === 'PAID') {
                    await conn.rollback();
                    inTransaction = false;
                    return res.status(200).json({ RspCode: '02', Message: 'Order already confirmed' });
                }

                const cancelledAt = new Date();
                await conn.query(
                    `UPDATE bookings
                     SET status = 'CANCELLED',
                         payment_status = 'FAILED',
                         cancelled_at = ?
                     WHERE id = ?`,
                    [cancelledAt, bookingId]
                );

                await conn.query(
                    `UPDATE booking_seats SET status = 'CANCELLED' WHERE booking_id = ?`,
                    [bookingId]
                );

                await conn.commit();
                inTransaction = false;
                return res.status(200).json({ RspCode: '00', Message: 'Confirm Success' });
            } else {
                // Đang xử lý / nghi vấn: không giải phóng ghế
                await conn.rollback();
                inTransaction = false;
                return res.status(200).json({ RspCode: '00', Message: 'Order pending or in-process' });
            }
        } catch (txErr) {
            if (inTransaction) {
                try { await conn.rollback(); } catch (ignored) {}
            }
            throw txErr;
        } finally {
            conn.release();
        }
    } catch (err) {
        console.error('[VNPAY IPN ERROR]', err.message);
        return res.status(200).json({ RspCode: '99', Message: 'Unknown error' });
    }
});

module.exports = router;
