// Dich vu thanh toan VNPay chay bang Express

const express = require('express');
const cors = require('cors');
const { initDatabase, pool } = require('./db');
const { PORT, NODE_ENV, VNPAY_TMN_CODE, DB_NAME, CORS_ORIGINS } = require('./config/env');
const paymentsRouter = require('./routes/payments');
const internalRouter = require('./routes/internal');
const { authenticate } = require('./middleware/auth');
const { reconcilePendingTransactions } = require('./services/paymentService');
const { setupSwagger } = require('./config/swagger');

const app = express();
app.set('trust proxy', 1);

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
    console.log(`[PAYMENT-SERVICE ${now}] ${req.method} ${req.url}`);
    next();
});

// Kiem tra trang thai dich vu va DB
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

setupSwagger(app);

app.use('/payments', paymentsRouter);
app.use('/internal', internalRouter);

app.use((req, res) => {
    res.status(404).json({ error: `Endpoint không tồn tại trên Payment Service: ${req.method} ${req.url}` });
});

app.use((err, req, res, next) => {
    console.error('[PAYMENT-SERVICE UNCAUGHT ERROR]', err);
    res.status(500).json({ error: 'Lỗi server nội bộ', message: err.message });
});

// Khoi dong server va chay doi soat dinh ky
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

            // Chay doi soat moi 60 giay de dong bo lai cac don ve chua cap nhat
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
