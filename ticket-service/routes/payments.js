/**
 * routes/payments.js - Compatibility Adapter & Reverse Proxy for Payment Microservice
 *
 * Sau R3.2 cutover:
 * Toan bo nghiep vu xu ly thanh toan VNPay Sandbox, tham tra chu ky HMAC-SHA512,
 * va luu tru giao dich duoc chuyen giao doc quyen cho payment-service (Port 8004).
 *
 * File nay dong vai tro Compatibility Adapter:
 * - Tiep nhan cac request gui toi Ticket Service (/payments/*) tu cac client cu
 * - Chuyen tiep (forward) an toan sang payment-service:8004
 * - Dam bao khong con hai processor doc lap cung ghi du lieu vao CSDL
 */

const express = require('express');
const router = express.Router();

/**
 * Lay URL cua Payment Microservice tu cau hinh moi truong
 */
function getPaymentServiceUrl() {
    return process.env.PAYMENT_SERVICE_URL || 'http://127.0.0.1:8004';
}

/**
 * Compatibility Reverse Proxy: Forward all incoming /payments requests to payment-service
 */
router.all('*', async (req, res) => {
    const paymentServiceBase = getPaymentServiceUrl();
    const targetUrl = new URL(`/payments${req.url}`, paymentServiceBase);

    try {
        const headers = { ...req.headers };
        // Loai bo hop-by-hop headers
        delete headers.host;
        delete headers['content-length'];

        // Dinh kem client IP thuc te
        headers['x-forwarded-for'] = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1';

        const fetchOptions = {
            method: req.method,
            headers,
        };

        if (req.method !== 'GET' && req.method !== 'HEAD' && req.body && Object.keys(req.body).length > 0) {
            headers['content-type'] = 'application/json';
            fetchOptions.body = JSON.stringify(req.body);
        }

        const response = await fetch(targetUrl.toString(), fetchOptions);

        res.status(response.status);
        res.setHeader('X-Payment-Processor', 'payment-service-8004');
        res.setHeader('X-Deprecated', 'Migrated to payment-service:8004');

        const contentType = response.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
            const data = await response.json();
            return res.json(data);
        } else {
            const text = await response.text();
            return res.send(text);
        }
    } catch (err) {
        console.error(`[PAYMENT COMPATIBILITY ADAPTER ERROR] Không thể kết nối tới Payment Service tại ${paymentServiceBase}:`, err.message);
        return res.status(503).json({
            error: `Payment Service (Port 8004) tạm thời không khả dụng: ${err.message}`,
            success: false,
        });
    }
});

module.exports = router;
