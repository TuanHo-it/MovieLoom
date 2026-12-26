const express = require('express');
const router = express.Router();
const cinemas = require('../data/cinemas');
const { getShowtimes } = require('../data/showtimes');
const { lookupShowtime } = require('../services/showtimeService');

const { pool } = require('../db');

function scheduleUnavailable(res) {
    return res.status(503).json({ error: 'Chưa thể xác nhận lịch chiếu. Vui lòng thử lại.' });
}

// Lịch chiếu và sơ đồ ghế dùng cùng tập mã ghế. Không lưu trạng thái đơn vào bộ đệm lịch.
async function occupiedSeats(slots) {
    const occupied = new Map();
    for (const { id, rows, cols } of slots) {
        const seed = id.split('').reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
        const codes = new Set();
        for (let r = 0; r < rows; r++) {
            for (let c = 1; c <= cols; c++) {
                const sample = (seed * 9301 + (r * 100 + c) * 49297 + 233) % 233280;
                if (sample < 0.30 * 233280) codes.add(String.fromCharCode(65 + r) + c);
            }
        }
        occupied.set(id, codes);
    }
    if (occupied.size === 0) return occupied;

    try {
        const [rows] = await pool.query(
            `SELECT showtime_id, seat_code FROM booking_seats
             WHERE showtime_id IN (?) AND status IN ('CONFIRMED', 'PENDING_PAYMENT')`,
            [Array.from(occupied.keys())]
        );
        for (const row of rows) occupied.get(row.showtime_id)?.add(row.seat_code);
    } catch (err) {
        console.warn('[SEATS] Không đọc được dữ liệu đặt vé, dùng sơ đồ mô phỏng:', err.message);
    }
    return occupied;
}

// Tra cuu danh sach suat chieu theo rap, phim va ngay
router.get('/', async (req, res) => {
    const { cinemaId, movieId, date } = req.query;

    if (!cinemaId || !movieId) {
        return res.status(400).json({ error: 'Cần cinemaId và movieId' });
    }

    let result;
    try {
        result = await getShowtimes(cinemas, cinemaId, movieId, date);
    } catch {
        return scheduleUnavailable(res);
    }

    const occupied = await occupiedSeats(result);
    const showtimes = result.map(({ rows, cols, ...slot }) => ({
        ...slot,
        availableSeats: rows * cols - occupied.get(slot.id).size,
    }));
    res.json({
        cinemaId,
        movieId,
        date: date || 'all',
        total: result.length,
        showtimes,
    });
});

// Tra ve so do ghe cua suat chieu ket hop du lieu da dat trong DB
router.get('/:id/seats', async (req, res) => {
    const showtimeId = req.params.id;
    const check = await lookupShowtime(showtimeId);
    if (check.error) return res.status(check.status).json({ error: check.error });

    const targetHall = { ...check.showtime, type: check.showtime.hallType };
    const rows = targetHall.rows;
    const cols = targetHall.cols;
    const rowLetters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

    const occupied = await occupiedSeats([check.showtime]);
    const booked = occupied.get(showtimeId);
    const seats = [];

    for (let r = 0; r < rows; r++) {
        const rowLetter = rowLetters[r];

        // Tinh loai ghe va gia ve dong bo voi showtimeService
        let seatType = 'STANDARD';
        let seatPrice = targetHall.price;

        if (targetHall.type === 'IMAX') {
            seatType = 'IMAX';
            seatPrice = 150000;
        } else if (targetHall.type === '4DX') {
            seatType = '4DX';
            seatPrice = 130000;
        } else if (targetHall.type === 'VIP') {
            seatType = 'VIP';
            seatPrice = 120000;
        } else if (targetHall.type === 'PREMIUM') {
            seatType = 'PREMIUM';
            seatPrice = 110000;
        } else {
            // Phong thuong
            if (r === rows - 1) {
                seatType = 'SWEETBOX';
                seatPrice = 150000;
            } else if (r >= rows - 2) {
                seatType = 'VIP';
                seatPrice = 120000;
            } else {
                seatType = 'STANDARD';
                seatPrice = targetHall.price;
            }
        }

        for (let c = 1; c <= cols; c++) {
            const seatCode = `${rowLetter}${c}`;

            seats.push({
                code: seatCode,
                row: rowLetter,
                col: c,
                type: seatType,
                price: seatPrice,
                status: booked.has(seatCode) ? 'BOOKED' : 'AVAILABLE',
            });
        }
    }

    res.json({
        showtimeId,
        totalSeats: seats.length,
        availableSeats: seats.filter(s => s.status === 'AVAILABLE').length,
        layout: { rows, cols },
        seats,
    });
});

module.exports = router;
