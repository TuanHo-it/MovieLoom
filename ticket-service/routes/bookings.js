const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { buildPaymentUrl } = require('../utils/vnpay');

/**
 * Chuyển đổi dữ liệu từ cột MySQL snake_case sang camelCase cho Frontend
 */
function mapBookingRow(row) {
    if (!row) return null;
    let seats = [];
    const rawSeats = row.seats || row.seats_json;
    if (typeof rawSeats === 'string') {
        try {
            seats = JSON.parse(rawSeats);
        } catch (e) {
            seats = [];
        }
    } else if (Array.isArray(rawSeats)) {
        seats = rawSeats;
    }

    // Chuẩn hóa cấu trúc ghế nếu là chuỗi mã ghế đơn thuần
    seats = seats.map(s => {
        if (typeof s === 'string') {
            return { code: s, type: 'STANDARD', price: 100000 };
        }
        return s;
    });

    return {
        id: row.id,
        externalBookingId: row.external_booking_id || String(row.id),
        userId: row.user_id,
        movieId: row.movie_id,
        movieTitle: row.movie_title,
        moviePoster: row.movie_poster,
        showtimeId: row.showtime_id,
        cinemaId: row.cinema_id,
        cinemaName: row.cinema_name,
        hallName: row.hall_name,
        hallType: row.hall_type,
        date: row.show_date || row.booking_date,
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
 * POST /bookings
 * Đặt vé — tích hợp thanh toán VNPay Sandbox & Transaction MySQL
 */
router.post('/', async (req, res) => {
    const {
        userId,
        movieId,
        movieTitle,
        moviePoster,
        showtimeId,
        cinemaId,
        cinemaName,
        hallName,
        hallType,
        date,
        startTime,
        endTime,
        seats,       // mảng { code, type, price }
        totalAmount,
        paymentMethod = 'VNPAY',
        returnUrl,
    } = req.body;

    if (!userId || !showtimeId || !Array.isArray(seats) || seats.length === 0) {
        return res.status(400).json({ error: 'Thiếu thông tin đặt vé hợp lệ (userId, showtimeId, seats)' });
    }

    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();

        // 1. Kiểm tra xem các ghế yêu cầu đã có ai đặt với trạng thái CONFIRMED hoặc PENDING_PAYMENT chưa
        const seatCodes = seats.map(s => s.code);
        const [conflictRows] = await conn.query(
            `SELECT seat_code FROM booking_seats 
             WHERE showtime_id = ? AND seat_code IN (?) AND status IN ('CONFIRMED', 'PENDING_PAYMENT') 
             FOR UPDATE`,
            [showtimeId, seatCodes]
        );

        if (conflictRows.length > 0) {
            await conn.rollback();
            const occupiedSeats = conflictRows.map(r => r.seat_code).join(', ');
            return res.status(409).json({
                error: `Ghế [${occupiedSeats}] đã có người đặt trước đó. Vui lòng chọn ghế khác!`,
                occupiedSeats: conflictRows.map(r => r.seat_code),
            });
        }

        // 2. Tạo mã bookingId và qrCode duy nhất
        const bookingId = `BK${Date.now().toString(36).toUpperCase()}`;
        const qrCode = `MLOOM-${bookingId}`;
        const bookedAt = new Date();

        // Xác định trạng thái ban đầu:
        // Nếu qua VNPay: PENDING_PAYMENT, khi thanh toán thành công sẽ đổi CONFIRMED
        const initialStatus = paymentMethod === 'DIRECT' ? 'CONFIRMED' : 'PENDING_PAYMENT';
        const initialPaymentStatus = paymentMethod === 'DIRECT' ? 'PAID' : 'UNPAID';

        // 3. Lưu vào bảng bookings
        await conn.query(
            `INSERT INTO bookings 
             (id, user_id, movie_id, movie_title, movie_poster, showtime_id, cinema_id, cinema_name, 
              hall_name, hall_type, booking_date, start_time, end_time, seats, total_amount, 
              payment_method, payment_status, status, booked_at, qr_code)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                bookingId,
                String(userId),
                String(movieId),
                movieTitle || '',
                moviePoster || '',
                showtimeId,
                cinemaId || '',
                cinemaName || '',
                hallName || '',
                hallType || '',
                date || '',
                startTime || '',
                endTime || '',
                JSON.stringify(seats),
                Number(totalAmount) || 0,
                paymentMethod,
                initialPaymentStatus,
                initialStatus,
                bookedAt,
                qrCode,
            ]
        );

        // 4. Lưu từng ghế vào bảng booking_seats để khóa ghế
        for (const seat of seats) {
            await conn.query(
                `INSERT INTO booking_seats (booking_id, showtime_id, seat_code, seat_type, price, status)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [bookingId, showtimeId, seat.code, seat.type || 'STANDARD', Number(seat.price) || 0, initialStatus]
            );
        }

        await conn.commit();

        const booking = {
            id: bookingId,
            userId: String(userId),
            movieId: String(movieId),
            movieTitle,
            moviePoster,
            showtimeId,
            cinemaId,
            cinemaName,
            hallName,
            hallType,
            date,
            startTime,
            endTime,
            seats,
            totalAmount: Number(totalAmount),
            paymentMethod,
            paymentStatus: initialPaymentStatus,
            status: initialStatus,
            bookedAt: bookedAt.toISOString(),
            qrCode,
        };

        // 5. Nếu phương thức thanh toán là VNPAY, sinh URL thanh toán VNPay Sandbox
        let paymentUrl = null;
        if (paymentMethod === 'VNPAY') {
            const clientIp =
                req.headers['x-forwarded-for'] ||
                req.connection.remoteAddress ||
                req.socket.remoteAddress ||
                '127.0.0.1';

            paymentUrl = buildPaymentUrl({
                bookingId,
                totalAmount: Number(totalAmount),
                movieTitle: movieTitle || 'Vé xem phim',
                ipAddr: typeof clientIp === 'string' ? clientIp.split(',')[0].trim() : '127.0.0.1',
                returnUrl,
            });
        }

        return res.status(201).json({
            success: true,
            booking,
            paymentUrl,
        });
    } catch (err) {
        await conn.rollback();
        console.error('[BOOKING DB ERROR]', err);
        return res.status(500).json({ error: 'Lỗi cơ sở dữ liệu khi đặt vé', message: err.message });
    } finally {
        conn.release();
    }
});

