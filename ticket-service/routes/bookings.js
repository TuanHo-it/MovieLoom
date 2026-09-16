const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');

/**
 * In-memory booking store (mock database)
 * Trong production sẽ thay bằng DB call
 * Structure: Map<bookingId, booking>
 */
const bookingsStore = new Map();

/**
 * POST /bookings
 * Body: { userId, movieId, movieTitle, showtimeId, cinemaName, hallName, date, startTime, seats[], totalAmount }
 * Đặt vé → lưu vào store
 */
router.post('/', (req, res) => {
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
    } = req.body;

    if (!userId || !showtimeId || !seats || seats.length === 0) {
        return res.status(400).json({ error: 'Thiếu thông tin đặt vé' });
    }

    const bookingId = `BK${Date.now().toString(36).toUpperCase()}`;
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
        status: 'CONFIRMED',
        bookedAt: new Date().toISOString(),
        qrCode: `MLOOM-${bookingId}`,
    };

    bookingsStore.set(bookingId, booking);

    res.status(201).json({
        success: true,
        booking,
    });
});

/**
 * GET /bookings?userId=xxx
 * Lấy danh sách vé của 1 user
 */
router.get('/', (req, res) => {
    const { userId } = req.query;

    if (!userId) {
        return res.status(400).json({ error: 'Cần userId' });
    }

    const userBookings = [];
    for (const booking of bookingsStore.values()) {
        if (booking.userId === String(userId)) {
            userBookings.push(booking);
        }
    }

    // Sắp xếp mới nhất trước
    userBookings.sort((a, b) => new Date(b.bookedAt) - new Date(a.bookedAt));

    res.json({
        userId,
        total: userBookings.length,
        bookings: userBookings,
    });
});

/**
 * GET /bookings/:id
 * Lấy chi tiết 1 vé theo bookingId
 */
router.get('/:id', (req, res) => {
    const booking = bookingsStore.get(req.params.id);
    if (!booking) {
        return res.status(404).json({ error: 'Không tìm thấy vé' });
    }
    res.json(booking);
});

/**
 * DELETE /bookings/:id
 * Hủy vé (chỉ cho phép nếu userId khớp)
 */
router.delete('/:id', (req, res) => {
    const { userId } = req.query;
    const booking = bookingsStore.get(req.params.id);

    if (!booking) {
        return res.status(404).json({ error: 'Không tìm thấy vé' });
    }

    if (booking.userId !== String(userId)) {
        return res.status(403).json({ error: 'Bạn không có quyền hủy vé này' });
    }

    if (booking.status === 'CANCELLED') {
        return res.status(400).json({ error: 'Vé đã được hủy trước đó' });
    }

    booking.status = 'CANCELLED';
    booking.cancelledAt = new Date().toISOString();
    bookingsStore.set(req.params.id, booking);

    res.json({ success: true, booking });
});

module.exports = router;
