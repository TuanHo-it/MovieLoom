// Router noi bo cho giao tiep giua cac microservice

const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { INTERNAL_SECRET } = require('../config/env');
const { mapBookingRow } = require('./bookings');

// Xac thuc X-Internal-Secret cho request noi bo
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

// Lay danh sach movieId da dat thanh cong cho Recommendation Service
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

// Tra cuu cac tac gia danh gia da dat ve cho phim trong cung mot lan goi
router.post('/bookings/verified-buyers', async (req, res) => {
    const { movieId, identifiers } = req.body || {};
    if (typeof movieId !== 'string' || !/^[1-9]\d{0,18}$/.test(movieId)
        || !Array.isArray(identifiers) || identifiers.length > 100
        || identifiers.some((id) => typeof id !== 'string' || !id.trim() || id.length > 180)) {
        return res.status(400).json({ error: 'Thông tin tra cứu người mua vé không hợp lệ' });
    }

    const buyers = [...new Set(identifiers.map((id) => id.trim().toLowerCase()))];
    if (buyers.length === 0) {
        return res.json({ success: true, movieId, buyers: [] });
    }

    try {
        const [rows] = await pool.query(
            `SELECT DISTINCT user_id FROM bookings
             WHERE movie_id = ? AND user_id IN (?) AND status = 'CONFIRMED'`,
            [movieId, buyers],
        );
        return res.json({ success: true, movieId, buyers: rows.map((row) => row.user_id) });
    } catch (err) {
        console.error('[INTERNAL VERIFIED BUYERS ERROR]', err.message);
        return res.status(500).json({ error: 'Không thể tra cứu người mua vé' });
    }
});

// Lay chi tiet don ve cho Payment Service xac thuc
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

// Xac nhan ket qua thanh toan tu Payment Service trong 1 transaction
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

        // Tra ve ngay neu don da thanh toan truoc do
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

        // Khong xac nhan lai don ve da huy
        if (currentBooking.status === 'CANCELLED') {
            await conn.rollback();
            inTransaction = false;
            return res.status(400).json({
                error: 'Đơn vé đã bị hủy trước đó. Không thể hoàn tất thanh toán.',
                isCancelled: true,
            });
        }

        // Kiem tra doi khop so tien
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

        // Cap nhat trang thai don ve va ghe
        const effectivePaymentTime = paymentTime ? new Date(paymentTime) : new Date();

        if (paymentStatus === 'PAID' && bookingStatus === 'CONFIRMED') {
            // Kiem tra ma giao dich khong trung voi don khac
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
            // Huy don va giai phong ghe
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
