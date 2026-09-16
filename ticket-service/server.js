/**
 * server.js — Express.js Ticket Service
 * Port: 8002
 *
 * Đây là mock vendor API mô phỏng hệ thống bán vé rạp chiếu phim.
 * Spring Boot Backend (port 8080) sẽ proxy các request booking từ Frontend tới service này.
 *
 * API Endpoints:
 *   GET  /health                              → Health check
 *   GET  /cinemas?movieId=&city=              → Danh sách rạp
 *   GET  /cinemas/:id                         → Chi tiết rạp
 *   GET  /showtimes?cinemaId=&movieId=&date=  → Suất chiếu
 *   GET  /showtimes/:id/seats                 → Sơ đồ ghế
 *   POST /bookings                            → Đặt vé
 *   GET  /bookings?userId=                    → Lịch sử vé
 *   GET  /bookings/:id                        → Chi tiết vé
 *   DELETE /bookings/:id?userId=              → Hủy vé
 */

const express = require('express');
const cors = require('cors');

const cinemasRouter = require('./routes/cinemas');
const showtimesRouter = require('./routes/showtimes');
const bookingsRouter = require('./routes/bookings');

const app = express();
const PORT = process.env.PORT || 8002;

// ─── Middleware ───────────────────────────────────────────────────────────────
app.use(cors({
    origin: [
        'http://localhost:5173',  // Vite dev server (Frontend)
        'http://localhost:8080',  // Spring Boot Backend
        'http://localhost:3000',
    ],
    methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Internal-Secret'],
}));

app.use(express.json());

// Request logger
app.use((req, res, next) => {
    const now = new Date().toISOString();
    console.log(`[${now}] ${req.method} ${req.url}`);
    next();
});

// ─── Routes ──────────────────────────────────────────────────────────────────
app.get('/health', (req, res) => {
    res.json({
        status: 'UP',
        service: 'MovieLoom Ticket Service',
        version: '1.0.0',
        timestamp: new Date().toISOString(),
    });
});

app.use('/cinemas', cinemasRouter);
app.use('/showtimes', showtimesRouter);
app.use('/bookings', bookingsRouter);

// ─── 404 Handler ─────────────────────────────────────────────────────────────
app.use((req, res) => {
    res.status(404).json({ error: `Endpoint không tồn tại: ${req.method} ${req.url}` });
});

// ─── Error Handler ────────────────────────────────────────────────────────────
app.use((err, req, res, next) => {
    console.error('[ERROR]', err);
    res.status(500).json({ error: 'Lỗi server nội bộ', message: err.message });
});

// ─── Start Server ─────────────────────────────────────────────────────────────
app.listen(PORT, () => {
    console.log('');
    console.log('╔═══════════════════════════════════════════╗');
    console.log('║   🎬  MovieLoom Ticket Service v1.0.0     ║');
    console.log(`║   ✅  Running on http://localhost:${PORT}    ║`);
    console.log('║   📋  Endpoints:                           ║');
    console.log('║      GET  /cinemas                         ║');
    console.log('║      GET  /showtimes                       ║');
    console.log('║      GET  /showtimes/:id/seats             ║');
    console.log('║      POST /bookings                        ║');
    console.log('╚═══════════════════════════════════════════╝');
    console.log('');
});

module.exports = app;
