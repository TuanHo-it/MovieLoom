/**
 * server.js — Express.js Ticket Service
 * Port: 8002
 *
 * Mock cinema ticket vendor API cho MovieLoom tích hợp MySQL Persistence.
 * Spring Boot Backend (port 8080) sẽ proxy các request booking từ Frontend tới service này.
 *
 * API Endpoints:
 *   GET  /health                              → Health check (kèm kiểm tra MySQL DB)
 *   GET  /cinemas?movieId=&city=              → Danh sách rạp
 *   GET  /cinemas/:id                         → Chi tiết rạp
 *   GET  /showtimes?cinemaId=&movieId=&date=  → Suất chiếu
 *   GET  /showtimes/:id/seats                 → Sơ đồ ghế (đồng bộ ghế đã đặt từ DB)
 *   POST /bookings                            → Đặt vé (lưu MySQL + transaction)
 *   GET  /bookings?userId=                    → Lịch sử vé người dùng (từ MySQL)
 *   GET  /bookings/:id                        → Chi tiết vé (từ MySQL)
 *   DELETE /bookings/:id?userId=              → Hủy vé (cập nhật MySQL + giải phóng ghế)
 */

const express = require('express');
const cors = require('cors');
const { initDatabase, pool } = require('./db');

const cinemasRouter = require('./routes/cinemas');
const showtimesRouter = require('./routes/showtimes');
const bookingsRouter = require('./routes/bookings');
const paymentsRouter = require('./routes/payments');
const adminRouter = require('./routes/admin');

const app = express();
const PORT = process.env.PORT || 8002;

// ─── Middleware ───────────────────────────────────────────────────────────────
app.use(cors({
    origin: [
        'http://localhost:5173',  // Vite dev server (Frontend)
        'http://localhost:8080',  // Spring Cloud Gateway
        'http://localhost:8081',  // Spring Boot Backend
        'http://localhost:3000',
        'http://127.0.0.1:5173',
        'http://127.0.0.1:8080',
    ],
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Internal-Secret', 'X-User-Email', 'X-User-Id', 'X-User-Role'],
}));

app.use(express.json());

// Request logger
app.use((req, res, next) => {
    const now = new Date().toISOString();
    console.log(`[${now}] ${req.method} ${req.url}`);
    next();
});

// ─── Routes ──────────────────────────────────────────────────────────────────
app.get('/health', async (req, res) => {
    let dbStatus = 'CONNECTED';
    let dbError = null;

    try {
        await pool.query('SELECT 1');
    } catch (err) {
        dbStatus = 'DISCONNECTED';
        dbError = err.message;
    }

    res.json({
        status: dbStatus === 'CONNECTED' ? 'UP' : 'DEGRADED',
        service: 'MovieLoom Ticket Service',
        version: '1.0.0',
        database: {
            type: 'MySQL',
            status: dbStatus,
            name: process.env.DB_NAME || 'movieloom_db',
            ...(dbError && { error: dbError }),
        },
        timestamp: new Date().toISOString(),
    });
});

app.use('/cinemas', cinemasRouter);
app.use('/showtimes', showtimesRouter);
app.use('/bookings', bookingsRouter);
app.use('/payments', paymentsRouter);
app.use('/admin', adminRouter);

// ─── 404 Handler ─────────────────────────────────────────────────────────────
app.use((req, res) => {
    res.status(404).json({ error: `Endpoint không tồn tại: ${req.method} ${req.url}` });
});

// ─── Error Handler ────────────────────────────────────────────────────────────
app.use((err, req, res, next) => {
    console.error('[ERROR]', err);
    res.status(500).json({ error: 'Lỗi server nội bộ', message: err.message });
});

// ─── Start Server & Khởi tạo Database ─────────────────────────────────────────
async function startServer() {
    try {
        await initDatabase();
        app.listen(PORT, () => {
            console.log('');
            console.log('╔═══════════════════════════════════════════╗');
            console.log('║   🎬  MovieLoom Ticket Service v1.0.0     ║');
            console.log(`║   ✅  Running on http://localhost:${PORT}    ║`);
            console.log('║   💾  Database: MySQL (movieloom_db)      ║');
            console.log('║   📋  Endpoints:                          ║');
            console.log('║      GET  /cinemas                        ║');
            console.log('║      GET  /showtimes                      ║');
            console.log('║      GET  /showtimes/:id/seats            ║');
            console.log('║      POST /bookings                       ║');
            console.log('║      GET  /bookings?userId=               ║');
            console.log('║      DELETE /bookings/:id?userId=         ║');
            console.log('╚═══════════════════════════════════════════╝');
            console.log('');
        });
    } catch (err) {
        console.error('[CRITICAL] Không thể khởi động Ticket Service do lỗi DB:', err.message);
        process.exit(1);
    }
}

startServer();

module.exports = app;
