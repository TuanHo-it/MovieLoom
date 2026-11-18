/**
 * migrations/tests/test_jwt_alignment_e2e.js
 * End-to-End Runtime Integration Test for Cross-Service JWT Alignment (HS512 & HS256).
 *
 * Verifies the complete lifecycle:
 * Identity-style HS512 Token (64-byte key)
 *   -> Ticket Service Create Booking (201 Created)
 *   -> Payment Service Create Payment URL (200 OK)
 *   -> Signed VNPay Sandbox Callback
 *   -> Ticket CONFIRMED / PAID State Machine Transition
 *
 * Also verifies backward compatibility with HS256 tokens and failure modes for disallowed algorithms.
 */

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const http = require('http');
const path = require('path');
const querystring = require('querystring');

// 64-byte test secret (exactly 512 bits, matching runtime deployment secret length)
const DEPLOYMENT_LENGTH_64BYTE_SECRET = '9a2fa593bf921cfc33fa217b4792167a26093b0171cf007bae1b57b4d72e1ef4';
const VNPAY_HASH_SECRET = 'test_vnpay_hash_secret_key_1234567890';
const VNPAY_TMN_CODE = 'DT0K99TT';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = DEPLOYMENT_LENGTH_64BYTE_SECRET;
process.env.INTERNAL_SECRET = 'test_internal_secret_key';
process.env.VNPAY_TMN_CODE = VNPAY_TMN_CODE;
process.env.VNPAY_HASH_SECRET = VNPAY_HASH_SECRET;
process.env.TICKET_TEST_DB_NAME = 'movieloom_ticket_test_db';
process.env.PAYMENT_TEST_DB_NAME = 'movieloom_payment_test_db';
process.env.TEST_DB_NAME = 'movieloom_ticket_test_db';
process.env.DB_PORT = process.env.DB_PORT_HOST || '3307';
process.env.DB_HOST = '127.0.0.1';
process.env.DB_PASSWORD = process.env.DB_PASS || '123456';

const ticketApp = require('../../ticket-service/server');
const paymentApp = require('../../payment-service/server');
const { pool: ticketPool, initDatabase: initTicketDb } = require('../../ticket-service/db');
const { pool: paymentPool, initDatabase: initPaymentDb } = require('../../payment-service/db');
const { ticketClient } = require('../../payment-service/services/ticketClient');

let ticketServer;
let paymentServer;
let ticketUrl;
let paymentUrl;

function generateToken(payload = {}, alg = 'HS512', secret = DEPLOYMENT_LENGTH_64BYTE_SECRET) {
    const headerObj = { alg, typ: 'JWT' };
    const headerB64 = Buffer.from(JSON.stringify(headerObj)).toString('base64url');
    const nowSec = Math.floor(Date.now() / 1000);
    const finalPayload = {
        sub: 'e2e_buyer@movieloom.vn',
        userId: 'buyer_e2e_512',
        role: 'USER',
        fullName: 'E2E Buyer',
        iat: nowSec,
        exp: nowSec + 3600,
        ...payload,
    };
    const payloadB64 = Buffer.from(JSON.stringify(finalPayload)).toString('base64url');
    if (alg === 'none') {
        return `${headerB64}.${payloadB64}.`;
    }
    const hashAlg = alg === 'HS512' ? 'sha512' : (alg === 'HS384' ? 'sha384' : 'sha256');
    const sig = crypto.createHmac(hashAlg, secret).update(`${headerB64}.${payloadB64}`).digest('base64url');
    return `${headerB64}.${payloadB64}.${sig}`;
}

function buildSignedVNPayQuery(params, secret = VNPAY_HASH_SECRET) {
    const sorted = {};
    const keys = Object.keys(params).sort();
    for (const key of keys) {
        sorted[key] = encodeURIComponent(String(params[key])).replace(/%20/g, '+');
    }
    const signData = Object.keys(sorted).map(k => `${k}=${sorted[k]}`).join('&');
    const hmac = crypto.createHmac('sha512', secret);
    const secureHash = hmac.update(Buffer.from(signData, 'utf-8')).digest('hex');
    sorted.vnp_SecureHash = secureHash;
    sorted.vnp_SecureHashType = 'HMACSHA512';
    return Object.keys(sorted).map(k => `${k}=${sorted[k]}`).join('&');
}

