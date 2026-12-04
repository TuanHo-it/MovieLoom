/**
 * routes/internal.js - Internal Routes for Payment Service
 * All endpoints require valid X-Internal-Secret.
 */

const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { requireInternalSecret } = require('../middleware/auth');
const { createPaymentUrl } = require('../services/paymentService');

router.use(requireInternalSecret);

/**
 * GET /internal/transactions/:id
 */
router.get('/transactions/:id', async (req, res) => {
    try {
        const [rows] = await pool.query('SELECT * FROM payment_transactions WHERE id = ?', [req.params.id]);
        if (rows.length === 0) {
            return res.status(404).json({ error: 'Không tìm thấy giao dịch: ' + req.params.id });
        }
        return res.json({ success: true, transaction: rows[0] });
    } catch (err) {
        return res.status(500).json({ error: err.message });
    }
});

/**
 * GET /internal/transactions/by-booking/:bookingId
 */
router.get('/transactions/by-booking/:bookingId', async (req, res) => {
    try {
        const [rows] = await pool.query('SELECT * FROM payment_transactions WHERE booking_id = ? ORDER BY created_at DESC', [req.params.bookingId]);
        return res.json({ success: true, transactions: rows });
    } catch (err) {
        return res.status(500).json({ error: err.message });
    }
});

/**
 * POST /internal/payments/create-url
 * Allows internal services (e.g. Ticket Service) to request a payment URL directly
 */
router.post('/payments/create-url', async (req, res) => {
    const { bookingId, returnUrl, bankCode, userId, email, role = 'USER' } = req.body;
    try {
        const mockUser = { id: userId || email || 'system', email: email || userId || 'system', role };
        const result = await createPaymentUrl({
            bookingId,
            returnUrl,
            bankCode,
            user: mockUser,
        });

        if (result.status >= 400) {
            return res.status(result.status).json({ error: result.error });
        }
        return res.status(result.status).json(result.data);
    } catch (err) {
        return res.status(500).json({ error: err.message });
    }
});

module.exports = router;
