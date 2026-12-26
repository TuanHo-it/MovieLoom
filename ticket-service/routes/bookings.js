// Router dat ve, xem lich su va huy ve

const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { pool } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { lookupShowtime, validateAndPriceSeats } = require('../services/showtimeService');

// Chuyen du lieu booking tu snake_case sang camelCase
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

    // Chuan hoa ghe neu chi la chuoi ma ghe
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

// Tao don dat ve moi, tinh gia server-side va khoa dong thoi
router.post('/', requireAuth, async (req, res) => {
    const {
        userId,
        showtimeId,
        movieTitle,
        moviePoster,
        seats,
        totalAmount,
        paymentMethod = 'VNPAY',
        returnUrl,
    } = req.body;

    // Kiem tra quyen dat ve theo tai khoan
    const authenticatedUserId = req.user.email || req.user.id;
    if (userId && req.user.role !== 'ADMIN' && userId !== req.user.id && userId !== req.user.email) {
        return res.status(403).json({ error: 'Không thể mạo danh hoặc đặt vé thay cho người dùng khác' });
    }
    const finalUserId = (req.user.role === 'ADMIN' && userId) ? String(userId) : authenticatedUserId;

    if (!showtimeId) {
        return res.status(400).json({ error: 'Thiếu thông tin suất chiếu (showtimeId)' });
    }

    // Chi admin duoc dung thanh toan DIRECT
    if (paymentMethod === 'DIRECT' && req.user.role !== 'ADMIN') {
        return res.status(403).json({ error: 'Chỉ quản trị viên mới có quyền sử dụng phương thức thanh toán trực tiếp (DIRECT)' });
    }

    // Tra cuu va xac thuc suat chieu
    const showtimeResult = await lookupShowtime(showtimeId);
    if (showtimeResult.error) {
        return res.status(showtimeResult.status || 400).json({ error: showtimeResult.error });
    }
    const showtime = showtimeResult.showtime;

    // Kiem tra ghe va tinh gia tu server
    const pricingResult = validateAndPriceSeats(showtime, seats, totalAmount);
    if (pricingResult.error) {
        return res.status(pricingResult.status || 400).json({ error: pricingResult.error });
    }
    const { validatedSeats, totalAmount: authoritativeTotal } = pricingResult;

    // Lay thong tin suat chieu tu server
    const finalMovieId = showtime.movieId;
    const finalCinemaId = showtime.cinemaId;
    const finalCinemaName = showtime.cinemaName;
    const finalHallName = showtime.hallName;
    const finalHallType = showtime.hallType;
    const finalDate = showtime.date;
    const finalStartTime = showtime.startTime;
    const finalEndTime = showtime.endTime;

    const conn = await pool.getConnection();
    let lockAcquired = false;
    let inTransaction = false;
    const lockName = `st_lock_${showtimeId}`;

    try {
        // Khoa theo suat chieu de chong dat trung dong thoi
        const [lockResult] = await conn.query('SELECT GET_LOCK(?, 5) AS acquired', [lockName]);
        if (!lockResult || !lockResult[0] || lockResult[0].acquired !== 1) {
            return res.status(503).json({ error: 'Hệ thống đang bận xử lý suất chiếu này. Vui lòng thử lại sau.' });
        }
        lockAcquired = true;

        await conn.beginTransaction();
        inTransaction = true;

        // Kiem tra ghe da bi giu hoac dat chua
        const seatCodes = validatedSeats.map(s => s.code);
        const [conflictRows] = await conn.query(
            `SELECT seat_code FROM booking_seats 
             WHERE showtime_id = ? AND seat_code IN (?) AND status IN ('CONFIRMED', 'PENDING_PAYMENT') 
             FOR UPDATE`,
            [showtimeId, seatCodes]
        );

        if (conflictRows.length > 0) {
            await conn.rollback();
            inTransaction = false;
            const occupiedSeats = conflictRows.map(r => r.seat_code).join(', ');
            return res.status(409).json({
                error: `Ghế [${occupiedSeats}] đã có người đặt trước đó. Vui lòng chọn ghế khác!`,
                occupiedSeats: conflictRows.map(r => r.seat_code),
            });
        }

        // Tao ma don ve va ma QR
        const bookingId = `BK${Date.now().toString(36).toUpperCase()}${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        const qrCode = `MLOOM-${bookingId}`;
        const bookedAt = new Date();

        const initialStatus = paymentMethod === 'DIRECT' ? 'CONFIRMED' : 'PENDING_PAYMENT';
        const initialPaymentStatus = paymentMethod === 'DIRECT' ? 'PAID' : 'UNPAID';

        // Luu don ve vao bang bookings
        await conn.query(
            `INSERT INTO bookings 
             (id, user_id, movie_id, movie_title, movie_poster, showtime_id, cinema_id, cinema_name, 
              hall_name, hall_type, booking_date, start_time, end_time, seats, total_amount, 
              payment_method, payment_status, status, booked_at, qr_code)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                bookingId,
                finalUserId,
                finalMovieId,
                movieTitle || '',
                moviePoster || '',
                showtimeId,
                finalCinemaId,
                finalCinemaName,
                finalHallName,
                finalHallType,
                finalDate,
                finalStartTime,
                finalEndTime,
                JSON.stringify(validatedSeats),
                authoritativeTotal,
                paymentMethod,
                initialPaymentStatus,
                initialStatus,
                bookedAt,
                qrCode,
            ]
        );

        // Luu chi tiet ghe vao booking_seats
        for (const seat of validatedSeats) {
            await conn.query(
                `INSERT INTO booking_seats (booking_id, showtime_id, seat_code, seat_type, price, status)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [bookingId, showtimeId, seat.code, seat.type, seat.price, initialStatus]
            );
        }

        await conn.commit();
        inTransaction = false;

        // Giai phong khoa som sau khi commit
        try {
            await conn.query('SELECT RELEASE_LOCK(?)', [lockName]);
            lockAcquired = false;
        } catch (ignored) {}

        const booking = {
            id: bookingId,
            userId: finalUserId,
            movieId: finalMovieId,
            movieTitle,
            moviePoster,
            showtimeId,
            cinemaId: finalCinemaId,
            cinemaName: finalCinemaName,
            hallName: finalHallName,
            hallType: finalHallType,
            date: finalDate,
            startTime: finalStartTime,
            endTime: finalEndTime,
            seats: validatedSeats,
            totalAmount: authoritativeTotal,
            paymentMethod,
            paymentStatus: initialPaymentStatus,
            status: initialStatus,
            bookedAt: bookedAt.toISOString(),
            qrCode,
        };

        // Goi Payment Service de tao link thanh toan VNPay
        let paymentUrl = null;
        if (paymentMethod === 'VNPAY') {
            const clientIp =
                req.headers['x-forwarded-for'] ||
                req.connection.remoteAddress ||
                req.socket.remoteAddress ||
                '127.0.0.1';

            const paymentServiceUrl = process.env.PAYMENT_SERVICE_URL || 'http://127.0.0.1:8004';
            try {
                const pRes = await fetch(`${paymentServiceUrl}/internal/payments/create-url`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-Internal-Secret': process.env.INTERNAL_SECRET || '',
                    },
                    body: JSON.stringify({
                        bookingId,
                        returnUrl,
                        userId: finalUserId,
                        role: req.user ? req.user.role : 'USER',
                    }),
                    signal: AbortSignal.timeout(3000),
                });
                if (pRes.ok) {
                    const pData = await pRes.json();
                    paymentUrl = pData.paymentUrl;
                }
            } catch (pErr) {
                console.warn('[BOOKING] Payment Service create-url warning:', pErr.message);
            }

            // Khong tu ky link VNPay cuc bo; neu Payment Service loi thi tra paymentUrl null de thu lai sau
        }

        const responsePayload = {
            success: true,
            booking,
            paymentUrl: paymentUrl || null,
        };

        if (!paymentUrl && paymentMethod === 'VNPAY') {
            responsePayload.paymentStatusMessage = 'Đơn vé đã được tạo thành công ở trạng thái PENDING_PAYMENT. Dịch vụ thanh toán tạm thời bận, vui lòng gọi API tạo link thanh toán lại sau.';
            responsePayload.canRetryPayment = true;
        }

        return res.status(201).json(responsePayload);
    } catch (err) {
        if (inTransaction) {
            try { await conn.rollback(); } catch (ignored) {}
        }
        console.error('[BOOKING DB ERROR]', err.message);
        return res.status(500).json({ error: 'Lỗi cơ sở dữ liệu khi đặt vé' });
    } finally {
        if (lockAcquired) {
            try {
                await conn.query('SELECT RELEASE_LOCK(?)', [lockName]);
            } catch (ignored) {}
        }
        conn.release();
    }
});

// Lay danh sach ve da dat cua nguoi dung
router.get('/', requireAuth, async (req, res) => {
    const requestedUserId = req.query.userId;

    // Nguoi dung thuong chi xem duoc ve cua minh
    if (requestedUserId && req.user.role !== 'ADMIN' && requestedUserId !== req.user.id && requestedUserId !== req.user.email) {
        return res.status(403).json({ error: 'Bạn không có quyền truy cập vé của người dùng khác' });
    }

    try {
        let querySQL;
        let queryParams;

        if (req.user.role === 'ADMIN' && requestedUserId) {
            querySQL = `SELECT * FROM bookings WHERE user_id = ? ORDER BY booked_at DESC`;
            queryParams = [requestedUserId];
        } else if (req.user.role === 'ADMIN' && !requestedUserId) {
            querySQL = `SELECT * FROM bookings ORDER BY booked_at DESC LIMIT 100`;
            queryParams = [];
        } else {
            // Loc theo ca email va userId
            querySQL = `SELECT * FROM bookings WHERE user_id = ? OR user_id = ? ORDER BY booked_at DESC`;
            queryParams = [req.user.email, req.user.id];
        }

        const [rows] = await pool.query(querySQL, queryParams);
        const userBookings = rows.map(mapBookingRow);

        return res.json({
            userId: requestedUserId || req.user.email || req.user.id,
            total: userBookings.length,
            bookings: userBookings,
        });
    } catch (err) {
        console.error('[GET BOOKINGS DB ERROR]', err.message);
        return res.status(500).json({ error: 'Lỗi cơ sở dữ liệu khi lấy lịch sử vé' });
    }
});

// Xem chi tiet 1 don ve theo ID
router.get('/:id', requireAuth, async (req, res) => {
    try {
        const [rows] = await pool.query(`SELECT * FROM bookings WHERE id = ?`, [req.params.id]);

        if (rows.length === 0) {
            return res.status(404).json({ error: 'Không tìm thấy vé trong hệ thống' });
        }

        const booking = rows[0];

        // Kiem tra quyen so huu ve
        const isOwner = (booking.user_id === req.user.id || booking.user_id === req.user.email);
        if (!isOwner && req.user.role !== 'ADMIN') {
            return res.status(403).json({ error: 'Bạn không có quyền truy cập thông tin vé này' });
        }

        return res.json(mapBookingRow(booking));
    } catch (err) {
        console.error('[GET BOOKING BY ID DB ERROR]', err.message);
        return res.status(500).json({ error: 'Lỗi cơ sở dữ liệu khi tìm vé' });
    }
});

// Huy don ve dang cho thanh toan va giai phong ghe
router.delete('/:id', requireAuth, async (req, res) => {
    const conn = await pool.getConnection();
    let inTransaction = false;

    try {
        await conn.beginTransaction();
        inTransaction = true;

        const [rows] = await conn.query('SELECT * FROM bookings WHERE id = ? FOR UPDATE', [req.params.id]);

        if (rows.length === 0) {
            await conn.rollback();
            inTransaction = false;
            return res.status(404).json({ error: 'Không tìm thấy vé trong hệ thống' });
        }

        const booking = rows[0];

        // Kiem tra quyen so huu ve
        const isOwner = (booking.user_id === req.user.id || booking.user_id === req.user.email);
        if (!isOwner && req.user.role !== 'ADMIN') {
            await conn.rollback();
            inTransaction = false;
            return res.status(403).json({ error: 'Bạn không có quyền hủy vé này' });
        }

        if (booking.status === 'CANCELLED') {
            await conn.rollback();
            inTransaction = false;
            return res.status(400).json({ error: 'Vé đã được hủy trước đó' });
        }

        // Khong cho huy ve da thanh toan hoac da xac nhan
        if (booking.payment_status === 'PAID' || booking.status === 'CONFIRMED') {
            await conn.rollback();
            inTransaction = false;
            return res.status(400).json({
                error: 'Không thể hủy vé đã thanh toán hoặc đã xác nhận qua ứng dụng. Vui lòng liên hệ quầy vé của rạp.',
            });
        }

        const cancelledAt = new Date();

        // Cap nhat trang thai huy cho don ve va ghe
        await conn.query(
            `UPDATE bookings SET status = 'CANCELLED', payment_status = 'FAILED', cancelled_at = ? WHERE id = ?`,
            [cancelledAt, req.params.id]
        );

        await conn.query(
            `UPDATE booking_seats SET status = 'CANCELLED' WHERE booking_id = ?`,
            [req.params.id]
        );

        await conn.commit();
        inTransaction = false;

        const updatedBooking = mapBookingRow({
            ...booking,
            status: 'CANCELLED',
            payment_status: 'FAILED',
            cancelled_at: cancelledAt,
        });

        return res.json({ success: true, booking: updatedBooking });
    } catch (err) {
        if (inTransaction) {
            try { await conn.rollback(); } catch (ignored) {}
        }
        console.error('[CANCEL BOOKING DB ERROR]', err.message);
        return res.status(500).json({ error: 'Lỗi cơ sở dữ liệu khi hủy vé' });
    } finally {
        conn.release();
    }
});

router.mapBookingRow = mapBookingRow;
module.exports = router;
