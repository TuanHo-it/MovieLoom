// Express server cho Ticket Service (port 8002)

const express = require('express');
const cors = require('cors');
const { initDatabase, pool } = require('./db');
const { DB_NAME, CORS_ORIGINS } = require('./config/env');

const cinemasRouter = require('./routes/cinemas');
const showtimesRouter = require('./routes/showtimes');
const bookingsRouter = require('./routes/bookings');
const paymentsRouter = require('./routes/payments');
const adminRouter = require('./routes/admin');
const internalRouter = require('./routes/internal');
const { authenticate } = require('./middleware/auth');
const { setupSwagger } = require('./config/swagger');

const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT || 8002;

// Cau hinh middleware
app.use(cors({
    origin: CORS_ORIGINS,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Internal-Secret', 'X-User-Email', 'X-User-Id', 'X-User-Role'],
}));

app.use(express.json());
app.use(authenticate);

// Ghi log request
app.use((req, res, next) => {
    const now = new Date().toISOString();
    console.log(`[${now}] ${req.method} ${req.url}`);
    next();
});

// Khai bao routes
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

setupSwagger(app);

app.use('/cinemas', cinemasRouter);
app.use('/showtimes', showtimesRouter);
app.use('/bookings', bookingsRouter);
app.use('/payments', paymentsRouter);
app.use('/admin', adminRouter);
app.use('/internal', internalRouter);

app.use((req, res) => {
    res.status(404).json({ error: `Endpoint không tồn tại: ${req.method} ${req.url}` });
});

// Xu ly loi chung
app.use((err, req, res, next) => {
    console.error('[ERROR]', err);
    res.status(500).json({ error: 'Lỗi server nội bộ', message: err.message });
});

// Khoi tao database va chay server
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
