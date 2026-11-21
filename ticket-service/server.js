/**
 * server.js — Express.js Ticket Service
 * Port: 8002
 *
 * Cinema ticket vendor API cho MovieLoom tích hợp MySQL Persistence & VNPay Sandbox.
 * Hỗ trợ xác thực JWT độc lập chuẩn HMAC-SHA256 và RBAC.
 */

const express = require('express');
const cors = require('cors');
const { initDatabase, pool } = require('./db');
const { DB_NAME } = require('./config/env');

const cinemasRouter = require('./routes/cinemas');
const showtimesRouter = require('./routes/showtimes');
const bookingsRouter = require('./routes/bookings');
const paymentsRouter = require('./routes/payments');
const adminRouter = require('./routes/admin');
const internalRouter = require('./routes/internal');
const { authenticate } = require('./middleware/auth');
const { setupSwagger } = require('./config/swagger');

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
app.use(authenticate);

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
            name: DB_NAME,
            ...(dbError && { error: dbError }),
        },
        timestamp: new Date().toISOString(),
    });
});

// ─── Swagger / OpenAPI Documentation ─────────────────────────────────────────
setupSwagger(app);

app.use('/cinemas', cinemasRouter);
app.use('/showtimes', showtimesRouter);
app.use('/bookings', bookingsRouter);
app.use('/payments', paymentsRouter);
app.use('/admin', adminRouter);
app.use('/internal', internalRouter);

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
        if (process.env.NODE_ENV !== 'test') {
            app.listen(PORT, () => {
                console.log('');
                console.log('╔═══════════════════════════════════════════╗');
                console.log('║   🎬  MovieLoom Ticket Service v1.0.0     ║');
                console.log(`║   ✅  Running on http://localhost:${PORT}    ║`);
                console.log(`║   💾  Database: MySQL (${DB_NAME})      ║`);
                console.log('║   📋  Endpoints:                          ║');
                console.log('║      GET  /cinemas                        ║');
                console.log('║      GET  /showtimes                      ║');
                console.log('║      GET  /showtimes/:id/seats            ║');
                console.log('║      POST /bookings                       ║');
                console.log('║      GET  /bookings?userId=               ║');
                console.log('║      DELETE /bookings/:id?userId=         ║');
                console.log('║      GET  /payments/vnpay-return          ║');
                console.log('║      GET  /payments/vnpay-ipn             ║');
                console.log('╚═══════════════════════════════════════════╝');
                console.log('');
            });
        }
    } catch (err) {
        console.error('[CRITICAL] Không thể khởi động Ticket Service do lỗi DB:', err.message);
        if (process.env.NODE_ENV !== 'test') {
            process.exit(1);
        }
    }
}

if (process.env.NODE_ENV !== 'test') {
    startServer();
}

module.exports = app;