function httpRequest(urlStr, options = {}) {
    return new Promise((resolve, reject) => {
        const u = new URL(urlStr);
        const reqOpts = {
            hostname: u.hostname,
            port: u.port,
            path: `${u.pathname}${u.search}`,
            method: options.method || 'GET',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
                ...(options.headers || {}),
            },
        };
        const req = http.request(reqOpts, (res) => {
            let data = '';
            res.on('data', (chunk) => (data += chunk));
            res.on('end', () => {
                let parsed;
                try {
                    parsed = JSON.parse(data);
                } catch {
                    parsed = data;
                }
                resolve({ status: res.statusCode, data: parsed, headers: res.headers });
            });
        });
        req.on('error', reject);
        if (options.body) {
            req.write(typeof options.body === 'string' ? options.body : JSON.stringify(options.body));
        }
        req.end();
    });
}

const TEST_SHOWTIME_ID = 'st_cgv-vincom-ba-trieu_hall-1_550_2026-11-20_1400';

describe('Runtime E2E: JWT Cross-Service Alignment & Transaction Flow', () => {
    before(async () => {
        await initTicketDb();
        await initPaymentDb();

        // Cleanup any previous test seats on TEST_SHOWTIME_ID
        await ticketPool.query(`DELETE FROM booking_seats WHERE showtime_id = ?`, [TEST_SHOWTIME_ID]);
        await ticketPool.query(`DELETE FROM bookings WHERE showtime_id = ?`, [TEST_SHOWTIME_ID]);

        ticketServer = http.createServer(ticketApp);
        await new Promise((res) => ticketServer.listen(0, '127.0.0.1', res));
        const tPort = ticketServer.address().port;
        ticketUrl = `http://127.0.0.1:${tPort}`;

        paymentServer = http.createServer(paymentApp);
        await new Promise((res) => paymentServer.listen(0, '127.0.0.1', res));
        const pPort = paymentServer.address().port;
        paymentUrl = `http://127.0.0.1:${pPort}`;

        process.env.PAYMENT_SERVICE_URL = paymentUrl;
        ticketClient.ticketServiceUrl = ticketUrl;
        ticketClient.baseUrl = ticketUrl;
    });

    after(async () => {
        await ticketPool.query(`DELETE FROM booking_seats WHERE showtime_id = ?`, [TEST_SHOWTIME_ID]);
        await ticketPool.query(`DELETE FROM bookings WHERE showtime_id = ?`, [TEST_SHOWTIME_ID]);
        if (ticketServer) await new Promise((res) => ticketServer.close(res));
        if (paymentServer) await new Promise((res) => paymentServer.close(res));
        await ticketPool.end();
        await paymentPool.end();
    });

    test('Flow 1: Identity HS512 JWT (64-byte key) -> Ticket Booking -> Payment URL -> VNPay Return -> CONFIRMED', async () => {
        const hs512Token = generateToken({ userId: 'buyer_hs512_flow', sub: 'buyer_hs512@movieloom.vn' }, 'HS512');

        // Step 1: Create booking in Ticket Service using HS512 token
        const bookingPayload = {
            showtimeId: TEST_SHOWTIME_ID,
            seats: [{ code: 'A1', type: 'STANDARD', price: 85000 }],
            totalAmount: 85000,
            paymentMethod: 'VNPAY',
        };

        const createRes = await httpRequest(`${ticketUrl}/bookings`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${hs512Token}` },
            body: bookingPayload,
        });

        assert.equal(createRes.status, 201, `Expected 201 from Ticket Service, got ${createRes.status}: ${JSON.stringify(createRes.data)}`);
        assert.equal(createRes.data.success, true);
        const bookingId = createRes.data.booking.id;
        assert.ok(bookingId);

        // Step 2: Create Payment URL in Payment Service using HS512 token
        const payUrlRes = await httpRequest(`${paymentUrl}/payments/create-url`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${hs512Token}` },
            body: { bookingId },
        });

        assert.equal(payUrlRes.status, 200, `Expected 200 from Payment Service, got ${payUrlRes.status}: ${JSON.stringify(payUrlRes.data)}`);
        assert.equal(payUrlRes.data.success, true);
        assert.ok(payUrlRes.data.paymentUrl.includes('vnp_SecureHash='));

        // Extract txnRef generated by Payment Service
        const parsedPayUrl = new URL(payUrlRes.data.paymentUrl);
        const txnRef = parsedPayUrl.searchParams.get('vnp_TxnRef');
        assert.ok(txnRef, 'Expected vnp_TxnRef in generated payment URL');

        // Step 3: Simulate signed VNPay Sandbox callback (SUCCESS)
        const vnpayParams = {
            vnp_Amount: 85000 * 100, // VNPay amount in cents
            vnp_BankCode: 'NCB',
            vnp_BankTranNo: 'VNP_TEST_TXN_512',
            vnp_CardType: 'ATM',
            vnp_OrderInfo: `Thanh toan ve xem phim ${bookingId}`,
            vnp_PayDate: '20261120193000',
            vnp_ResponseCode: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: String(Date.now()),
            vnp_TransactionStatus: '00',
            vnp_TxnRef: txnRef,
        };

        const signedQuery = buildSignedVNPayQuery(vnpayParams);
        const returnRes = await httpRequest(`${paymentUrl}/payments/vnpay-return?${signedQuery}`, {
            method: 'GET',
        });

        assert.equal(returnRes.status, 200, `Expected 200 on VNPay Return, got ${returnRes.status}`);
        assert.equal(returnRes.data.isSuccess, true);

        // Step 4: Verify Ticket Service shows booking CONFIRMED and PAID
        const checkRes = await httpRequest(`${ticketUrl}/bookings/${bookingId}`, {
            method: 'GET',
            headers: { Authorization: `Bearer ${hs512Token}` },
        });

        assert.equal(checkRes.status, 200);
        assert.equal(checkRes.data.status, 'CONFIRMED');
        assert.equal(checkRes.data.paymentStatus, 'PAID');
    });

    test('Flow 2: Backward Compatibility with HS256 Token', async () => {
        const hs256Token = generateToken({ userId: 'buyer_hs256_flow', sub: 'buyer_hs256@movieloom.vn' }, 'HS256');

        const bookingPayload = {
            showtimeId: TEST_SHOWTIME_ID,
            seats: [{ code: 'A2', type: 'STANDARD', price: 85000 }],
            totalAmount: 85000,
            paymentMethod: 'VNPAY',
        };

        const createRes = await httpRequest(`${ticketUrl}/bookings`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${hs256Token}` },
            body: bookingPayload,
        });

        assert.equal(createRes.status, 201);
        assert.equal(createRes.data.success, true);
        const bookingId = createRes.data.booking.id;

        const payUrlRes = await httpRequest(`${paymentUrl}/payments/create-url`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${hs256Token}` },
            body: { bookingId },
        });

        assert.equal(payUrlRes.status, 200);
        assert.equal(payUrlRes.data.success, true);
    });

    test('Flow 3: Security Guards (Rejected Tokens)', async () => {
        // Disallowed algorithm (HS384)
        const hs384Token = generateToken({}, 'HS384');
        const res384 = await httpRequest(`${ticketUrl}/bookings`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${hs384Token}` },
            body: {},
        });
        assert.equal(res384.status, 401);

        // Algorithm "none"
        const noneToken = generateToken({}, 'none');
        const resNone = await httpRequest(`${paymentUrl}/payments/create-url`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${noneToken}` },
            body: { bookingId: 'any' },
        });
        assert.equal(resNone.status, 401);

        // Wrong secret
        const badSecretToken = generateToken({}, 'HS512', 'wrong_secret_key_padding_must_be_64_bytes_00000000000000000000000000000');
        const resBadSecret = await httpRequest(`${ticketUrl}/bookings`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${badSecretToken}` },
            body: {},
        });
        assert.equal(resBadSecret.status, 401);
    });
});
