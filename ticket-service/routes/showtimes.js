const express = require('express');
const router = express.Router();
const cinemas = require('../data/cinemas');
const { getShowtimes, getShowtimeById } = require('../data/showtimes');
const { pool } = require('../db');

/**
 * GET /showtimes
 * Query: ?cinemaId=cgv-vincom-ba-trieu&movieId=550&date=2026-09-15
 * Tra ve suat chieu theo rap + phim + ngay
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
 * Tra ve trang thai toan bo ghe cua 1 suat chieu
 * Tich hop kiem tra ghe da dat thuc te tu MySQL (bang booking_seats)
 * Ghe format: { code: "A1", row: "A", col: 1, type: "STANDARD"|"VIP"|"SWEETBOX", status: "AVAILABLE"|"BOOKED" }
 */
router.get('/:id/seats', async (req, res) => {
    const showtimeId = req.params.id;

    // Parse thong tin tu showtimeId: st_{cinemaId}_{hallId}_{movieId}_{date}_{slot}
    // Tim cinema va hall de biet layout ghe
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
        // Fallback: dung layout mac dinh 10x14
        targetHall = { rows: 10, cols: 14, type: 'STANDARD', price: 85000 };
    }

    const rows = targetHall.rows;
    const cols = targetHall.cols;
    const rowLetters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

    // 1. Lay danh sach ghe da duoc dat thuc te trong MySQL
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

    // Dung showtimeId lam seed de random ghe da dat mo phong nen (~30%)
    const seed = showtimeId.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
    const random = (i) => ((seed * 9301 + i * 49297 + 233) % 233280) / 233280;

    const seats = [];

    for (let r = 0; r < rows; r++) {
        const rowLetter = rowLetters[r];

        // Xac dinh loai ghe va gia ve khop tuyet doi voi services/showtimeService.js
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
            // Phong STANDARD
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

            // Trang thai da dat: Ghe da luu trong DB HOAC ghe mo phong nen (~30%)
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