/**
 * GET /bookings?userId=xxx
 * Lấy danh sách lịch sử vé của 1 người dùng từ MySQL
 */
router.get('/', async (req, res) => {
    const { userId } = req.query;

    if (!userId) {
        return res.status(400).json({ error: 'Cần cung cấp tham số userId' });
    }

    try {
        const [rows] = await pool.query(
            `SELECT * FROM bookings WHERE user_id = ? ORDER BY booked_at DESC`,
            [String(userId)]
        );

        const userBookings = rows.map(mapBookingRow);

        return res.json({
            userId,
            total: userBookings.length,
            bookings: userBookings,
        });
    } catch (err) {
        console.error('[GET BOOKINGS DB ERROR]', err);
        return res.status(500).json({ error: 'Lỗi cơ sở dữ liệu khi lấy lịch sử vé', message: err.message });
    }
});

/**
 * GET /bookings/:id
 * Lấy thông tin chi tiết của 1 vé từ MySQL
 */
router.get('/:id', async (req, res) => {
    try {
        const [rows] = await pool.query(`SELECT * FROM bookings WHERE id = ?`, [req.params.id]);

        if (rows.length === 0) {
            return res.status(404).json({ error: 'Không tìm thấy vé trong hệ thống' });
        }

        return res.json(mapBookingRow(rows[0]));
    } catch (err) {
        console.error('[GET BOOKING BY ID DB ERROR]', err);
        return res.status(500).json({ error: 'Lỗi cơ sở dữ liệu khi tìm vé', message: err.message });
    }
});

/**
 * DELETE /bookings/:id?userId=xxx
 * Hủy vé — Cập nhật trạng thái trong MySQL và giải phóng ghế đã đặt
 */
router.delete('/:id', async (req, res) => {
    const { userId } = req.query;

    if (!userId) {
        return res.status(400).json({ error: 'Cần userId để xác thực quyền hủy vé' });
    }

    try {
        const [rows] = await pool.query(`SELECT * FROM bookings WHERE id = ?`, [req.params.id]);

        if (rows.length === 0) {
            return res.status(404).json({ error: 'Không tìm thấy vé trong hệ thống' });
        }

        const booking = rows[0];

        if (booking.user_id !== String(userId)) {
            return res.status(403).json({ error: 'Bạn không có quyền hủy vé này' });
        }

        if (booking.status === 'CANCELLED') {
            return res.status(400).json({ error: 'Vé đã được hủy trước đó' });
        }

        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();

            const cancelledAt = new Date();

            // 1. Đổi trạng thái trong bảng bookings
            await conn.query(
                `UPDATE bookings SET status = 'CANCELLED', cancelled_at = ? WHERE id = ?`,
                [cancelledAt, req.params.id]
            );

            // 2. Đổi trạng thái trong bảng booking_seats để trả lại ghế trống cho suất chiếu
            await conn.query(
                `UPDATE booking_seats SET status = 'CANCELLED' WHERE booking_id = ?`,
                [req.params.id]
            );

            await conn.commit();

            const updatedBooking = mapBookingRow({
                ...booking,
                status: 'CANCELLED',
                cancelled_at: cancelledAt,
            });

            return res.json({ success: true, booking: updatedBooking });
        } catch (txErr) {
            await conn.rollback();
            throw txErr;
        } finally {
            conn.release();
        }
    } catch (err) {
        console.error('[CANCEL BOOKING DB ERROR]', err);
        return res.status(500).json({ error: 'Lỗi cơ sở dữ liệu khi hủy vé', message: err.message });
    }
});

router.mapBookingRow = mapBookingRow;
module.exports = router;
