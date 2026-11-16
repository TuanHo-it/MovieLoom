/**
 * routes/payments.js — Payment Routes for Payment Service (Port 8004)
 */

const express = require('express');
const router = express.Router();
const { requireAuth, requireAdmin } = require('../middleware/auth');
const {
    createPaymentUrl,
    processPaymentReturn,
    processPaymentIpn,
    reconcilePendingTransactions,
} = require('../services/paymentService');

/**
 * POST /payments/create-url
 * Tạo URL thanh toán VNPay Sandbox
 */
router.post('/create-url', requireAuth, async (req, res) => {
    const { bookingId, returnUrl, bankCode } = req.body;
    const clientIp =
        req.headers['x-forwarded-for'] ||
        req.connection?.remoteAddress ||
        req.socket?.remoteAddress ||
        '127.0.0.1';

    try {
        const result = await createPaymentUrl({
            bookingId,
            returnUrl,
            bankCode,
            user: req.user,
            clientIp,
        });

        if (result.status >= 400) {
            return res.status(result.status).json({ error: result.error });
        }
        return res.status(result.status).json(result.data);
    } catch (err) {
        console.error('[PAYMENT SERVICE CREATE URL ERROR]', err.message);
        return res.status(500).json({ error: 'Lỗi hệ thống khi tạo URL thanh toán' });
    }
});

/**
 * GET /payments/vnpay-return
 * Tiếp nhận callback từ cổng VNPay Sandbox khi trình duyệt người dùng quay lại
 */
router.get('/vnpay-return', async (req, res) => {
    try {
        const result = await processPaymentReturn(req.query);
        return res.status(result.status).json(result.data);
    } catch (err) {
        console.error('[PAYMENT SERVICE RETURN ERROR]', err.message);
        return res.status(500).json({
            success: false,
            error: 'Lỗi hệ thống khi xử lý kết quả thanh toán: ' + err.message,
        });
    }
});

/**
 * GET /payments/vnpay-ipn
 * Webhook Server-to-Server từ VNPay Sandbox
 */
router.get('/vnpay-ipn', async (req, res) => {
    try {
        const result = await processPaymentIpn(req.query);
        return res.status(result.status).json(result.data);
    } catch (err) {
        console.error('[PAYMENT SERVICE IPN ERROR]', err.message);
        return res.status(200).json({ RspCode: '99', Message: 'Unknown error' });
    }
});

/**
 * POST /payments/reconcile
 * Endpoint hỗ trợ kích hoạt thủ công đối soát reconciliation
 */
router.post('/reconcile', async (req, res) => {
    const internalSecret = req.headers['x-internal-secret'];
    const isAdmin = req.user && req.user.role === 'ADMIN';
    if (!isAdmin && internalSecret !== process.env.INTERNAL_SECRET) {
        return res.status(403).json({ error: 'Từ chối truy cập đối soát' });
    }

    try {
        await reconcilePendingTransactions();
        return res.json({ success: true, message: 'Reconciliation process completed' });
    } catch (err) {
        return res.status(500).json({ error: err.message });
    }
});

module.exports = router;
