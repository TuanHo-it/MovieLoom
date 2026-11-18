/**
 * routes/internal.js — Internal Microservices Communication Router for Ticket Service
 *
 * Endpoints for inter-service communication (e.g. Payment Service <-> Ticket Service).
 * All endpoints strictly require valid X-Internal-Secret authentication.
 */

const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { INTERNAL_SECRET } = require('../config/env');
const { mapBookingRow } = require('./bookings');

/**
 * Middleware: Verify X-Internal-Secret (Fail-Closed)
 */
function requireInternalSecret(req, res, next) {
    const incomingSecret = req.headers['x-internal-secret'];
    if (!incomingSecret || !INTERNAL_SECRET || incomingSecret !== INTERNAL_SECRET) {
        return res.status(403).json({
            error: 'Truy cập nội bộ bị từ chối: Sai hoặc thiếu X-Internal-Secret',
            status: 403,
            timestamp: new Date().toISOString(),
        });
    }
    next();
}

router.use(requireInternalSecret);

/**
 * GET /internal/bookings/confirmed-movies?userId=...&email=...
 * Retrieve confirmed movie IDs for Recommendation Service Booking Affinity Boost.
 * Supports legacy bookings keyed by either numeric userId or email.
 */
router.get('/bookings/confirmed-movies', async (req, res) => {
    const rawUserId = req.query.userId ? String(req.query.userId).trim() : '';
    const rawEmail = req.query.email ? String(req.query.email).trim() : '';

    if (!rawUserId && !rawEmail) {
        return res.json({ success: true, movieIds: [] });
    }

    try {
        let rows;
        if (rawUserId && rawEmail && rawUserId !== rawEmail) {
            [rows] = await pool.query(
                `SELECT movie_id FROM bookings WHERE (user_id = ? OR user_id = ?) AND status = 'CONFIRMED'`,
                [rawUserId, rawEmail]
            );
        } else {
            const identifier = rawUserId || rawEmail;
            [rows] = await pool.query(
                `SELECT movie_id FROM bookings WHERE user_id = ? AND status = 'CONFIRMED'`,
                [identifier]
            );
        }

        return res.json({
            success: true,
            movieIds: rows.map((r) => r.movie_id).filter((id) => id !== null && id !== undefined),
        });
    } catch (err) {
        console.error('[INTERNAL CONFIRMED MOVIES ERROR]', err.message);
        return res.status(500).json({ error: 'Lỗi server nội bộ khi tra cứu phim đã đặt vé' });
    }
});

/**
 * GET /internal/bookings/:id
 * Retrieve authoritative booking details for Payment Service validation
 */
router.get('/bookings/:id', async (req, res) => {
    const { id } = req.params;
    try {
        const [rows] = await pool.query('SELECT * FROM bookings WHERE id = ?', [id]);
        if (rows.length === 0) {
            return res.status(404).json({ error: 'Không tìm thấy đơn vé với ID: ' + id });
        }
        const booking = mapBookingRow(rows[0]);
        return res.json({
            success: true,
            booking,
        });
    } catch (err) {
        console.error('[INTERNAL GET BOOKING ERROR]', err.message);
        return res.status(500).json({ error: 'Lỗi server nội bộ khi tra cứu vé' });
    }
});

/**
 * POST /internal/bookings/:id/confirm-payment
 * Atomic payment result confirmation from Payment Service
 * Updates both bookings and booking_seats in a single database transaction.
 */
