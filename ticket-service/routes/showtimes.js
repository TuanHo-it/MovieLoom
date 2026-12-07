const express = require('express');
const router = express.Router();
const cinemas = require('../data/cinemas');
const { getShowtimes, getShowtimeById } = require('../data/showtimes');
const { pool } = require('../db');

// Tra cuu danh sach suat chieu theo rap, phim va ngay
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

// Tra ve so do ghe cua suat chieu ket hop du lieu da dat trong DB
router.get('/:id/seats', async (req, res) => {
    const showtimeId = req.params.id;

    // Tim rap va phong tu showtimeId de xac dinh so do ghe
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
        // Dung layout mac dinh 10x14 neu khong tim thay phong
        targetHall = { rows: 10, cols: 14, type: 'STANDARD', price: 85000 };
    }

    const rows = targetHall.rows;
    const cols = targetHall.cols;
    const rowLetters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

    // Lay danh sach ghe da dat trong MySQL
    let dbBookedSeats = new Set();
    try {
        const [bookedRows] = await pool.query(
            `SELECT seat_code FROM booking_seats WHERE showtime_id = ? AND status IN ('CONFIRMED', 'PENDING_PAYMENT')`,
            [showtimeId]
        );
        dbBookedSeats = new Set(bookedRows.map(r => r.seat_code));
    } catch (dbErr) {
        console.warn('[SEATS WARNING] Không thể query ghế từ DB, fallback sang mock:', dbErr.message);
    }

    // Tao seed tu showtimeId de mo phong khoang 30% ghe da dat
    const seed = showtimeId.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
    const random = (i) => ((seed * 9301 + i * 49297 + 233) % 233280) / 233280;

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

            // Ghe duoc xem la da dat neu co trong DB hoac mo phong
            const isDbBooked = dbBookedSeats.has(seatCode);
            const isMockBooked = random(r * 100 + c) < 0.30;
            const isBooked = isDbBooked || isMockBooked;

            seats.push({
                code: seatCode,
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
