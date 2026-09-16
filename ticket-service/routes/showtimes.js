const express = require('express');
const router = express.Router();
const cinemas = require('../data/cinemas');
const { getShowtimes, getShowtimeById } = require('../data/showtimes');

/**
 * GET /showtimes
 * Query: ?cinemaId=cgv-vincom-ba-trieu&movieId=550&date=2026-09-15
 * Trả về suất chiếu theo rạp + phim + ngày
 */
router.get('/', (req, res) => {
    const { cinemaId, movieId, date } = req.query;

    if (!cinemaId || !movieId) {
        return res.status(400).json({ error: 'Cần cinemaId và movieId' });
    }

    const result = getShowtimes(cinemas, cinemaId, movieId, date);

    res.json({
        cinemaId,
        movieId,
        date: date || 'all',
        total: result.length,
        showtimes: result,
    });
});

/**
 * GET /showtimes/:id/seats
 * Trả về trạng thái toàn bộ ghế của 1 suất chiếu
 * Ghế format: { code: "A1", row: "A", col: 1, type: "STANDARD"|"VIP"|"SWEETBOX", status: "AVAILABLE"|"BOOKED" }
 */
router.get('/:id/seats', (req, res) => {
    const showtimeId = req.params.id;

    // Parse thông tin từ showtimeId: st_{cinemaId}_{hallId}_{movieId}_{date}_{slot}
    // Tìm cinema và hall để biết layout ghế
    let targetCinema = null;
    let targetHall = null;

    for (const cinema of cinemas) {
        for (const hall of cinema.halls) {
            const testId = `st_${cinema.id}_${hall.id}`;
            if (showtimeId.startsWith(testId)) {
                targetCinema = cinema;
                targetHall = hall;
                break;
            }
        }
        if (targetHall) break;
    }

    if (!targetHall) {
        // Fallback: dùng layout mặc định 10x14
        targetHall = { rows: 10, cols: 14, type: 'STANDARD', price: 85000 };
    }

    const rows = targetHall.rows;
    const cols = targetHall.cols;
    const rowLetters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

    // Dùng showtimeId làm seed để random ghế đã đặt nhất quán
    const seed = showtimeId.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
    const random = (i) => ((seed * 9301 + i * 49297 + 233) % 233280) / 233280;

    const seats = [];

    for (let r = 0; r < rows; r++) {
        const rowLetter = rowLetters[r];

        // Xác định loại hàng
        let seatType = 'STANDARD';
        let seatPrice = targetHall.price;

        if (targetHall.type === 'IMAX') {
            seatType = 'IMAX';
            seatPrice = 150000;
        } else if (targetHall.type === 'VIP' || r >= rows - 2) {
            seatType = 'VIP';
            seatPrice = 120000;
        } else if (targetHall.type === '4DX') {
            seatType = '4DX';
            seatPrice = 130000;
        }

        for (let c = 1; c <= cols; c++) {
            // Ghế đôi (sweetbox) ở hàng cuối, chia đôi
            const isSweetbox = r === rows - 1 && targetHall.type === 'STANDARD';
            if (isSweetbox) {
                seatType = 'SWEETBOX';
                seatPrice = 150000;
            }

            // Random trạng thái đã đặt (~30% ghế bị đặt)
            const isBooked = random(r * 100 + c) < 0.30;

            seats.push({
                code: `${rowLetter}${c}`,
                row: rowLetter,
                col: c,
                type: seatType,
                price: seatPrice,
                status: isBooked ? 'BOOKED' : 'AVAILABLE',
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
