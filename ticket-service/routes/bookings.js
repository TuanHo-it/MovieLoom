/**
 * routes/bookings.js — Router Quản lý Đặt vé & Hủy vé
 * Tuân thủ bảo mật giao dịch, Server-side Pricing, và máy trạng thái nghiêm ngặt
 */

const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { pool } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { lookupShowtime, validateAndPriceSeats } = require('../services/showtimeService');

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
 * Đặt vé — Xác thực danh tính, Server-side Pricing, và khóa hàng đồng thời an toàn
 */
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

    // 1. Xác thực quyền sở hữu danh tính (IDOR Protection)
    const authenticatedUserId = req.user.email || req.user.id;
    if (userId && req.user.role !== 'ADMIN' && userId !== req.user.id && userId !== req.user.email) {
        return res.status(403).json({ error: 'Không thể mạo danh hoặc đặt vé thay cho người dùng khác' });
    }
    const finalUserId = (req.user.role === 'ADMIN' && userId) ? String(userId) : authenticatedUserId;

    if (!showtimeId) {
        return res.status(400).json({ error: 'Thiếu thông tin suất chiếu (showtimeId)' });
    }

    // 2. Chặn phương thức thanh toán DIRECT đối với người dùng thông thường
    if (paymentMethod === 'DIRECT' && req.user.role !== 'ADMIN') {
        return res.status(403).json({ error: 'Chỉ quản trị viên mới có quyền sử dụng phương thức thanh toán trực tiếp (DIRECT)' });
    }

    // 3. Tra cứu và xác thực Suất chiếu từ nguồn dữ liệu Server đáng tin cậy (Critical Fix A)
    const showtimeResult = lookupShowtime(showtimeId);
    if (showtimeResult.error) {
        return res.status(showtimeResult.status || 400).json({ error: showtimeResult.error });
    }
    const showtime = showtimeResult.showtime;

    // 4. Kiểm tra giới hạn ghế và định giá Server-side bắt buộc (Price Tampering Protection)
    const pricingResult = validateAndPriceSeats(showtime, seats, totalAmount);
    if (pricingResult.error) {
        return res.status(pricingResult.status || 400).json({ error: pricingResult.error });
    }
    const { validatedSeats, totalAmount: authoritativeTotal } = pricingResult;

    // Lấy metadata chính thức từ suất chiếu (không tin tưởng metadata từ client gửi lên)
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
        // 5. Khóa đồng thời theo suất chiếu để ngăn race condition (High Fix E)
        const [lockResult] = await conn.query('SELECT GET_LOCK(?, 5) AS acquired', [lockName]);
        if (!lockResult || !lockResult[0] || lockResult[0].acquired !== 1) {
            return res.status(503).json({ error: 'Hệ thống đang bận xử lý suất chiếu này. Vui lòng thử lại sau.' });
        }
        lockAcquired = true;

        await conn.beginTransaction();
        inTransaction = true;

        // 6. Kiểm tra xem các ghế yêu cầu đã có ai đặt với trạng thái CONFIRMED hoặc PENDING_PAYMENT chưa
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

        // 7. Tạo mã bookingId và qrCode duy nhất có entropy cao
        const bookingId = `BK${Date.now().toString(36).toUpperCase()}${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        const qrCode = `MLOOM-${bookingId}`;
        const bookedAt = new Date();

        const initialStatus = paymentMethod === 'DIRECT' ? 'CONFIRMED' : 'PENDING_PAYMENT';
        const initialPaymentStatus = paymentMethod === 'DIRECT' ? 'PAID' : 'UNPAID';

        // 8. Lưu vào bảng bookings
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

        // 9. Lưu từng ghế vào bảng booking_seats để khóa ghế
        for (const seat of validatedSeats) {
            await conn.query(
                `INSERT INTO booking_seats (booking_id, showtime_id, seat_code, seat_type, price, status)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [bookingId, showtimeId, seat.code, seat.type, seat.price, initialStatus]
            );
        }

        await conn.commit();
        inTransaction = false;

        // Giải phóng Named Lock sớm ngay sau khi COMMIT thành công để giảm tải tranh chấp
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

        // 10. Tạo URL thanh toán VNPay Sandbox an toàn qua Payment Service
        let paymentUrl = null;
        if (paymentMethod === 'VNPAY') {
            const clientIp =
                req.headers['x-forwarded-for'] ||
                req.connection.remoteAddress ||
                req.socket.remoteAddress ||
                '127.0.0.1';

            const paymentServiceUrl = process.env.PAYMENT_SERVICE_URL || 'http://127.0.0.1:8004';
            try {
                // Thử tạo URL qua Payment Service để khởi tạo giao dịch INITIATED đồng bộ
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
                // Payment Service tạm thời không phản hồi hoặc timeout
                console.warn('[BOOKING] Payment Service create-url warning:', pErr.message);
            }

            // Fix 1: Ticket Service tuyệt đối KHÔNG tự ký hoặc sinh VNPay URL cục bộ.
            // Chỉ Payment Service được phép phát hành payment URL sau khi đã lưu bản ghi INITIATED.
            // Nếu Payment Service offline, paymentUrl là null, đơn vé vẫn lưu PENDING_PAYMENT an toàn và client có thể lấy link lại sau.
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
        conn.release(); // Giải phóng connection duy nhất tại đây
    }
});

/**
 * GET /bookings?userId=xxx
 * Lấy danh sách lịch sử vé của người dùng (Yêu cầu Authentication & Ownership)
 */
router.get('/', requireAuth, async (req, res) => {
    const requestedUserId = req.query.userId;

    // Kiểm tra quyền: Người dùng thông thường chỉ được xem vé của chính mình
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
            // USER thường: lọc theo cả email và numeric ID của user đã xác thực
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

/**
 * GET /bookings/:id
 * Lấy thông tin chi tiết của 1 vé (Yêu cầu Authentication & Booking Ownership)
 */
router.get('/:id', requireAuth, async (req, res) => {
    try {
        const [rows] = await pool.query(`SELECT * FROM bookings WHERE id = ?`, [req.params.id]);

        if (rows.length === 0) {
            return res.status(404).json({ error: 'Không tìm thấy vé trong hệ thống' });
        }

        const booking = rows[0];

        // Kiểm tra quyền sở hữu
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

/**
 * DELETE /bookings/:id?userId=xxx
 * Hủy vé — Yêu cầu Authentication, Booking Ownership & State Machine nghiêm ngặt
 */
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

        // Kiểm tra quyền sở hữu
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

        // Chặn người dùng tự hủy vé đã thanh toán (PAID) hoặc đã xác nhận (CONFIRMED)
        if (booking.payment_status === 'PAID' || booking.status === 'CONFIRMED') {
            await conn.rollback();
            inTransaction = false;
            return res.status(400).json({
                error: 'Không thể hủy vé đã thanh toán hoặc đã xác nhận qua ứng dụng. Vui lòng liên hệ quầy vé của rạp.',
            });
        }

        const cancelledAt = new Date();

        // 1. Đổi trạng thái trong bảng bookings
        await conn.query(
            `UPDATE bookings SET status = 'CANCELLED', payment_status = 'FAILED', cancelled_at = ? WHERE id = ?`,
            [cancelledAt, req.params.id]
        );

        // 2. Đổi trạng thái trong bảng booking_seats để trả lại ghế trống cho suất chiếu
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
        conn.release(); // Giải phóng connection duy nhất tại đây
    }
});

router.mapBookingRow = mapBookingRow;
module.exports = router;
