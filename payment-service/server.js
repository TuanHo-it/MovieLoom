/**
 * server.js — Express.js Payment Service
 * Port: 8004
 *
 * VNPay Sandbox payment microservice for MovieLoom.
 * Handles payment URL creation, callback verification, HMAC-SHA512 signing,
 * payment transactions persistence, and inter-service synchronization.
 */

const express = require('express');
const cors = require('cors');
const { initDatabase, pool } = require('./db');
const { PORT, NODE_ENV, VNPAY_TMN_CODE, DB_NAME } = require('./config/env');
const paymentsRouter = require('./routes/payments');
const internalRouter = require('./routes/internal');
const { authenticate } = require('./middleware/auth');
const { reconcilePendingTransactions } = require('./services/paymentService');
const { setupSwagger } = require('./config/swagger');

const app = express();

// ─── Middleware ───────────────────────────────────────────────────────────────
app.use(cors({
    origin: [
        'http://localhost:5173',
        'http://localhost:8080',
        'http://localhost:8081',
        'http://localhost:8002',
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
    console.log(`[PAYMENT-SERVICE ${now}] ${req.method} ${req.url}`);
    next();
});

// ─── Health Check Endpoint ───────────────────────────────────────────────────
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
        service: 'MovieLoom Payment Service',
        version: '1.0.0',
        port: PORT,
        database: {
            type: 'MySQL',
            status: dbStatus,
            name: DB_NAME,
            ...(dbError && { error: dbError }),
        },
        vnpay: {
            tmnCode: VNPAY_TMN_CODE,
            mode: 'Sandbox',
        },
        timestamp: new Date().toISOString(),
    });
});

// ─── Swagger / OpenAPI Documentation ─────────────────────────────────────────
setupSwagger(app);

// ─── Routes ──────────────────────────────────────────────────────────────────
app.use('/payments', paymentsRouter);
app.use('/internal', internalRouter);

// ─── 404 Handler ─────────────────────────────────────────────────────────────
app.use((req, res) => {
    res.status(404).json({ error: `Endpoint không tồn tại trên Payment Service: ${req.method} ${req.url}` });
});

// ─── Error Handler ────────────────────────────────────────────────────────────
app.use((err, req, res, next) => {
    console.error('[PAYMENT-SERVICE UNCAUGHT ERROR]', err);
    res.status(500).json({ error: 'Lỗi server nội bộ', message: err.message });
});

// ─── Server Startup & Periodic Reconciliation ────────────────────────────────
let reconciliationInterval = null;

async function startServer() {
    try {
        await initDatabase();
        if (NODE_ENV !== 'test') {
            app.listen(PORT, () => {
                console.log('');
                console.log('╔═══════════════════════════════════════════════╗');
                console.log('║   💳  MovieLoom Payment Service v1.0.0        ║');
                console.log(`║   ✅  Running on http://localhost:${PORT}        ║`);
                console.log('║   💾  Database: MySQL (payment_transactions)  ║');
                console.log('║   📋  Endpoints:                              ║');
                console.log('║      GET  /health                             ║');
                console.log('║      POST /payments/create-url                ║');
                console.log('║      GET  /payments/vnpay-return              ║');
                console.log('║      GET  /payments/vnpay-ipn                 ║');
                console.log('║      POST /payments/reconcile                 ║');
                console.log('║      GET  /internal/transactions/:id          ║');
                console.log('╚═══════════════════════════════════════════════╝');
                console.log('');
            });

            // Định kỳ 60 giây chạy đối soát phục hồi các đơn vé bị mất kết nối sang Ticket Service
            reconciliationInterval = setInterval(() => {
                reconcilePendingTransactions().catch(() => {});
            }, 60000);
        }
    } catch (err) {
        console.error('[CRITICAL] Không thể khởi động Payment Service do lỗi DB:', err.message);
        if (NODE_ENV !== 'test') {
            process.exit(1);
        }
    }
}

if (NODE_ENV !== 'test') {
    startServer();
}

module.exports = app;