router.post('/bookings/:id/confirm-payment', async (req, res) => {
    const { id } = req.params;
    const {
        paymentTransactionNo,
        paymentBankCode,
        totalAmount,
        paymentTime,
        paymentStatus = 'PAID',
        bookingStatus = 'CONFIRMED',
        idempotencyKey,
    } = req.body;

    const conn = await pool.getConnection();
    let inTransaction = false;

    try {
        await conn.beginTransaction();
        inTransaction = true;

        const [rows] = await conn.query('SELECT * FROM bookings WHERE id = ? FOR UPDATE', [id]);
        if (rows.length === 0) {
            await conn.rollback();
            inTransaction = false;
            return res.status(404).json({ error: 'Không tìm thấy đơn vé với ID: ' + id });
        }

        const currentBooking = rows[0];

        // 1. Idempotency Check: Đơn đã thanh toán trước đó
        if (currentBooking.payment_status === 'PAID') {
            await conn.rollback();
            inTransaction = false;
            return res.json({
                success: true,
                isAlreadyConfirmed: true,
                message: 'Đơn vé đã được xác nhận thanh toán trước đó.',
                booking: mapBookingRow(currentBooking),
            });
        }

        // 2. State Machine: Không kích hoạt lại vé đã hủy
        if (currentBooking.status === 'CANCELLED') {
            await conn.rollback();
            inTransaction = false;
            return res.status(400).json({
                error: 'Đơn vé đã bị hủy trước đó. Không thể hoàn tất thanh toán.',
                isCancelled: true,
            });
        }

        // 3. Amount Verification
        if (totalAmount !== undefined && totalAmount !== null) {
            const expected = Math.round(Number(currentBooking.total_amount));
            const received = Math.round(Number(totalAmount));
            if (expected !== received) {
                await conn.rollback();
                inTransaction = false;
                console.warn(`[INTERNAL AMOUNT MISMATCH] Booking ${id}: expected ${expected}, got ${received}`);
                return res.status(400).json({
                    error: `Số tiền thanh toán (${received}) không khớp với giá trị đơn vé (${expected})`,
                });
            }
        }

        // 4. Atomic Updates according to payment status
        const effectivePaymentTime = paymentTime ? new Date(paymentTime) : new Date();

        if (paymentStatus === 'PAID' && bookingStatus === 'CONFIRMED') {
            // Check transaction uniqueness if txn number is provided
            if (paymentTransactionNo && paymentTransactionNo !== '0') {
                const [dupRows] = await conn.query(
                    'SELECT id FROM bookings WHERE payment_transaction_no = ? AND id != ?',
                    [paymentTransactionNo, id]
                );
                if (dupRows.length > 0) {
                    await conn.rollback();
                    inTransaction = false;
                    return res.status(400).json({
                        error: 'Mã giao dịch thanh toán đã được sử dụng cho một đơn vé khác: ' + dupRows[0].id,
                    });
                }
            }

            await conn.query(
                `UPDATE bookings
                 SET status = 'CONFIRMED',
                     payment_status = 'PAID',
                     payment_transaction_no = ?,
                     payment_bank_code = ?,
                     payment_time = ?
                 WHERE id = ?`,
                [paymentTransactionNo || null, paymentBankCode || null, effectivePaymentTime, id]
            );

            await conn.query(
                `UPDATE booking_seats SET status = 'CONFIRMED' WHERE booking_id = ?`,
                [id]
            );

            await conn.commit();
            inTransaction = false;

            const [updatedRows] = await pool.query('SELECT * FROM bookings WHERE id = ?', [id]);
            return res.json({
                success: true,
                booking: mapBookingRow(updatedRows[0]),
                message: 'Đã cập nhật trạng thái đơn vé và ghế sang CONFIRMED / PAID thành công.',
            });
        } else if (paymentStatus === 'FAILED' && bookingStatus === 'CANCELLED') {
            // Hủy đơn và giải phóng ghế
            const cancelledAt = effectivePaymentTime;
            await conn.query(
                `UPDATE bookings
                 SET status = 'CANCELLED',
                     payment_status = 'FAILED',
                     cancelled_at = ?
                 WHERE id = ?`,
                [cancelledAt, id]
            );

            await conn.query(
                `UPDATE booking_seats SET status = 'CANCELLED' WHERE booking_id = ?`,
                [id]
            );

            await conn.commit();
            inTransaction = false;

            const [updatedRows] = await pool.query('SELECT * FROM bookings WHERE id = ?', [id]);
            return res.json({
                success: true,
                booking: mapBookingRow(updatedRows[0]),
                message: 'Đã hủy đơn vé và giải phóng ghế sang CANCELLED / FAILED thành công.',
            });
        } else {
            await conn.rollback();
            inTransaction = false;
            return res.status(400).json({
                error: `Tổ hợp trạng thái không hợp lệ: bookingStatus=${bookingStatus}, paymentStatus=${paymentStatus}`,
            });
        }
    } catch (err) {
        if (inTransaction) {
            try { await conn.rollback(); } catch (ignored) {}
        }
        console.error('[INTERNAL CONFIRM PAYMENT ERROR]', err.message);
        return res.status(500).json({ error: 'Lỗi cơ sở dữ liệu khi xác nhận thanh toán nội bộ' });
    } finally {
        conn.release();
    }
});

module.exports = router;
