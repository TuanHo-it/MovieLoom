/**
 * test/payment-service.test.js - Automated Test Suite for Payment Microservice (Port 8004)
 *
 * Covers:
 * 1. Payment URL Generation & Trusted Pricing (5 tests)
 * 2. VNPay Signature & Checksum Verification (4 tests)
 * 3. Return URL Callback & Inter-Service Synchronization (4 tests)
 * 4. VNPay IPN Webhook Protocol & Idempotency (4 tests)
 * 5. Failure Recovery, Ticket Outage & Reconciliation (3 tests)
 * 6. Late Callback & State Machine Integrity (2 tests)
 *
 * Total: 22 comprehensive integration tests with real HTTP and isolated database.
 */

// Ensure Isolated Test Environment
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
process.env.NODE_ENV = 'test';
process.env.TICKET_TEST_DB_NAME = process.env.TICKET_TEST_DB_NAME || 'movieloom_ticket_test_db';
process.env.PAYMENT_TEST_DB_NAME = process.env.PAYMENT_TEST_DB_NAME || 'movieloom_payment_test_db';
process.env.TEST_DB_NAME = process.env.PAYMENT_TEST_DB_NAME;
process.env.DB_PORT = process.env.DB_PORT_HOST || process.env.DB_PORT || '3307';
process.env.DB_HOST = process.env.DB_HOST || '127.0.0.1';
process.env.DB_PASSWORD = process.env.DB_PASSWORD || process.env.DB_PASS || '123456';
process.env.JWT_SECRET = 'test_jwt_secret_must_be_at_least_32_bytes_long_12345';
process.env.INTERNAL_SECRET = 'test_internal_secret_key';
process.env.VNPAY_TMN_CODE = 'DT0K99TT';
process.env.VNPAY_HASH_SECRET = 'test_vnpay_hash_secret_key_1234567890';

const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const http = require('http');
const qs = require('qs');

// Import Ticket Service and Payment Service apps
const ticketApp = require('../../ticket-service/server');
const { pool: ticketPool, initDatabase: initTicketDb } = require('../../ticket-service/db');
const paymentApp = require('../server');
const { pool: paymentPool, initDatabase: initPaymentDb } = require('../db');
const { ticketClient, TicketClient } = require('../services/ticketClient');
const { reconcilePendingTransactions } = require('../services/paymentService');
const { JWT_SECRET, VNPAY_TMN_CODE, VNPAY_HASH_SECRET } = require('../config/env');

let ticketServer;
let paymentServer;
let ticketBaseUrl;
let paymentBaseUrl;
const testBookingIds = new Set();
const testTxnIds = new Set();

// Helpers

function createJwt(payload = {}, secret = JWT_SECRET, alg = 'HS256') {
    const headerObj = { alg, typ: 'JWT' };
    const headerB64 = Buffer.from(JSON.stringify(headerObj)).toString('base64url');

    const nowSec = Math.floor(Date.now() / 1000);
    const defaultPayload = {
        sub: 'buyer@example.com',
        userId: 'buyer_101',
        role: 'USER',
        fullName: 'Payment Tester',
        iat: nowSec,
        exp: nowSec + 3600,
    };
    const finalPayload = { ...defaultPayload, ...payload };
    const payloadB64 = Buffer.from(JSON.stringify(finalPayload)).toString('base64url');

    if (alg === 'none') {
        return `${headerB64}.${payloadB64}.`;
    }

    const hmacAlgo = alg === 'HS512' ? 'sha512' : (alg === 'HS384' ? 'sha384' : 'sha256');
    const hmac = crypto.createHmac(hmacAlgo, secret);
    const signature = hmac.update(`${headerB64}.${payloadB64}`).digest('base64url');
    return `${headerB64}.${payloadB64}.${signature}`;
}

function buildSignedVNPayQuery(params, secret = VNPAY_HASH_SECRET) {
    const sorted = {};
    const keys = Object.keys(params).sort();
    for (const key of keys) {
        sorted[key] = encodeURIComponent(String(params[key])).replace(/%20/g, '+');
    }
    const signData = qs.stringify(sorted, { encode: false });
    const hmac = crypto.createHmac('sha512', secret);
    const secureHash = hmac.update(Buffer.from(signData, 'utf-8')).digest('hex');
    sorted.vnp_SecureHash = secureHash;
    sorted.vnp_SecureHashType = 'HMACSHA512';
    return qs.stringify(sorted, { encode: false });
}

async function request(baseUrl, path, options = {}) {
    const url = `${baseUrl}${path}`;
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    const fetchOptions = {
        method: options.method || 'GET',
        headers,
    };
    if (options.body) {
        fetchOptions.body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
    }
    const res = await fetch(url, fetchOptions);
    let data;
    try {
        data = await res.json();
    } catch {
        data = null;
    }
    return { status: res.status, headers: res.headers, data };
}

const tomorrowStr = new Date(Date.now() + 86400000 * 2).toISOString().split('T')[0];
const TEST_SHOWTIME_ID = `st_cgv-vincom-ba-trieu_hall-1_550_${tomorrowStr}_1400`;

// Setup and Teardown

before(async () => {
    // 1. Khoi tao DB schemas tren movieloom_test_db
    await initTicketDb();
    await initPaymentDb();

    // 2. Khoi dong Ticket Service tren port dong
    ticketServer = http.createServer(ticketApp);
    await new Promise((resolve) => ticketServer.listen(0, '127.0.0.1', resolve));
    const ticketPort = ticketServer.address().port;
    ticketBaseUrl = `http://127.0.0.1:${ticketPort}`;

    // Cap nhat URL Ticket Service cho Payment Service client
    ticketClient.baseUrl = ticketBaseUrl;

    // 3. Khoi dong Payment Service tren port dong
    paymentServer = http.createServer(paymentApp);
    await new Promise((resolve) => paymentServer.listen(0, '127.0.0.1', resolve));
    const paymentPort = paymentServer.address().port;
    paymentBaseUrl = `http://127.0.0.1:${paymentPort}`;

    // Ket noi bien moi truong cho Ticket Service compatibility adapter
    process.env.PAYMENT_SERVICE_URL = paymentBaseUrl;

    console.log(`[TEST INTEGRATION] Ticket Service: ${ticketBaseUrl}, Payment Service: ${paymentBaseUrl}`);
});

after(async () => {
    // Don dep records test
    if (testBookingIds.size > 0) {
        const bIds = Array.from(testBookingIds);
        await ticketPool.query('DELETE FROM booking_seats WHERE booking_id IN (?)', [bIds]);
        await ticketPool.query('DELETE FROM bookings WHERE id IN (?)', [bIds]);
        await paymentPool.query('DELETE FROM payment_transactions WHERE booking_id IN (?)', [bIds]);
    }
    if (ticketServer) await new Promise((res) => ticketServer.close(res));
    if (paymentServer) await new Promise((res) => paymentServer.close(res));
    await ticketPool.end();
    await paymentPool.end();
});

// Helper: Tao 1 booking hop le tu Ticket Service
async function createTestBooking(token, seatCode = 'E1', amount = 85000) {
    const res = await request(ticketBaseUrl, '/bookings', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: {
            showtimeId: TEST_SHOWTIME_ID,
            seats: [{ code: seatCode, type: 'STANDARD', price: amount }],
            totalAmount: amount,
            paymentMethod: 'VNPAY',
        },
    });
    if (res.status === 201) {
        testBookingIds.add(res.data.booking.id);
        return {
            ...res.data.booking,
            paymentUrl: res.data.paymentUrl || null,
        };
    }
    throw new Error(`Failed to create test booking: ${JSON.stringify(res.data)}`);
}

// SUITE 1: Payment URL Generation & Trusted Pricing

describe('1. Payment URL Generation & Trusted Pricing', () => {
    let buyerToken;
    let otherToken;
    let testBooking;

    before(async () => {
        buyerToken = createJwt({ userId: 'buyer_1', sub: 'buyer1@example.com' });
        otherToken = createJwt({ userId: 'intruder', sub: 'intruder@example.com' });
        testBooking = await createTestBooking(buyerToken, 'E1', 85000);
    });

    test('ok 1 - Sinh URL thanh toán VNPay Sandbox thành công với đầy đủ chữ ký số', async () => {
        const res = await request(paymentBaseUrl, '/payments/create-url', {
            method: 'POST',
            headers: { Authorization: `Bearer ${buyerToken}` },
            body: { bookingId: testBooking.id },
        });
        assert.equal(res.status, 200);
        assert.equal(res.data.success, true);
        assert.equal(res.data.bookingId, testBooking.id);
        assert.equal(res.data.totalAmount, 85000);
        assert.ok(res.data.paymentUrl.includes('vnp_SecureHash='));
        assert.ok(res.data.paymentUrl.includes('vnp_TxnRef=TX'));
    });

    test('ok 2 - Chặn tạo payment URL cho đơn vé của người khác (IDOR Protection) (403)', async () => {
        const res = await request(paymentBaseUrl, '/payments/create-url', {
            method: 'POST',
            headers: { Authorization: `Bearer ${otherToken}` },
            body: { bookingId: testBooking.id },
        });
        assert.equal(res.status, 403);
    });

    test('ok 3 - Từ chối khi thiếu bookingId (400 Bad Request)', async () => {
        const res = await request(paymentBaseUrl, '/payments/create-url', {
            method: 'POST',
            headers: { Authorization: `Bearer ${buyerToken}` },
            body: {},
        });
        assert.equal(res.status, 400);
    });

    test('ok 4 - Từ chối tạo payment URL cho booking không tồn tại (404 Not Found)', async () => {
        const res = await request(paymentBaseUrl, '/payments/create-url', {
            method: 'POST',
            headers: { Authorization: `Bearer ${buyerToken}` },
            body: { bookingId: 'NON_EXISTENT_BK_999' },
        });
        assert.equal(res.status, 404);
    });

    test('ok 5 - Bản ghi giao dịch được lưu trong payment_transactions với trạng thái INITIATED', async () => {
        const [rows] = await paymentPool.query(
            'SELECT * FROM payment_transactions WHERE booking_id = ? AND status = "INITIATED"',
            [testBooking.id]
        );
        assert.ok(rows.length >= 1);
        assert.equal(rows[0].booking_id, testBooking.id);
        assert.equal(Number(rows[0].amount), 85000);
    });

    test('ok 6 - Chấp nhận JWT HS256 hợp lệ khi tạo payment URL (200 OK)', async () => {
        const hs256Token = createJwt({ userId: 'buyer_1', sub: 'buyer1@example.com' }, JWT_SECRET, 'HS256');
        const res = await request(paymentBaseUrl, '/payments/create-url', {
            method: 'POST',
            headers: { Authorization: `Bearer ${hs256Token}` },
            body: { bookingId: testBooking.id },
        });
        assert.equal(res.status, 200);
        assert.equal(res.data.success, true);
    });

    test('ok 7 - Chấp nhận JWT HS512 hợp lệ khi tạo payment URL (JWT Alignment)', async () => {
        const hs512Token = createJwt({ userId: 'buyer_1', sub: 'buyer1@example.com' }, JWT_SECRET, 'HS512');
        const res = await request(paymentBaseUrl, '/payments/create-url', {
            method: 'POST',
            headers: { Authorization: `Bearer ${hs512Token}` },
            body: { bookingId: testBooking.id },
        });
        assert.equal(res.status, 200);
        assert.equal(res.data.success, true);
        assert.ok(res.data.paymentUrl.includes('vnp_SecureHash='));
    });

    test('ok 8 - Từ chối request không có Authorization Header trên endpoint bảo vệ (401)', async () => {
        const res = await request(paymentBaseUrl, '/payments/create-url', {
            method: 'POST',
            body: { bookingId: testBooking.id },
        });
        assert.equal(res.status, 401);
    });

    test('ok 9 - Từ chối JWT đã hết hạn (expired) (401)', async () => {
        const expiredToken = createJwt({ exp: Math.floor(Date.now() / 1000) - 60 });
        const res = await request(paymentBaseUrl, '/payments/create-url', {
            method: 'POST',
            headers: { Authorization: `Bearer ${expiredToken}` },
            body: { bookingId: testBooking.id },
        });
        assert.equal(res.status, 401);
    });

    test('ok 10 - Từ chối JWT thuật toán alg: "none" (401)', async () => {
        const noneToken = createJwt({}, JWT_SECRET, 'none');
        const res = await request(paymentBaseUrl, '/payments/create-url', {
            method: 'POST',
            headers: { Authorization: `Bearer ${noneToken}` },
            body: { bookingId: testBooking.id },
        });
        assert.equal(res.status, 401);
    });

    test('ok 11 - Từ chối JWT sử dụng thuật toán ngoài allowlist (ví dụ HS384) (401)', async () => {
        const hs384Token = createJwt({}, JWT_SECRET, 'HS384');
        const res = await request(paymentBaseUrl, '/payments/create-url', {
            method: 'POST',
            headers: { Authorization: `Bearer ${hs384Token}` },
            body: { bookingId: testBooking.id },
        });
        assert.equal(res.status, 401);
    });

    test('ok 12 - Từ chối JWT có payload bị sửa đổi sau khi ký (Tampered Payload) (401)', async () => {
        const validToken = createJwt({ userId: 'buyer_1' }, JWT_SECRET, 'HS256');
        const parts = validToken.split('.');
        const tamperedPayload = Buffer.from(JSON.stringify({
            sub: 'attacker@evil.com',
            userId: 'buyer_1',
            role: 'ADMIN',
            exp: Math.floor(Date.now() / 1000) + 3600,
        })).toString('base64url');
        const tamperedToken = `${parts[0]}.${tamperedPayload}.${parts[2]}`;
        const res = await request(paymentBaseUrl, '/payments/create-url', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tamperedToken}` },
            body: { bookingId: testBooking.id },
        });
        assert.equal(res.status, 401);
    });

    test('ok 13 - Từ chối JWT đổi header sang HS512 nhưng chữ ký là của HS256 (Algorithm Confusion) (401)', async () => {
        const hs256Token = createJwt({ userId: 'buyer_1' }, JWT_SECRET, 'HS256');
        const parts = hs256Token.split('.');
        const newHeaderB64 = Buffer.from(JSON.stringify({ alg: 'HS512', typ: 'JWT' })).toString('base64url');
        const confusedToken = `${newHeaderB64}.${parts[1]}.${parts[2]}`;
        const res = await request(paymentBaseUrl, '/payments/create-url', {
            method: 'POST',
            headers: { Authorization: `Bearer ${confusedToken}` },
            body: { bookingId: testBooking.id },
        });
        assert.equal(res.status, 401);
    });

    test('ok 14 - Từ chối JWT sai định dạng không đủ 3 phần (401)', async () => {
        const malformedTokens = ['malformed.token', 'just_a_string', 'a.b.c.d'];
        for (const badToken of malformedTokens) {
            const res = await request(paymentBaseUrl, '/payments/create-url', {
                method: 'POST',
                headers: { Authorization: `Bearer ${badToken}` },
                body: { bookingId: testBooking.id },
            });
            assert.equal(res.status, 401);
        }
    });
});

// SUITE 2: VNPay Signature & Checksum Verification

describe('2. VNPay Signature & Checksum Verification', () => {
    let buyerToken;
    let testBooking;

    before(async () => {
        buyerToken = createJwt({ userId: 'buyer_sig', sub: 'buyersig@example.com' });
        testBooking = await createTestBooking(buyerToken, 'E2', 85000);
    });

    test('ok 1 - Từ chối callback có chữ ký bị giả mạo (Invalid Checksum) (400)', async () => {
        const badQuery = `vnp_TxnRef=${testBooking.id}&vnp_Amount=8500000&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TmnCode=${VNPAY_TMN_CODE}&vnp_SecureHash=INVALID_HASH_VALUE`;
        const res = await request(paymentBaseUrl, `/payments/vnpay-return?${badQuery}`);
        assert.equal(res.status, 400);
        assert.equal(res.data.isVerified, false);
    });

    test('ok 2 - Từ chối callback khi mã vnp_TmnCode không khớp cấu hình (400)', async () => {
        const rawParams = {
            vnp_TxnRef: testBooking.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: 'WRONG_TMN_CODE',
            vnp_TransactionNo: '998877',
        };
        const query = buildSignedVNPayQuery(rawParams);
        const res = await request(paymentBaseUrl, `/payments/vnpay-return?${query}`);
        assert.equal(res.status, 400);
        assert.equal(res.data.isVerified, false);
    });

    test('ok 3 - Từ chối callback khi số tiền thanh toán không khớp với đơn vé (Amount Mismatch) (400)', async () => {
        const rawParams = {
            vnp_TxnRef: testBooking.id,
            vnp_Amount: 5000000, // 50.000 VND != 85.000 VND
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: '998878',
        };
        const query = buildSignedVNPayQuery(rawParams);
        const res = await request(paymentBaseUrl, `/payments/vnpay-return?${query}`);
        assert.equal(res.status, 400);
        assert.match(res.data.error, /không khớp/i);
    });

    test('ok 4 - Xử lý giao dịch nghi vấn / chưa hoàn tất (TransactionStatus != 00): không xác nhận vé', async () => {
        const rawParams = {
            vnp_TxnRef: testBooking.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '01', // 01 = Chua hoan tat
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: '998879',
        };
        const query = buildSignedVNPayQuery(rawParams);
        const res = await request(paymentBaseUrl, `/payments/vnpay-return?${query}`);
        assert.equal(res.data.isSuccess, false);

        // Don ve ben Ticket Service khong bi doi CONFIRMED
        const [bRows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [testBooking.id]);
        assert.equal(bRows[0].status, 'PENDING_PAYMENT');
        assert.equal(bRows[0].payment_status, 'UNPAID');
    });
});

// SUITE 3: Return URL Callback & Inter-Service Synchronization

describe('3. Return URL Callback & Inter-Service Synchronization', () => {
    let buyerToken;
    let testBooking;
    let validTxnNo;

    before(async () => {
        buyerToken = createJwt({ userId: 'buyer_sync', sub: 'sync@example.com' });
        testBooking = await createTestBooking(buyerToken, 'E3', 85000);
        validTxnNo = `TXN_SYNC_${Date.now()}`;
    });

    test('ok 1 - Thanh toán thành công: Cập nhật Payment DB và đồng bộ sang Ticket Service', async () => {
        const rawParams = {
            vnp_TxnRef: testBooking.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: validTxnNo,
            vnp_BankCode: 'NCB',
            vnp_PayDate: '20261114150000',
            vnp_OrderInfo: 'Thanh toan ve test',
        };
        const query = buildSignedVNPayQuery(rawParams);
        const res = await request(paymentBaseUrl, `/payments/vnpay-return?${query}`);

        assert.equal(res.status, 200);
        assert.equal(res.data.success, true);
        assert.equal(res.data.isSuccess, true);
        assert.equal(res.data.booking.status, 'CONFIRMED');
        assert.equal(res.data.booking.paymentStatus, 'PAID');

        // 1. Kiem tra CSDL Payment Service
        const [pRows] = await paymentPool.query(
            'SELECT * FROM payment_transactions WHERE payment_transaction_no = ?',
            [validTxnNo]
        );
        assert.equal(pRows.length, 1);
        assert.equal(pRows[0].status, 'SUCCESS');
        assert.equal(pRows[0].ticket_synced, 1);

        // 2. Kiem tra CSDL Ticket Service (bookings & booking_seats)
        const [tRows] = await ticketPool.query('SELECT status, payment_status, payment_transaction_no FROM bookings WHERE id = ?', [testBooking.id]);
        assert.equal(tRows[0].status, 'CONFIRMED');
        assert.equal(tRows[0].payment_status, 'PAID');
        assert.equal(tRows[0].payment_transaction_no, validTxnNo);

        const [sRows] = await ticketPool.query('SELECT status FROM booking_seats WHERE booking_id = ?', [testBooking.id]);
        assert.equal(sRows[0].status, 'CONFIRMED');
    });

    test('ok 2 - Idempotency: Gửi lại callback Return lần thứ hai không gây lỗi và giữ nguyên trạng thái', async () => {
        const rawParams = {
            vnp_TxnRef: testBooking.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: validTxnNo,
            vnp_BankCode: 'NCB',
        };
        const query = buildSignedVNPayQuery(rawParams);
        const res = await request(paymentBaseUrl, `/payments/vnpay-return?${query}`);

        assert.equal(res.status, 200);
        assert.equal(res.data.isSuccess, true);
        assert.match(res.data.message, /đã được xác nhận/i);
    });

    test('ok 3 - Xử lý khách hàng hủy giao dịch tại cổng VNPay (ResponseCode = 24): Hủy vé và giải phóng ghế', async () => {
        const cancelBooking = await createTestBooking(buyerToken, 'E4', 85000);
        const attemptId = new URL(cancelBooking.paymentUrl).searchParams.get('vnp_TxnRef');
        const rawParams = {
            vnp_TxnRef: attemptId,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '24',
            vnp_TransactionStatus: '02',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: `TXN_CANCEL_${Date.now()}`,
        };
        const query = buildSignedVNPayQuery(rawParams);
        const res = await request(paymentBaseUrl, `/payments/vnpay-return?${query}`);

        assert.equal(res.data.isSuccess, false);
        assert.equal(res.data.booking.status, 'CANCELLED');
        assert.equal(res.data.booking.paymentStatus, 'FAILED');

        // Ghe ben Ticket Service phai duoc giai phong (CANCELLED)
        const [sRows] = await ticketPool.query('SELECT status FROM booking_seats WHERE booking_id = ?', [cancelBooking.id]);
        assert.equal(sRows[0].status, 'CANCELLED');
    });

    test('ok 4 - Bảo vệ đơn vé đã PAID trước callback hủy đến muộn', async () => {
        // Gui callback huy cho don testBooking da PAID o ok 1
        const rawParams = {
            vnp_TxnRef: testBooking.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '24',
            vnp_TransactionStatus: '02',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: `TXN_LATE_FAIL_${Date.now()}`,
        };
        const query = buildSignedVNPayQuery(rawParams);
        const res = await request(paymentBaseUrl, `/payments/vnpay-return?${query}`);

        assert.equal(res.data.isSuccess, true);
        assert.match(res.data.message, /đã được (xác nhận|thanh toán)/i);

        // Trang thai ve van phai la CONFIRMED / PAID
        const [bRows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [testBooking.id]);
        assert.equal(bRows[0].status, 'CONFIRMED');
        assert.equal(bRows[0].payment_status, 'PAID');
    });
});

// SUITE 4: VNPay IPN Webhook Protocol & Idempotency

describe('4. VNPay IPN Webhook Protocol & Idempotency', () => {
    let buyerToken;
    let ipnBooking;

    before(async () => {
        buyerToken = createJwt({ userId: 'buyer_ipn', sub: 'ipn@example.com' });
        ipnBooking = await createTestBooking(buyerToken, 'E5', 85000);
    });

    test('ok 1 - IPN Webhook trả về chuẩn VNPay { RspCode: "00", Message: "Confirm Success" }', async () => {
        const rawParams = {
            vnp_TxnRef: ipnBooking.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: `TXN_IPN_${Date.now()}`,
            vnp_BankCode: 'NCB',
        };
        const query = buildSignedVNPayQuery(rawParams);
        const res = await request(paymentBaseUrl, `/payments/vnpay-ipn?${query}`);

        assert.equal(res.status, 200);
        assert.equal(res.data.RspCode, '00');
        assert.equal(res.data.Message, 'Confirm Success');

        // Kiem tra Ticket Service
        const [bRows] = await ticketPool.query('SELECT status FROM bookings WHERE id = ?', [ipnBooking.id]);
        assert.equal(bRows[0].status, 'CONFIRMED');
    });

    test('ok 2 - IPN Webhook phản hồi { RspCode: "02" } (Order already confirmed) khi gửi lại lần 2', async () => {
        const rawParams = {
            vnp_TxnRef: ipnBooking.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: `TXN_IPN_DUP_${Date.now()}`,
        };
        const query = buildSignedVNPayQuery(rawParams);
        const res = await request(paymentBaseUrl, `/payments/vnpay-ipn?${query}`);

        assert.equal(res.status, 200);
        assert.equal(res.data.RspCode, '02');
    });

    test('ok 3 - IPN Webhook phản hồi { RspCode: "97" } (Invalid Checksum) khi chữ ký sai', async () => {
        const query = `vnp_TxnRef=${ipnBooking.id}&vnp_Amount=8500000&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TmnCode=${VNPAY_TMN_CODE}&vnp_SecureHash=BAD_CHECKSUM`;
        const res = await request(paymentBaseUrl, `/payments/vnpay-ipn?${query}`);

        assert.equal(res.status, 200);
        assert.equal(res.data.RspCode, '97');
    });

    test('ok 4 - IPN Webhook phản hồi { RspCode: "04" } (Invalid amount) khi số tiền sai', async () => {
        const freshBooking = await createTestBooking(buyerToken, 'E6', 85000);
        const rawParams = {
            vnp_TxnRef: freshBooking.id,
            vnp_Amount: 9999900,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: `TXN_IPN_AMT_${Date.now()}`,
        };
        const query = buildSignedVNPayQuery(rawParams);
        const res = await request(paymentBaseUrl, `/payments/vnpay-ipn?${query}`);

        assert.equal(res.status, 200);
        assert.equal(res.data.RspCode, '04');
    });
});

// SUITE 5: Failure Recovery, Ticket Outage & Reconciliation

describe('5. Failure Recovery, Ticket Outage & Reconciliation', () => {
    let buyerToken;
    let recoveryBooking;
    let outageTxnNo;

    before(async () => {
        buyerToken = createJwt({ userId: 'buyer_rec', sub: 'recovery@example.com' });
        recoveryBooking = await createTestBooking(buyerToken, 'F1', 85000);
        outageTxnNo = `TXN_OUTAGE_${Date.now()}`;

        // Khoi tao payment attempt de luu vao CSDL cuc bo cua Payment Service
        await request(paymentBaseUrl, '/payments/create-url', {
            method: 'POST',
            headers: { Authorization: `Bearer ${buyerToken}` },
            body: { bookingId: recoveryBooking.id },
        });
    });

    test('ok 1 - Khi Ticket Service tạm thời không phản hồi: Payment lưu SUCCESS bền vững và đánh dấu ticket_synced = FALSE', async () => {
        // Gia lap Ticket Service tam thoi bi loi bang cach tro client toi port khong ton tai
        const originalBaseUrl = ticketClient.baseUrl;
        try {
            ticketClient.baseUrl = 'http://127.0.0.1:49999'; // Port chet

            const rawParams = {
                vnp_TxnRef: recoveryBooking.id,
                vnp_Amount: 8500000,
                vnp_ResponseCode: '00',
                vnp_TransactionStatus: '00',
                vnp_TmnCode: VNPAY_TMN_CODE,
                vnp_TransactionNo: outageTxnNo,
                vnp_BankCode: 'NCB',
                vnp_PayDate: '20261114160000',
            };
            const query = buildSignedVNPayQuery(rawParams);

            // Callback return van tra ve 200 cho nguoi dung va khong lam crash Payment Service
            const res = await request(paymentBaseUrl, `/payments/vnpay-return?${query}`);
            assert.equal(res.status, 200);
            assert.equal(res.data.success, true);

            // Kiem tra database Payment Service: status = SUCCESS, ticket_synced = 0
            const [rows] = await paymentPool.query(
                'SELECT status, ticket_synced FROM payment_transactions WHERE payment_transaction_no = ?',
                [outageTxnNo]
            );
            assert.equal(rows.length, 1);
            assert.equal(rows[0].status, 'SUCCESS');
            assert.equal(rows[0].ticket_synced, 0);
        } finally {
            // Luon khoi phuc URL that cua Ticket Service
            ticketClient.baseUrl = originalBaseUrl;
        }
    });

    test('ok 2 - Chạy Reconciliation Worker: Đồng bộ thành công bản ghi đang chờ và cập nhật ticket_synced = TRUE', async () => {
        // Chay worker doi soat
        await reconcilePendingTransactions();

        // Kiem tra Payment DB: ticket_synced da duoc cap nhat thanh 1
        const [pRows] = await paymentPool.query(
            'SELECT ticket_synced FROM payment_transactions WHERE payment_transaction_no = ?',
            [outageTxnNo]
        );
        assert.equal(pRows[0].ticket_synced, 1);

        // Kiem tra Ticket DB: booking da duoc xac nhan CONFIRMED / PAID
        const [tRows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [recoveryBooking.id]);
        assert.equal(tRows[0].status, 'CONFIRMED');
        assert.equal(tRows[0].payment_status, 'PAID');
    });

    test('ok 3 - Endpoint /payments/reconcile yêu cầu quyền xác thực (403 khi không có secret/admin)', async () => {
        const res = await request(paymentBaseUrl, '/payments/reconcile', { method: 'POST' });
        assert.equal(res.status, 403);

        const resAuthed = await request(paymentBaseUrl, '/payments/reconcile', {
            method: 'POST',
            headers: { 'X-Internal-Secret': process.env.INTERNAL_SECRET },
        });
        assert.equal(resAuthed.status, 200);
        assert.equal(resAuthed.data.success, true);
    });
});

// SUITE 6: Late Callback & State Machine Integrity

describe('6. Late Callback & State Machine Integrity', () => {
    let buyerToken;
    let lateBooking;

    before(async () => {
        buyerToken = createJwt({ userId: 'buyer_late', sub: 'late@example.com' });
        lateBooking = await createTestBooking(buyerToken, 'F2', 85000);

        // Huy booking truoc khi callback den
        await request(ticketBaseUrl, `/bookings/${lateBooking.id}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${buyerToken}` },
        });
    });

    test('ok 1 - Booking đã CANCELLED: Callback SUCCESS đến muộn bị từ chối và KHÔNG cấp lại vé đã hủy (400)', async () => {
        const rawParams = {
            vnp_TxnRef: lateBooking.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: `TXN_LATE_ON_CANCELLED_${Date.now()}`,
        };
        const query = buildSignedVNPayQuery(rawParams);
        const res = await request(paymentBaseUrl, `/payments/vnpay-return?${query}`);

        assert.equal(res.status, 400);
        assert.match(res.data.error, /đã bị hủy trước đó/i);

        // Kiem tra Ticket Service: trang thai van giu nguyen CANCELLED
        const [bRows] = await ticketPool.query('SELECT status FROM bookings WHERE id = ?', [lateBooking.id]);
        assert.equal(bRows[0].status, 'CANCELLED');
    });

    test('ok 2 - API nội bộ /internal/bookings/:id của Ticket Service từ chối xác nhận thanh toán cho đơn đã CANCELLED', async () => {
        const res = await request(ticketBaseUrl, `/internal/bookings/${lateBooking.id}/confirm-payment`, {
            method: 'POST',
            headers: { 'X-Internal-Secret': process.env.INTERNAL_SECRET },
            body: {
                paymentTransactionNo: 'TXN_FAKE',
                paymentStatus: 'PAID',
                bookingStatus: 'CONFIRMED',
            },
        });
        assert.equal(res.status, 400);
        assert.equal(res.data.isCancelled, true);
    });
});

// SUITE 7: Targeted Regression: State Preservation & Single Processor

describe('7. Targeted Regression: State Preservation & Single Processor', () => {
    let buyerToken;

    before(async () => {
        buyerToken = createJwt({ userId: 'buyer_r32', sub: 'r32@example.com' });
    });

    test('ok 1 - Ghế mới luôn giữ status = PENDING_PAYMENT, booking status = PENDING_PAYMENT / UNPAID', async () => {
        const freshBooking = await createTestBooking(buyerToken, 'G1', 85000);

        // 1. Kiem tra bang bookings
        const [bRows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [freshBooking.id]);
        assert.equal(bRows.length, 1);
        assert.equal(bRows[0].status, 'PENDING_PAYMENT');
        assert.equal(bRows[0].payment_status, 'UNPAID');

        // 2. Kiem tra bang booking_seats: status bat buoc la PENDING_PAYMENT (khong dung LOCKED)
        const [sRows] = await ticketPool.query('SELECT status FROM booking_seats WHERE booking_id = ?', [freshBooking.id]);
        assert.equal(sRows.length, 1);
        assert.equal(sRows[0].status, 'PENDING_PAYMENT');
    });

    test('ok 2 - Thanh toán thành công chuyển cả booking và ghế sang CONFIRMED, payment_status = PAID', async () => {
        const successBooking = await createTestBooking(buyerToken, 'G2', 85000);
        const txnNo = `TXN_R32_SUCCESS_${Date.now()}`;

        const rawParams = {
            vnp_TxnRef: successBooking.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnNo,
            vnp_BankCode: 'NCB',
            vnp_PayDate: '20261114170000',
        };
        const query = buildSignedVNPayQuery(rawParams);
        const res = await request(paymentBaseUrl, `/payments/vnpay-return?${query}`);

        assert.equal(res.status, 200);
        assert.equal(res.data.isSuccess, true);

        // Kiem tra bookings
        const [bRows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [successBooking.id]);
        assert.equal(bRows[0].status, 'CONFIRMED');
        assert.equal(bRows[0].payment_status, 'PAID');

        // Kiem tra booking_seats: status bat buoc la CONFIRMED (khong dung BOOKED)
        const [sRows] = await ticketPool.query('SELECT status FROM booking_seats WHERE booking_id = ?', [successBooking.id]);
        assert.equal(sRows[0].status, 'CONFIRMED');
    });

    test('ok 3 - Hủy giao dịch dứt khoát chuyển cả booking và ghế sang CANCELLED, payment_status = FAILED', async () => {
        const cancelBooking = await createTestBooking(buyerToken, 'G3', 85000);
        const attemptId = new URL(cancelBooking.paymentUrl).searchParams.get('vnp_TxnRef');
        const txnNo = `TXN_R32_CANCEL_${Date.now()}`;

        const rawParams = {
            vnp_TxnRef: attemptId,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '24',
            vnp_TransactionStatus: '02',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnNo,
        };
        const query = buildSignedVNPayQuery(rawParams);
        const res = await request(paymentBaseUrl, `/payments/vnpay-return?${query}`);

        assert.equal(res.data.isSuccess, false);

        // Kiem tra bookings
        const [bRows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [cancelBooking.id]);
        assert.equal(bRows[0].status, 'CANCELLED');
        assert.equal(bRows[0].payment_status, 'FAILED');

        // Kiem tra booking_seats: status bat buoc la CANCELLED
        const [sRows] = await ticketPool.query('SELECT status FROM booking_seats WHERE booking_id = ?', [cancelBooking.id]);
        assert.equal(sRows[0].status, 'CANCELLED');
    });

    test('ok 4 - Callback trùng lặp KHÔNG làm mất ticket_synced=true', async () => {
        const dupBooking = await createTestBooking(buyerToken, 'G4', 85000);
        const dupTxnNo = `TXN_DUP_SYNC_${Date.now()}`;

        const rawParams = {
            vnp_TxnRef: dupBooking.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: dupTxnNo,
            vnp_BankCode: 'NCB',
        };
        const query = buildSignedVNPayQuery(rawParams);

        // Callback 1
        const res1 = await request(paymentBaseUrl, `/payments/vnpay-return?${query}`);
        assert.equal(res1.status, 200);

        // Kiem tra ticket_synced = 1
        const [pRows1] = await paymentPool.query(
            'SELECT id, ticket_synced FROM payment_transactions WHERE payment_transaction_no = ?',
            [dupTxnNo]
        );
        assert.equal(pRows1.length, 1);
        assert.equal(pRows1[0].ticket_synced, 1);
        const firstTxnId = pRows1[0].id;

        // Callback 2 trung lap (IPN hoac retry)
        const res2 = await request(paymentBaseUrl, `/payments/vnpay-return?${query}`);
        assert.equal(res2.status, 200);

        // Kiem tra ticket_synced van la 1 va id ban ghi khong bi thay doi
        const [pRows2] = await paymentPool.query(
            'SELECT id, ticket_synced FROM payment_transactions WHERE payment_transaction_no = ?',
            [dupTxnNo]
        );
        assert.equal(pRows2.length, 1);
        assert.equal(pRows2[0].ticket_synced, 1);
        assert.equal(pRows2[0].id, firstTxnId);
    });

    test('ok 5 - Lỗi ghi payment transaction không tạo payment URL thành công (Fail-fast 500)', async () => {
        const failBooking = await createTestBooking(buyerToken, 'G5', 85000);

        const originalQuery = paymentPool.query.bind(paymentPool);
        paymentPool.query = async (...args) => {
            if (typeof args[0] === 'string' && args[0].includes('INSERT INTO payment_transactions') && args[0].includes('INITIATED')) {
                throw new Error('Simulated DB disk failure on payment transaction insert');
            }
            return originalQuery(...args);
        };

        try {
            const res = await request(paymentBaseUrl, '/payments/create-url', {
                method: 'POST',
                headers: { Authorization: `Bearer ${buyerToken}` },
                body: { bookingId: failBooking.id },
            });

            assert.equal(res.status, 500);
            assert.equal(res.data.paymentUrl, undefined);
            assert.match(res.data.error, /Lỗi cơ sở dữ liệu khi lưu thông tin/i);
        } finally {
            paymentPool.query = originalQuery;
        }
    });

    test('ok 6 - Không còn đường xử lý VNPay song song ngoài Payment Service (Ticket Service Adapter forward sang Payment Service)', async () => {
        const adapterBooking = await createTestBooking(buyerToken, 'G6', 85000);
        const adapterTxnNo = `TXN_ADAPTER_${Date.now()}`;

        const rawParams = {
            vnp_TxnRef: adapterBooking.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: adapterTxnNo,
            vnp_BankCode: 'NCB',
        };
        const query = buildSignedVNPayQuery(rawParams);

        // Gui callback den Ticket Service port thay vi Payment Service port
        const res = await request(ticketBaseUrl, `/payments/vnpay-return?${query}`);

        assert.equal(res.status, 200);
        assert.equal(res.data.isSuccess, true);
        assert.equal(res.headers.get('x-payment-processor'), 'payment-service-8004');
        assert.equal(res.headers.get('x-deprecated'), 'Migrated to payment-service:8004');

        // Xac nhan giao dich thuc su duoc ghi nhan boi Payment Service
        const [pRows] = await paymentPool.query(
            'SELECT * FROM payment_transactions WHERE payment_transaction_no = ?',
            [adapterTxnNo]
        );
        assert.equal(pRows.length, 1);
        assert.equal(pRows[0].status, 'SUCCESS');
        assert.equal(pRows[0].ticket_synced, 1);

        // Xac nhan Ticket Service da cap nhat qua internal API
        const [bRows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [adapterBooking.id]);
        assert.equal(bRows[0].status, 'CONFIRMED');
        assert.equal(bRows[0].payment_status, 'PAID');
    });

    test('ok 7 - Ticket offline rồi online: Khi offline KHÔNG tự khẳng định CONFIRMED, sau reconciliation đối soát thành công sang CONFIRMED', async () => {
        const reconBooking = await createTestBooking(buyerToken, 'G7', 85000);
        const reconTxnNo = `TXN_RECON_OFFLINE_${Date.now()}`;

        // Buoc 1: Khoi tao payment attempt
        await request(paymentBaseUrl, '/payments/create-url', {
            method: 'POST',
            headers: { Authorization: `Bearer ${buyerToken}` },
            body: { bookingId: reconBooking.id },
        });

        // Buoc 2: Gia lap Ticket Service offline
        const originalBaseUrl = ticketClient.baseUrl;
        try {
            ticketClient.baseUrl = 'http://127.0.0.1:49999'; // Dead port

            const rawParams = {
                vnp_TxnRef: reconBooking.id,
                vnp_Amount: 8500000,
                vnp_ResponseCode: '00',
                vnp_TransactionStatus: '00',
                vnp_TmnCode: VNPAY_TMN_CODE,
                vnp_TransactionNo: reconTxnNo,
                vnp_BankCode: 'NCB',
            };
            const query = buildSignedVNPayQuery(rawParams);

            const res = await request(paymentBaseUrl, `/payments/vnpay-return?${query}`);
            assert.equal(res.status, 200);
            assert.equal(res.data.success, true);
            assert.equal(res.data.ticketSynced, false);

            // Critical Check: KHONG duoc tu y khang dinh booking da CONFIRMED!
            assert.equal(res.data.booking.status, 'PENDING_PAYMENT');
            assert.equal(res.data.booking.paymentStatus, 'UNPAID');
            assert.match(res.data.message, /Đang đồng bộ xác nhận vé/i);

            // Kiem tra DB Payment: ticket_synced = 0
            const [pRows] = await paymentPool.query(
                'SELECT ticket_synced FROM payment_transactions WHERE payment_transaction_no = ?',
                [reconTxnNo]
            );
            assert.equal(pRows[0].ticket_synced, 0);
        } finally {
            // Buoc 3: Ticket Service online tro lai
            ticketClient.baseUrl = originalBaseUrl;
        }

        // Buoc 4: Chay worker doi soat (Reconciliation)
        await reconcilePendingTransactions();

        // Buoc 5: Kiem tra ket qua sau doi soat
        const [pRowsAfter] = await paymentPool.query(
            'SELECT ticket_synced FROM payment_transactions WHERE payment_transaction_no = ?',
            [reconTxnNo]
        );
        assert.equal(pRowsAfter[0].ticket_synced, 1);

        const [bRowsAfter] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [reconBooking.id]);
        assert.equal(bRowsAfter[0].status, 'CONFIRMED');
        assert.equal(bRowsAfter[0].payment_status, 'PAID');

        const [sRowsAfter] = await ticketPool.query('SELECT status FROM booking_seats WHERE booking_id = ?', [reconBooking.id]);
        assert.equal(sRowsAfter[0].status, 'CONFIRMED');
    });
});

// SUITE 8: Final Payment Consistency Hotfix Verification

describe('8. Final Payment Consistency Hotfix Verification Suite', () => {
    let buyerToken;

    before(() => {
        buyerToken = createJwt({ userId: 'buyer_888', role: 'USER' });
    });

    test('Scenario 1 & 2 - Payment offline khi tạo booking: booking vẫn PENDING_PAYMENT, paymentUrl null, canRetryPayment = true; khi Payment phục hồi: gọi lại create-url thành công, không tạo duplicate booking', async () => {
        // Gia lap Payment Service offline doi voi Ticket Service
        const savedPaymentServiceUrl = process.env.PAYMENT_SERVICE_URL;
        process.env.PAYMENT_SERVICE_URL = 'http://127.0.0.1:49999';

        let offlineBooking;
        try {
            const res = await request(ticketBaseUrl, '/bookings', {
                method: 'POST',
                headers: { Authorization: `Bearer ${buyerToken}` },
                body: {
                    showtimeId: TEST_SHOWTIME_ID,
                    seats: [{ code: 'H1', type: 'STANDARD', price: 85000 }],
                    totalAmount: 85000,
                    paymentMethod: 'VNPAY',
                },
            });

            assert.equal(res.status, 201);
            assert.equal(res.data.success, true);
            assert.equal(res.data.paymentUrl, null);
            assert.equal(res.data.canRetryPayment, true);
            assert.match(res.data.paymentStatusMessage, /PENDING_PAYMENT/);
            assert.equal(res.data.booking.status, 'PENDING_PAYMENT');
            assert.equal(res.data.booking.paymentStatus, 'UNPAID');

            offlineBooking = res.data.booking;
            testBookingIds.add(offlineBooking.id);

            // Kiem tra DB: booking va seats van PENDING_PAYMENT / UNPAID
            const [bRows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [offlineBooking.id]);
            assert.equal(bRows[0].status, 'PENDING_PAYMENT');
            assert.equal(bRows[0].payment_status, 'UNPAID');

            const [sRows] = await ticketPool.query('SELECT status FROM booking_seats WHERE booking_id = ?', [offlineBooking.id]);
            assert.equal(sRows[0].status, 'PENDING_PAYMENT');
        } finally {
            process.env.PAYMENT_SERVICE_URL = savedPaymentServiceUrl;
        }

        // Scenario 2: Payment Service da online tro lai, goi lai POST /payments/create-url
        const retryRes = await request(paymentBaseUrl, '/payments/create-url', {
            method: 'POST',
            headers: { Authorization: `Bearer ${buyerToken}` },
            body: { bookingId: offlineBooking.id },
        });

        assert.equal(retryRes.status, 200);
        assert.equal(retryRes.data.success, true);
        assert.match(retryRes.data.paymentUrl, /^https:\/\/sandbox\.vnpayment\.vn\/paymentv2\/vpcpay\.html\?/);

        // Kiem tra khong sinh booking trung lap
        const [allBookings] = await ticketPool.query('SELECT COUNT(*) as count FROM bookings WHERE id = ?', [offlineBooking.id]);
        assert.equal(allBookings[0].count, 1);
    });

    test('Scenario 3 - Payment DB error khi nhận IPN SUCCESS: trả về RspCode 99, KHÔNG confirm sang Ticket', async () => {
        const ipnDbBooking = await createTestBooking(buyerToken, 'H2', 85000);
        const txnNo = `TXN_IPN_DB_ERR_${Date.now()}`;

        // Mo phong loi DB tai Payment Service khi luu recordPaymentTransaction
        const originalQuery = paymentPool.query.bind(paymentPool);
        paymentPool.query = async (...args) => {
            const sql = typeof args[0] === 'string' ? args[0] : '';
            if (sql.includes('INSERT INTO payment_transactions') || sql.includes('UPDATE payment_transactions')) {
                throw new Error('Simulated DB disk full error during IPN persistence');
            }
            return originalQuery(...args);
        };

        try {
            const rawParams = {
                vnp_TxnRef: ipnDbBooking.id,
                vnp_Amount: 8500000,
                vnp_ResponseCode: '00',
                vnp_TransactionStatus: '00',
                vnp_TmnCode: VNPAY_TMN_CODE,
                vnp_TransactionNo: txnNo,
                vnp_BankCode: 'NCB',
            };
            const query = buildSignedVNPayQuery(rawParams);

            const res = await request(paymentBaseUrl, `/payments/vnpay-ipn?${query}`);
            assert.equal(res.status, 200);
            assert.equal(res.data.RspCode, '99');
            assert.match(res.data.Message, /Database error/i);

            // Kiem tra Ticket Service: Don ve TUYET DOI KHONG duoc confirm sang PAID
            const [bRows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [ipnDbBooking.id]);
            assert.equal(bRows[0].status, 'PENDING_PAYMENT');
            assert.equal(bRows[0].payment_status, 'UNPAID');
        } finally {
            paymentPool.query = originalQuery;
        }
    });

    test('Scenario 4 & 5 - FAILED IPN khi Ticket offline: ghi nhận payment FAILED với ticket_synced = FALSE; khi Ticket phục hồi: reconcilePendingTransactions xử lý bản ghi FAILED, ghế chuyển CANCELLED', async () => {
        const failedBooking = await createTestBooking(buyerToken, 'H3', 85000);
        const attemptId = new URL(failedBooking.paymentUrl).searchParams.get('vnp_TxnRef');
        const failTxnNo = `TXN_FAIL_OFFLINE_${Date.now()}`;

        // Gia lap Ticket Service offline
        const originalBaseUrl = ticketClient.baseUrl;
        try {
            ticketClient.baseUrl = 'http://127.0.0.1:49999';

            const rawParams = {
                vnp_TxnRef: attemptId,
                vnp_Amount: 8500000,
                vnp_ResponseCode: '24', // Khach hang huy giao dich
                vnp_TransactionStatus: '02',
                vnp_TmnCode: VNPAY_TMN_CODE,
                vnp_TransactionNo: failTxnNo,
                vnp_BankCode: 'NCB',
            };
            const query = buildSignedVNPayQuery(rawParams);

            const res = await request(paymentBaseUrl, `/payments/vnpay-ipn?${query}`);
            assert.equal(res.status, 200);
            assert.equal(res.data.RspCode, '00');

            // Kiem tra Payment DB: Ghi nhan FAILED voi ticket_synced = 0
            const [pRows] = await paymentPool.query(
                'SELECT status, ticket_synced FROM payment_transactions WHERE payment_transaction_no = ?',
                [failTxnNo]
            );
            assert.equal(pRows.length, 1);
            assert.equal(pRows[0].status, 'FAILED');
            assert.equal(pRows[0].ticket_synced, 0);
        } finally {
            ticketClient.baseUrl = originalBaseUrl;
        }

        // Scenario 5: Ticket Service da phuc hoi, chay doi soat dinh ky
        await reconcilePendingTransactions();

        // Kiem tra Payment DB: ticket_synced da cap nhat thanh 1
        const [pRowsAfter] = await paymentPool.query(
            'SELECT ticket_synced FROM payment_transactions WHERE payment_transaction_no = ?',
            [failTxnNo]
        );
        assert.equal(pRowsAfter[0].ticket_synced, 1);

        // Kiem tra Ticket Service DB: Booking va ghe da giai phong sang CANCELLED / FAILED
        const [bRows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [failedBooking.id]);
        assert.equal(bRows[0].status, 'CANCELLED');
        assert.equal(bRows[0].payment_status, 'FAILED');

        const [sRows] = await ticketPool.query('SELECT status FROM booking_seats WHERE booking_id = ?', [failedBooking.id]);
        assert.equal(sRows[0].status, 'CANCELLED');
    });

    test('Scenario 6 - Callback SUCCESS duplicate không bị hạ thành FAILED', async () => {
        const protectBooking = await createTestBooking(buyerToken, 'H4', 85000);
        const dupTxnNo = `TXN_SUCCESS_PROTECT_${Date.now()}`;

        // Buoc 1: Nhan callback SUCCESS dau tien
        const successParams = {
            vnp_TxnRef: protectBooking.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: dupTxnNo,
            vnp_BankCode: 'NCB',
        };
        const successQuery = buildSignedVNPayQuery(successParams);
        const res1 = await request(paymentBaseUrl, `/payments/vnpay-return?${successQuery}`);
        assert.equal(res1.status, 200);
        assert.equal(res1.data.isSuccess, true);

        const [pRows1] = await paymentPool.query(
            'SELECT status, ticket_synced FROM payment_transactions WHERE payment_transaction_no = ?',
            [dupTxnNo]
        );
        assert.equal(pRows1[0].status, 'SUCCESS');
        assert.equal(pRows1[0].ticket_synced, 1);

        // Buoc 2: Callback FAILED den sau cho cung txnNo
        const failParams = {
            vnp_TxnRef: protectBooking.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '24',
            vnp_TransactionStatus: '02',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: dupTxnNo,
            vnp_BankCode: 'NCB',
        };
        const failQuery = buildSignedVNPayQuery(failParams);
        const res2 = await request(paymentBaseUrl, `/payments/vnpay-return?${failQuery}`);
        assert.equal(res2.status, 200);

        // Kiem tra Payment DB: Tuyet doi giu nguyen SUCCESS, khong bi ha thanh FAILED
        const [pRows2] = await paymentPool.query(
            'SELECT status, ticket_synced FROM payment_transactions WHERE payment_transaction_no = ?',
            [dupTxnNo]
        );
        assert.equal(pRows2[0].status, 'SUCCESS');
        assert.equal(pRows2[0].ticket_synced, 1);

        // Kiem tra Ticket DB: Van la CONFIRMED / PAID
        const [bRows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [protectBooking.id]);
        assert.equal(bRows[0].status, 'CONFIRMED');
        assert.equal(bRows[0].payment_status, 'PAID');
    });

    test('Scenario 7 - Trùng vnp_TransactionNo nhưng khác booking: trả lỗi / reject, không ghi đè transaction', async () => {
        const bookingA = await createTestBooking(buyerToken, 'H5', 85000);
        const bookingB = await createTestBooking(buyerToken, 'H6', 85000);
        const sharedTxnNo = `TXN_CONFLICT_${Date.now()}`;

        // Giao dich dau tien cho bookingA
        const paramsA = {
            vnp_TxnRef: bookingA.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: sharedTxnNo,
            vnp_BankCode: 'NCB',
        };
        const queryA = buildSignedVNPayQuery(paramsA);
        const resA = await request(paymentBaseUrl, `/payments/vnpay-return?${queryA}`);
        assert.equal(resA.status, 200);
        assert.equal(resA.data.isSuccess, true);

        // Callback mao danh cung txnNo nhung cho bookingB
        const paramsB = {
            vnp_TxnRef: bookingB.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: sharedTxnNo,
            vnp_BankCode: 'NCB',
        };
        const queryB = buildSignedVNPayQuery(paramsB);
        const resB = await request(paymentBaseUrl, `/payments/vnpay-return?${queryB}`);

        // Phai bi reject 400 va khong ghi de ban ghi cua bookingA
        assert.equal(resB.status, 400);
        assert.match(resB.data.error, /đã thuộc về đơn/i);

        const [pRows] = await paymentPool.query(
            'SELECT booking_id FROM payment_transactions WHERE payment_transaction_no = ?',
            [sharedTxnNo]
        );
        assert.equal(pRows.length, 1);
        assert.equal(pRows[0].booking_id, bookingA.id);
    });

    test('Scenario 8 - Callback FAILED đến muộn không hủy booking CONFIRMED/PAID', async () => {
        const confirmedBooking = await createTestBooking(buyerToken, 'H7', 85000);
        const confirmTxnNo = `TXN_CONFIRMED_ALREADY_${Date.now()}`;

        // Thanh toan thanh cong truoc
        const payParams = {
            vnp_TxnRef: confirmedBooking.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: confirmTxnNo,
            vnp_BankCode: 'NCB',
        };
        const payQuery = buildSignedVNPayQuery(payParams);
        const payRes = await request(paymentBaseUrl, `/payments/vnpay-return?${payQuery}`);
        assert.equal(payRes.status, 200);

        // Gio nhan mot callback FAILED gui den muon
        const lateFailParams = {
            vnp_TxnRef: confirmedBooking.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '24',
            vnp_TransactionStatus: '02',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: `TXN_LATE_FAIL_${Date.now()}`,
            vnp_BankCode: 'NCB',
        };
        const lateFailQuery = buildSignedVNPayQuery(lateFailParams);
        const failRes = await request(paymentBaseUrl, `/payments/vnpay-return?${lateFailQuery}`);
        assert.equal(failRes.status, 200);
        assert.ok(
            failRes.data.message.includes('Đơn vé đã được xác nhận thanh toán trước đó') ||
            failRes.data.message.includes('Bỏ qua callback thất bại đến muộn')
        );

        // Kiem tra Ticket DB: Booking van la CONFIRMED va PAID
        const [bRows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [confirmedBooking.id]);
        assert.equal(bRows[0].status, 'CONFIRMED');
        assert.equal(bRows[0].payment_status, 'PAID');

        const [sRows] = await ticketPool.query('SELECT status FROM booking_seats WHERE booking_id = ?', [confirmedBooking.id]);
        assert.equal(sRows[0].status, 'CONFIRMED');
    });

    test('Scenario 9 - Concurrent Return và IPN không làm hỏng state', async () => {
        const concurrentBooking = await createTestBooking(buyerToken, 'H8', 85000);
        const concurrentTxnNo = `TXN_CONCURRENT_${Date.now()}`;

        const rawParams = {
            vnp_TxnRef: concurrentBooking.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: concurrentTxnNo,
            vnp_BankCode: 'NCB',
        };
        const signedQuery = buildSignedVNPayQuery(rawParams);

        // Goi dong thoi ca Return URL va IPN webhook
        const [returnRes, ipnRes] = await Promise.all([
            request(paymentBaseUrl, `/payments/vnpay-return?${signedQuery}`),
            request(paymentBaseUrl, `/payments/vnpay-ipn?${signedQuery}`),
        ]);

        assert.equal(returnRes.status, 200);
        assert.equal(ipnRes.status, 200);
        assert.equal(returnRes.data.isSuccess, true);
        assert.equal(ipnRes.data.RspCode, '00');

        // Kiem tra Payment DB: Dung 1 ban ghi giao dich, status = SUCCESS, ticket_synced = 1
        const [pRows] = await paymentPool.query(
            'SELECT * FROM payment_transactions WHERE payment_transaction_no = ?',
            [concurrentTxnNo]
        );
        assert.equal(pRows.length, 1);
        assert.equal(pRows[0].status, 'SUCCESS');
        assert.equal(pRows[0].ticket_synced, 1);

        // Kiem tra Ticket DB: Booking la CONFIRMED va PAID
        const [bRows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [concurrentBooking.id]);
        assert.equal(bRows[0].status, 'CONFIRMED');
        assert.equal(bRows[0].payment_status, 'PAID');
    });
});

// SUITE 9: Last-Mile Payment Consistency Verification (Fix A & Fix B)

describe('9. Last-Mile Payment Consistency Verification (Fix A & Fix B)', () => {
    let buyerToken;

    before(() => {
        buyerToken = createJwt({ userId: 'buyer_999', role: 'USER' });
    });

    test('Test A - FAILED Return callback gặp lỗi ghi Payment DB: Không gọi Ticket cancel, booking/ghế vẫn PENDING_PAYMENT, trả 500', async () => {
        const bookingA = await createTestBooking(buyerToken, 'A1', 85000);
        const txnNoA = `TXN_FAIL_DB_ERR_${Date.now()}`;

        // Mo phong loi DB tai Payment Service khi ghi nhan FAILED transaction
        const originalQuery = paymentPool.query.bind(paymentPool);
        paymentPool.query = async (...args) => {
            const sql = typeof args[0] === 'string' ? args[0] : '';
            if (sql.includes('INSERT INTO payment_transactions') || sql.includes('UPDATE payment_transactions')) {
                throw new Error('Simulated DB disk failure on FAILED insert');
            }
            return originalQuery(...args);
        };

        try {
            const rawParams = {
                vnp_TxnRef: bookingA.id,
                vnp_Amount: 8500000,
                vnp_ResponseCode: '24', // Huy giao dich
                vnp_TransactionStatus: '02',
                vnp_TmnCode: VNPAY_TMN_CODE,
                vnp_TransactionNo: txnNoA,
                vnp_BankCode: 'NCB',
            };
            const query = buildSignedVNPayQuery(rawParams);

            const res = await request(paymentBaseUrl, `/payments/vnpay-return?${query}`);
            // Phai tra ve ma loi 500, khong gia vo thanh cong
            assert.equal(res.status, 500);
            assert.equal(res.data.isSuccess, false);
            assert.match(res.data.error, /Lỗi cơ sở dữ liệu khi lưu thông tin giao dịch thất bại/i);

            // Kiem tra Ticket Service: Booking va ghe TUYET DOI van la PENDING_PAYMENT / UNPAID, khong bi huy!
            const [bRows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [bookingA.id]);
            assert.equal(bRows[0].status, 'PENDING_PAYMENT');
            assert.equal(bRows[0].payment_status, 'UNPAID');

            const [sRows] = await ticketPool.query('SELECT status FROM booking_seats WHERE booking_id = ?', [bookingA.id]);
            assert.equal(sRows[0].status, 'PENDING_PAYMENT');
        } finally {
            paymentPool.query = originalQuery;
        }
    });

    test('Test B & C - SUCCESS lưu khi Ticket offline (ticket_synced=false), FAILED cùng txnNo đến trước reconciliation không hủy booking; sau reconciliation booking thành CONFIRMED', async () => {
        const bookingBC = await createTestBooking(buyerToken, 'A2', 85000);
        const txnNoBC = `TXN_OFFLINE_LATE_FAIL_${Date.now()}`;

        // Buoc 1: Ticket Service offline khi nhan SUCCESS return callback
        const originalBaseUrl = ticketClient.baseUrl;
        try {
            ticketClient.baseUrl = 'http://127.0.0.1:49999';

            const successParams = {
                vnp_TxnRef: bookingBC.id,
                vnp_Amount: 8500000,
                vnp_ResponseCode: '00',
                vnp_TransactionStatus: '00',
                vnp_TmnCode: VNPAY_TMN_CODE,
                vnp_TransactionNo: txnNoBC,
                vnp_BankCode: 'NCB',
            };
            const query1 = buildSignedVNPayQuery(successParams);
            const res1 = await request(paymentBaseUrl, `/payments/vnpay-return?${query1}`);

            // Test B verification:
            assert.equal(res1.status, 200);
            assert.equal(res1.data.ticketSynced, false);

            // Payment DB: status = SUCCESS, ticket_synced = 0
            const [pRows1] = await paymentPool.query(
                'SELECT status, ticket_synced, response_code, transaction_status FROM payment_transactions WHERE payment_transaction_no = ?',
                [txnNoBC]
            );
            assert.equal(pRows1[0].status, 'SUCCESS');
            assert.equal(pRows1[0].ticket_synced, 0);
            assert.equal(pRows1[0].response_code, '00');
            assert.equal(pRows1[0].transaction_status, '00');

            // Ticket DB: Van la PENDING_PAYMENT / UNPAID do Ticket Service dang offline
            const [bRows1] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [bookingBC.id]);
            assert.equal(bRows1[0].status, 'PENDING_PAYMENT');
            assert.equal(bRows1[0].payment_status, 'UNPAID');
        } finally {
            // Buoc 2: Ticket Service online tro lai
            ticketClient.baseUrl = originalBaseUrl;
        }

        // Buoc 3: FAILED callback cung txnNo den TRUOC KHI reconciliation chay
        const failParams = {
            vnp_TxnRef: bookingBC.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '24', // Khach huy
            vnp_TransactionStatus: '02',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnNoBC,
            vnp_BankCode: 'NCB',
        };
        const query2 = buildSignedVNPayQuery(failParams);
        const res2 = await request(paymentBaseUrl, `/payments/vnpay-return?${query2}`);
        assert.equal(res2.status, 200);

        // Test C verification:
        // 1. Payment DB: Ledger giu nguyen status=SUCCESS va metadata ban dau (response_code=00, transaction_status=00)
        const [pRows2] = await paymentPool.query(
            'SELECT status, response_code, transaction_status, ticket_synced FROM payment_transactions WHERE payment_transaction_no = ?',
            [txnNoBC]
        );
        assert.equal(pRows2[0].status, 'SUCCESS');
        assert.equal(pRows2[0].response_code, '00'); // Khong bi ghi de thanh 24!
        assert.equal(pRows2[0].transaction_status, '00'); // Khong bi ghi de thanh 02!

        // 2. Ticket DB: Booking TUYET DOI KHONG bi chuyen sang CANCELLED, van o PENDING_PAYMENT cho reconciliation
        const [bRows2] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [bookingBC.id]);
        assert.equal(bRows2[0].status, 'PENDING_PAYMENT');
        assert.equal(bRows2[0].payment_status, 'UNPAID');

        // Buoc 4: Chay worker reconciliation
        await reconcilePendingTransactions();

        // 3. Sau reconciliation: booking va ghe tro thanh CONFIRMED / PAID
        const [bRows3] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [bookingBC.id]);
        assert.equal(bRows3[0].status, 'CONFIRMED');
        assert.equal(bRows3[0].payment_status, 'PAID');

        const [sRows3] = await ticketPool.query('SELECT status FROM booking_seats WHERE booking_id = ?', [bookingBC.id]);
        assert.equal(sRows3[0].status, 'CONFIRMED');

        const [pRows3] = await paymentPool.query(
            'SELECT ticket_synced FROM payment_transactions WHERE payment_transaction_no = ?',
            [txnNoBC]
        );
        assert.equal(pRows3[0].ticket_synced, 1);
    });

    test('Test D - Một payment attempt FAILED đến muộn trong khi cùng booking có SUCCESS chưa đồng bộ: Không hủy sai booking, không mất transaction SUCCESS', async () => {
        const bookingD = await createTestBooking(buyerToken, 'A3', 85000);
        const txnSuccess = `TXN_ATTEMPT_SUCCESS_${Date.now()}`;
        const txnFailed = `TXN_ATTEMPT_FAILED_${Date.now()}`;

        // Buoc 1: Tao attempt SUCCESS duoc luu khi Ticket Service offline
        const originalBaseUrl = ticketClient.baseUrl;
        try {
            ticketClient.baseUrl = 'http://127.0.0.1:49999';

            const successParams = {
                vnp_TxnRef: bookingD.id,
                vnp_Amount: 8500000,
                vnp_ResponseCode: '00',
                vnp_TransactionStatus: '00',
                vnp_TmnCode: VNPAY_TMN_CODE,
                vnp_TransactionNo: txnSuccess,
                vnp_BankCode: 'NCB',
            };
            const query1 = buildSignedVNPayQuery(successParams);
            await request(paymentBaseUrl, `/payments/vnpay-return?${query1}`);
        } finally {
            ticketClient.baseUrl = originalBaseUrl;
        }

        // Dam bao attempt SUCCESS da duoc luu trong Payment DB voi ticket_synced = 0
        const [pSuccess] = await paymentPool.query(
            'SELECT status, ticket_synced FROM payment_transactions WHERE payment_transaction_no = ?',
            [txnSuccess]
        );
        assert.equal(pSuccess[0].status, 'SUCCESS');
        assert.equal(pSuccess[0].ticket_synced, 0);

        // Buoc 2: Mot payment attempt khac (hoac callback muon tu phien khac) gui FAILED voi ma giao dich KHAC
        const failParams = {
            vnp_TxnRef: bookingD.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '24', // Huy
            vnp_TransactionStatus: '02',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnFailed,
            vnp_BankCode: 'NCB',
        };
        const query2 = buildSignedVNPayQuery(failParams);
        const res2 = await request(paymentBaseUrl, `/payments/vnpay-return?${query2}`);
        assert.equal(res2.status, 200);

        // Test D verification:
        // 1. Transaction SUCCESS khong bi mat
        const [pSuccessAfter] = await paymentPool.query(
            'SELECT status FROM payment_transactions WHERE payment_transaction_no = ?',
            [txnSuccess]
        );
        assert.equal(pSuccessAfter[0].status, 'SUCCESS');

        // 2. Booking o Ticket Service TUYET DOI khong bi huy sai sang CANCELLED
        const [bRows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [bookingD.id]);
        assert.equal(bRows[0].status, 'PENDING_PAYMENT');
        assert.equal(bRows[0].payment_status, 'UNPAID');

        // 3. Sau reconciliation, booking duoc xac nhan thanh CONFIRMED nho transaction SUCCESS
        await reconcilePendingTransactions();

        const [bRowsFinal] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [bookingD.id]);
        assert.equal(bRowsFinal[0].status, 'CONFIRMED');
        assert.equal(bRowsFinal[0].payment_status, 'PAID');
    });

    test('Test E - Callback SUCCESS hợp lệ đến sau khi booking đã CANCELLED: Không cấp lại vé, kết quả thanh toán thực tế vẫn ghi nhận SUCCESS để đối soát', async () => {
        const bookingE = await createTestBooking(buyerToken, 'A4', 85000);
        const txnNoE = `TXN_LATE_SUCCESS_AFTER_CANCEL_${Date.now()}`;

        // Buoc 1: Huy booking truoc (vi du do het han giu ghe hoac user huy)
        await ticketPool.query("UPDATE bookings SET status = 'CANCELLED', payment_status = 'FAILED' WHERE id = ?", [bookingE.id]);
        await ticketPool.query("UPDATE booking_seats SET status = 'CANCELLED' WHERE booking_id = ?", [bookingE.id]);

        // Buoc 2: Nhan callback SUCCESS hop le den muon tu VNPay
        const successParams = {
            vnp_TxnRef: bookingE.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnNoE,
            vnp_BankCode: 'NCB',
        };
        const query = buildSignedVNPayQuery(successParams);
        const res = await request(paymentBaseUrl, `/payments/vnpay-return?${query}`);

        // Phai tra ve 400 thong bao don da huy
        assert.equal(res.status, 400);
        assert.match(res.data.error, /Đơn vé đã bị hủy trước đó/i);

        // Test E verification:
        // 1. Khong cap lai ve: Ticket Service van CANCELLED / FAILED
        const [bRows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [bookingE.id]);
        assert.equal(bRows[0].status, 'CANCELLED');
        assert.equal(bRows[0].payment_status, 'FAILED');

        const [sRows] = await ticketPool.query('SELECT status FROM booking_seats WHERE booking_id = ?', [bookingE.id]);
        assert.equal(sRows[0].status, 'CANCELLED');

        // 2. Ban ghi tai chinh trong Payment DB duoc ghi nhan la success (de doi soat hoan tien, khong bi coi la Failed)
        const [pRows] = await paymentPool.query(
            'SELECT status, response_code, transaction_status FROM payment_transactions WHERE payment_transaction_no = ?',
            [txnNoE]
        );
        assert.equal(pRows.length, 1);
        assert.equal(pRows[0].status, 'SUCCESS');
        assert.equal(pRows[0].response_code, '00');
        assert.equal(pRows[0].transaction_status, '00');
    });

    test('Test F - Concurrent Return & IPN: Schema ràng buộc UNIQUE uq_payment_txn ngăn duplicate, không sai terminal status, giữ ticket_synced=true', async () => {
        const bookingF = await createTestBooking(buyerToken, 'A5', 85000);
        const txnNoF = `TXN_CONCURRENT_IDEMP_${Date.now()}`;

        // Kiem tra truc tiep Schema va rang buoc UNIQUE thuc te tren payment_transactions
        const [indexRows] = await paymentPool.query(
            "SHOW INDEX FROM payment_transactions WHERE Key_name = 'uq_payment_txn'"
        );
        assert.equal(indexRows.length, 1);
        assert.equal(indexRows[0].Column_name, 'payment_transaction_no');
        assert.equal(indexRows[0].Non_unique, 0); // 0 nghia la UNIQUE constraint!

        const rawParams = {
            vnp_TxnRef: bookingF.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnNoF,
            vnp_BankCode: 'NCB',
        };
        const signedQuery = buildSignedVNPayQuery(rawParams);

        // Ban dong thoi Return va IPN
        const [resReturn, resIpn] = await Promise.all([
            request(paymentBaseUrl, `/payments/vnpay-return?${signedQuery}`),
            request(paymentBaseUrl, `/payments/vnpay-ipn?${signedQuery}`),
        ]);

        assert.equal(resReturn.status, 200);
        assert.equal(resIpn.status, 200);

        // Kiem tra Payment DB: Dung 1 ban ghi duy nhat, status = SUCCESS, ticket_synced = 1
        const [pRows] = await paymentPool.query(
            'SELECT * FROM payment_transactions WHERE payment_transaction_no = ?',
            [txnNoF]
        );
        assert.equal(pRows.length, 1);
        assert.equal(pRows[0].status, 'SUCCESS');
        assert.equal(pRows[0].ticket_synced, 1);

        // Kiem tra Ticket DB: CONFIRMED / PAID
        const [bRows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [bookingF.id]);
        assert.equal(bRows[0].status, 'CONFIRMED');
        assert.equal(bRows[0].payment_status, 'PAID');
    });
});

// SUITE 10: R3.2 Final Concurrency & Financial Durability Verification Suite

describe('10. Final Concurrency & Financial Durability Verification Suite (R3.2 Final Check)', () => {
    let buyerToken;

    beforeEach(async () => {
        buyerToken = createJwt({ sub: 'durability_buyer@example.com', userId: 'buyer_durability_101', role: 'USER' });
    });

    test('Scenario 10.A - Booking CANCELLED + VNPay SUCCESS + Lỗi ghi Payment DB: Fail-fast, Return trả 500, IPN trả 99, không cấp vé', async () => {
        const booking = await createTestBooking(buyerToken, 'B1', 85000);
        await ticketPool.query("UPDATE bookings SET status = 'CANCELLED', payment_status = 'FAILED' WHERE id = ?", [booking.id]);
        await ticketPool.query("UPDATE booking_seats SET status = 'CANCELLED' WHERE booking_id = ?", [booking.id]);

        const txnNoReturn = `TXN_CANCELLED_DB_ERR_RET_${Date.now()}`;
        const txnNoIpn = `TXN_CANCELLED_DB_ERR_IPN_${Date.now()}`;

        // Mo phong loi DB khi ghi payment_transactions
        const originalQuery = paymentPool.query.bind(paymentPool);
        paymentPool.query = async (...args) => {
            const sql = typeof args[0] === 'string' ? args[0] : '';
            if (sql.includes('INSERT INTO payment_transactions') || sql.includes('UPDATE payment_transactions')) {
                throw new Error('Simulated Payment DB write failure during cancelled booking callback');
            }
            return originalQuery(...args);
        };

        try {
            // A1. Thu qua vnpay-return: Phai tra HTTP 500
            const returnParams = {
                vnp_TxnRef: booking.id,
                vnp_Amount: 8500000,
                vnp_ResponseCode: '00',
                vnp_TransactionStatus: '00',
                vnp_TmnCode: VNPAY_TMN_CODE,
                vnp_TransactionNo: txnNoReturn,
                vnp_BankCode: 'NCB',
            };
            const returnQuery = buildSignedVNPayQuery(returnParams);
            const returnRes = await request(paymentBaseUrl, `/payments/vnpay-return?${returnQuery}`);

            assert.equal(returnRes.status, 500);
            assert.equal(returnRes.data.success, false);
            assert.match(returnRes.data.error, /Lỗi cơ sở dữ liệu khi ghi nhận giao dịch của đơn đã hủy/i);

            // A2. Thu qua vnpay-ipn: Phai tra RspCode 99 (cho phep VNPay retry sau)
            const ipnParams = {
                vnp_TxnRef: booking.id,
                vnp_Amount: 8500000,
                vnp_ResponseCode: '00',
                vnp_TransactionStatus: '00',
                vnp_TmnCode: VNPAY_TMN_CODE,
                vnp_TransactionNo: txnNoIpn,
                vnp_BankCode: 'NCB',
            };
            const ipnQuery = buildSignedVNPayQuery(ipnParams);
            const ipnRes = await request(paymentBaseUrl, `/payments/vnpay-ipn?${ipnQuery}`);

            assert.equal(ipnRes.status, 200);
            assert.equal(ipnRes.data.RspCode, '99');
            assert.match(ipnRes.data.Message, /Database error/i);

            // A3. Kiem tra Ticket Service: Don ve va ghe TUYET DOI khong bi hoi sinh, van la CANCELLED / FAILED
            const [bRows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [booking.id]);
            assert.equal(bRows[0].status, 'CANCELLED');
            assert.equal(bRows[0].payment_status, 'FAILED');

            const [sRows] = await ticketPool.query('SELECT status FROM booking_seats WHERE booking_id = ?', [booking.id]);
            assert.equal(sRows[0].status, 'CANCELLED');
        } finally {
            paymentPool.query = originalQuery;
        }
    });

    test('Scenario 10.B - Concurrent SUCCESS & FAILED cho cùng một transaction: Atomic conditional UPDATE giữ vững terminal SUCCESS, response_code và transaction_status không bị ghi đè 24', async () => {
        const booking = await createTestBooking(buyerToken, 'B2', 85000);
        const txnNo = `TXN_CONCURRENT_RACE_${Date.now()}`;

        const successParams = {
            vnp_TxnRef: booking.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnNo,
            vnp_BankCode: 'NCB',
        };
        const failedParams = {
            vnp_TxnRef: booking.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '24', // User bam huy
            vnp_TransactionStatus: '02',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnNo,
            vnp_BankCode: 'NCB',
        };

        const successQuery = buildSignedVNPayQuery(successParams);
        const failedQuery = buildSignedVNPayQuery(failedParams);

        // Ban dong thoi SUCCESS va FAILED cho cung transaction
        const [resSuccess, resFailed] = await Promise.all([
            request(paymentBaseUrl, `/payments/vnpay-return?${successQuery}`),
            request(paymentBaseUrl, `/payments/vnpay-return?${failedQuery}`),
        ]);

        // Tuy thuoc vao luong nao den truoc giua 2 request dong thoi, response co the la 200 hoac 400 (neu don da kip huy)
        assert.ok([200, 400].includes(resSuccess.status), `resSuccess status ${resSuccess.status} phải là 200 hoặc 400`);
        assert.ok([200, 400].includes(resFailed.status), `resFailed status ${resFailed.status} phải là 200 hoặc 400`);

        // Them mot callback FAILED sau do de dam bao conditional UPDATE bao ve triet de
        const lateFailedRes = await request(paymentBaseUrl, `/payments/vnpay-return?${failedQuery}`);
        assert.equal(lateFailedRes.status, 200);

        // Kiem tra Payment DB: Trang thai bat buoc la SUCCESS, response_code va transaction_status la '00'
        const [pRows] = await paymentPool.query(
            'SELECT status, response_code, transaction_status, ticket_synced FROM payment_transactions WHERE payment_transaction_no = ?',
            [txnNo]
        );
        assert.equal(pRows.length, 1);
        assert.equal(pRows[0].status, 'SUCCESS');
        assert.equal(pRows[0].response_code, '00');
        assert.equal(pRows[0].transaction_status, '00');
        assert.equal(pRows[0].ticket_synced, 1);

        // Kiem tra Ticket DB: Don ve CONFIRMED / PAID, ghe CONFIRMED
        const [bRows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [booking.id]);
        assert.equal(bRows[0].status, 'CONFIRMED');
        assert.equal(bRows[0].payment_status, 'PAID');

        const [sRows] = await ticketPool.query('SELECT status FROM booking_seats WHERE booking_id = ?', [booking.id]);
        assert.equal(sRows[0].status, 'CONFIRMED');
    });

    test('Scenario 10.C - Concurrent SUCCESS & FAILED giữa hai attempt khác nhau của cùng booking: Attempt 2 FAILED không được hủy booking của Attempt 1, sau khi Ticket online reconciliation xác nhận CONFIRMED', async () => {
        const booking = await createTestBooking(buyerToken, 'B3', 85000);
        const txnAttempt1 = `TXN_ATTEMPT1_SUCCESS_${Date.now()}`;
        const txnAttempt2 = `TXN_ATTEMPT2_FAILED_${Date.now()}`;

        // Buoc 1: Gia lap Ticket Service tam thoi offline khi Attempt 1 thanh toan thanh cong
        const originalConfirm = ticketClient.confirmPayment.bind(ticketClient);
        ticketClient.confirmPayment = async () => ({
            success: false,
            status: 503,
            error: 'Ticket Service temporarily unreachable',
            isNetworkError: true,
        });

        const attempt1Params = {
            vnp_TxnRef: booking.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnAttempt1,
            vnp_BankCode: 'NCB',
        };
        const attempt1Query = buildSignedVNPayQuery(attempt1Params);
        const resAttempt1 = await request(paymentBaseUrl, `/payments/vnpay-return?${attempt1Query}`);
        assert.equal(resAttempt1.status, 200);

        // Khoi phuc Ticket Client de Attempt 2 co the tuong tac
        ticketClient.confirmPayment = originalConfirm;

        // Xac nhan: Payment DB da ghi Attempt 1 la SUCCESS voi ticket_synced = false
        const [pTxn1] = await paymentPool.query(
            'SELECT status, ticket_synced FROM payment_transactions WHERE payment_transaction_no = ?',
            [txnAttempt1]
        );
            assert.equal(pTxn1[0].status, 'SUCCESS');
        assert.equal(pTxn1[0].ticket_synced, 0);

        // Va Ticket DB booking luc nay van la PENDING_PAYMENT / UNPAID (do Ticket Service offline o Attempt 1)
        const [bRowsBefore] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [booking.id]);
        assert.equal(bRowsBefore[0].status, 'PENDING_PAYMENT');
        assert.equal(bRowsBefore[0].payment_status, 'UNPAID');

        // Buoc 2: Attempt 2 (nguoi dung bam huy o tab thu 2 hoac cong gui callback FAILED) gui den
        const attempt2Params = {
            vnp_TxnRef: booking.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '24',
            vnp_TransactionStatus: '02',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnAttempt2,
            vnp_BankCode: 'NCB',
        };
        const attempt2Query = buildSignedVNPayQuery(attempt2Params);
        const resAttempt2 = await request(paymentBaseUrl, `/payments/vnpay-return?${attempt2Query}`);
        assert.equal(resAttempt2.status, 200);

        // Xac nhan Attempt 2 FAILED bi Terminal Success Shield chan lai, TUYET DOI khong huy booking o Ticket Service!
        const [bRowsAfterAttempt2] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [booking.id]);
        assert.equal(bRowsAfterAttempt2[0].status, 'PENDING_PAYMENT');
        assert.equal(bRowsAfterAttempt2[0].payment_status, 'UNPAID');

        // Attempt 2 duoc ghi FAILED va danh dau ticket_synced = 1 de reconciliation khong quet huy sau nay
        const [pTxn2] = await paymentPool.query(
            'SELECT status, ticket_synced FROM payment_transactions WHERE payment_transaction_no = ?',
            [txnAttempt2]
        );
        assert.equal(pTxn2[0].status, 'FAILED');
        assert.equal(pTxn2[0].ticket_synced, 1);

        // Buoc 3: Khi Ticket Service online hoan toan, chay Reconciliation
        await reconcilePendingTransactions();

        // Don ve o Ticket Service phai duoc cap nhat thanh CONFIRMED / PAID nho Attempt 1 SUCCESS
        const [bRowsFinal] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [booking.id]);
        assert.equal(bRowsFinal[0].status, 'CONFIRMED');
        assert.equal(bRowsFinal[0].payment_status, 'PAID');

        const [pTxn1Final] = await paymentPool.query(
            'SELECT ticket_synced FROM payment_transactions WHERE payment_transaction_no = ?',
            [txnAttempt1]
        );
        assert.equal(pTxn1Final[0].ticket_synced, 1);
    });

    test('Scenario 10.D - MySQL Left-to-Right Update: FAILED -> SUCCESS cập nhật đầy đủ metadata 00/00, FAILED muộn không ghi đè (kiểm tra trực tiếp CSDL)', async () => {
        const booking = await createTestBooking(buyerToken, 'B4', 85000);
        const attemptId = new URL(booking.paymentUrl).searchParams.get('vnp_TxnRef');
        const txnNo = `TXN_L2R_REGRESSION_${Date.now()}`;

        // Buoc 1: Giao dich ban dau o trang thai FAILED
        const initialFailedParams = {
            vnp_TxnRef: attemptId,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '24',
            vnp_TransactionStatus: '02',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnNo,
            vnp_BankCode: 'NCB',
            vnp_OrderInfo: 'Failed Attempt 1',
        };
        const failedQuery = buildSignedVNPayQuery(initialFailedParams);
        const resFailed1 = await request(paymentBaseUrl, `/payments/vnpay-return?${failedQuery}`);
        assert.equal(resFailed1.status, 200);

        // Kiem tra truc tiep trong CSDL: Ban ghi ban dau la FAILED, response_code: 24, transaction_status: 02
        const [rowsFailed] = await paymentPool.query(
            'SELECT status, response_code, transaction_status, raw_vnpay_params FROM payment_transactions WHERE payment_transaction_no = ?',
            [txnNo]
        );
        assert.equal(rowsFailed.length, 1);
        assert.equal(rowsFailed[0].status, 'FAILED');
        assert.equal(rowsFailed[0].response_code, '24');
        assert.equal(rowsFailed[0].transaction_status, '02');

        // Buoc 2: Nhan callback SUCCESS hop le cung transaction number
        const successParams = {
            vnp_TxnRef: attemptId,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnNo,
            vnp_BankCode: 'NCB',
            vnp_OrderInfo: 'Success Payment',
        };
        const successQuery = buildSignedVNPayQuery(successParams);
        const resSuccess = await request(paymentBaseUrl, `/payments/vnpay-ipn?${successQuery}`);
        assert.equal(resSuccess.status, 200);

        // Kiem tra truc tiep Csdl: status = Success va metadata da duoc cap nhat dung sang 00/00 (khong bi bug Left-to-Right giu lai 24)
        const [rowsSuccess] = await paymentPool.query(
            'SELECT status, response_code, transaction_status, raw_vnpay_params FROM payment_transactions WHERE payment_transaction_no = ?',
            [txnNo]
        );
        assert.equal(rowsSuccess.length, 1);
        assert.equal(rowsSuccess[0].status, 'SUCCESS', 'Status phải là SUCCESS');
        assert.equal(rowsSuccess[0].response_code, '00', 'response_code phải được cập nhật thành 00');
        assert.equal(rowsSuccess[0].transaction_status, '00', 'transaction_status phải được cập nhật thành 00');
        const parsedSuccessParams = typeof rowsSuccess[0].raw_vnpay_params === 'string'
            ? JSON.parse(rowsSuccess[0].raw_vnpay_params)
            : rowsSuccess[0].raw_vnpay_params;
        assert.equal(parsedSuccessParams.vnp_ResponseCode, '00');
        assert.equal(parsedSuccessParams.vnp_OrderInfo, 'Success Payment');

        // Buoc 3: Gui lai callback FAILED muon
        const lateFailedParams = {
            vnp_TxnRef: attemptId,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '24',
            vnp_TransactionStatus: '02',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnNo,
            vnp_BankCode: 'NCB',
            vnp_OrderInfo: 'Late Failed Callback',
        };
        const lateFailedQuery = buildSignedVNPayQuery(lateFailedParams);
        const resLateFailed = await request(paymentBaseUrl, `/payments/vnpay-return?${lateFailedQuery}`);
        // Do don ve o Ticket Service da CANCELLED tu Buoc 1, return callback thong bao loi 400 nhung khong lam hong du lieu tai chinh
        assert.equal(resLateFailed.status, 400);

        // Kiem tra truc tiep CSDL: Toan bo du lieu SUCCESS van duoc giu nguyen
        const [rowsFinal] = await paymentPool.query(
            'SELECT status, response_code, transaction_status, raw_vnpay_params FROM payment_transactions WHERE payment_transaction_no = ?',
            [txnNo]
        );
        assert.equal(rowsFinal.length, 1);
        assert.equal(rowsFinal[0].status, 'SUCCESS');
        assert.equal(rowsFinal[0].response_code, '00');
        assert.equal(rowsFinal[0].transaction_status, '00');
        const finalParams = typeof rowsFinal[0].raw_vnpay_params === 'string'
            ? JSON.parse(rowsFinal[0].raw_vnpay_params)
            : rowsFinal[0].raw_vnpay_params;
        assert.equal(finalParams.vnp_ResponseCode, '00');
        assert.equal(finalParams.vnp_OrderInfo, 'Success Payment');
    });

    test('Scenario 10.E - Controlled Cross-Attempt Interleaving: FAILED check stale -> SUCCESS commit in-between -> FAILED cancel dispatch -> Hủy vé không hồi sinh, ghi nhận tài chính đối soát thủ công', async () => {
        const booking = await createTestBooking(buyerToken, 'B5', 85000);
        const txnAttempt1 = `TXN_ATTEMPT1_SUCCESS_${Date.now()}`;
        const txnAttempt2 = `TXN_ATTEMPT2_FAILED_${Date.now()}`;

        // Mo phong chinh xac kich ban interleaving (TOCTOU gap):
        // 1. Attempt 2 (FAILED) duoc ghi vao Payment DB
        await paymentPool.query(
            `INSERT INTO payment_transactions
             (id, booking_id, user_id, amount, payment_method, payment_transaction_no, status, response_code, transaction_status, ticket_synced, created_at)
             VALUES (?, ?, 'buyer_durability_101', 85000, 'VNPAY', ?, 'FAILED', '24', '02', 0, NOW())`,
            [`TX_${Date.now()}_F`, booking.id, txnAttempt2]
        );

        // 2. FAILED kiem tra CSDL tai thoi diem T1: chua co SUCCESS nao
        const [checkAtT1] = await paymentPool.query(
            "SELECT id FROM payment_transactions WHERE booking_id = ? AND status = 'SUCCESS' LIMIT 1",
            [booking.id]
        );
        assert.equal(checkAtT1.length, 0, 'Tại T1 chưa có SUCCESS nào');

        // 3. XEN KE (Interleaving): Ngay truoc khi FAILED gui lenh CANCEL, Attempt 1 commit SUCCESS vao Payment DB!
        const txnSuccessId = `TX_${Date.now()}_S`;
        await paymentPool.query(
            `INSERT INTO payment_transactions
             (id, booking_id, user_id, amount, payment_method, payment_transaction_no, status, response_code, transaction_status, ticket_synced, created_at)
             VALUES (?, ?, 'buyer_durability_101', 85000, 'VNPAY', ?, 'SUCCESS', '00', '00', 0, NOW())`,
            [txnSuccessId, booking.id, txnAttempt1]
        );

        // 4. Do FAILED da hoan thanh kiem tra o T1, FAILED gui lenh CANCEL sang Ticket Service (mo phong dispatch lenh)
        const cancelRes = await ticketClient.confirmPayment(booking.id, {
            bookingId: booking.id,
            paymentStatus: 'FAILED',
            bookingStatus: 'CANCELLED',
            paymentTime: new Date().toISOString(),
        });
        assert.equal(cancelRes.success, true);

        // Xac minh ket qua tai Ticket Service: Don ve va ghe Da chuyen sang cancelled
        const [bRowsCancelled] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [booking.id]);
        assert.equal(bRowsCancelled[0].status, 'CANCELLED');
        assert.equal(bRowsCancelled[0].payment_status, 'FAILED');

        const [sRowsCancelled] = await ticketPool.query('SELECT status FROM booking_seats WHERE booking_id = ?', [booking.id]);
        assert.equal(sRowsCancelled[0].status, 'CANCELLED');

        // 5. Bay gio Attempt 1 (SUCCESS) gui callback xac nhan thanh toan hoac Reconciliation quet qua:
        // Ticket Service tu choi confirm vi don da CANCELLED (State Machine an toan)
        const confirmAttempt1 = await ticketClient.confirmPayment(booking.id, {
            bookingId: booking.id,
            paymentTransactionNo: txnAttempt1,
            paymentStatus: 'PAID',
            bookingStatus: 'CONFIRMED',
            totalAmount: 85000,
            paymentTime: new Date().toISOString(),
        });
        assert.equal(confirmAttempt1.success, false);
        assert.equal(confirmAttempt1.isCancelled, true);

        // 6. Xu ly phuc hoi & bao ve tai chinh (Requirement 5):
        // Payment Service danh dau ban ghi SUCCESS de doi soat hoan tien thu cong, TUYET DOI khong tu y cap lai ve
        await reconcilePendingTransactions();

        // 7. Xac minh toan bo ket qua cuoi cung:
        // - Booking va ghe o Ticket Service Tuyet doi khong bi hoi sinh (van Cancelled)
        const [bRowsFinal] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [booking.id]);
        assert.equal(bRowsFinal[0].status, 'CANCELLED');
        assert.equal(bRowsFinal[0].payment_status, 'FAILED');

        const [sRowsFinal] = await ticketPool.query('SELECT status FROM booking_seats WHERE booking_id = ?', [booking.id]);
        assert.equal(sRowsFinal[0].status, 'CANCELLED');

        // - Payment Ledger: Giao dich SUCCESS duoc bao toan 100%, ghi nhan ro rang loi doi soat de hoan tien thu cong
        const [pRowsSuccessFinal] = await paymentPool.query(
            'SELECT status, sync_retry_count, last_sync_error, ticket_synced FROM payment_transactions WHERE id = ?',
            [txnSuccessId]
        );
        assert.equal(pRowsSuccessFinal[0].status, 'SUCCESS');
        assert.equal(pRowsSuccessFinal[0].sync_retry_count, 999);
        assert.equal(pRowsSuccessFinal[0].last_sync_error, 'BOOKING_ALREADY_CANCELLED_REQUIRES_MANUAL_REFUND');
        assert.equal(pRowsSuccessFinal[0].ticket_synced, 0);
    });

    test('Scenario 10.F - Booking đã CONFIRMED/PAID: Callback SUCCESS của TxnA lặp lại là idempotent (không refund flag); Callback SUCCESS của TxnB khác được lưu với ticket_synced=0, sync_retry_count=999, requiresManualReview', async () => {
        const booking = await createTestBooking(buyerToken, 'C1', 85000);
        const txnNoA = `TXN_PRIMARY_A_${Date.now()}`;
        const txnNoB = `TXN_ADDITIONAL_B_${Date.now()}`;

        // Buoc 1: Xac nhan thanh toan ban dau cho giao dich chinh TxnA
        const successAParams = {
            vnp_TxnRef: booking.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnNoA,
            vnp_BankCode: 'NCB',
            vnp_OrderInfo: 'Primary Payment A',
        };
        const queryA = buildSignedVNPayQuery(successAParams);
        const resA = await request(paymentBaseUrl, `/payments/vnpay-return?${queryA}`);
        assert.equal(resA.status, 200);
        assert.equal(resA.data.success, true);
        assert.equal(resA.data.ticketSynced, true);

        // Kiem tra Ticket Service: Booking va ghe da CONFIRMED / PAID voi paymentTransactionNo = txnNoA
        const [bRows1] = await ticketPool.query('SELECT status, payment_status, payment_transaction_no FROM bookings WHERE id = ?', [booking.id]);
        assert.equal(bRows1[0].status, 'CONFIRMED');
        assert.equal(bRows1[0].payment_status, 'PAID');
        assert.equal(bRows1[0].payment_transaction_no, txnNoA);

        const [sRows1] = await ticketPool.query('SELECT status FROM booking_seats WHERE booking_id = ?', [booking.id]);
        assert.equal(sRows1[0].status, 'CONFIRMED');

        // Buoc 2: Callback SUCCESS cua TxnA lap lai (Return & IPN)
        const resADupReturn = await request(paymentBaseUrl, `/payments/vnpay-return?${queryA}`);
        assert.equal(resADupReturn.status, 200);
        assert.equal(resADupReturn.data.success, true);
        assert.equal(resADupReturn.data.requiresManualReview, undefined);

        const resADupIpn = await request(paymentBaseUrl, `/payments/vnpay-ipn?${queryA}`);
        assert.equal(resADupIpn.status, 200);
        assert.equal(resADupIpn.data.RspCode, '02'); // Order already confirmed

        // Kiem tra Payment DB: TxnA co dung 1 ban ghi, khong bi gan nhan hoan tien
        const [rowsA] = await paymentPool.query('SELECT * FROM payment_transactions WHERE payment_transaction_no = ?', [txnNoA]);
        assert.equal(rowsA.length, 1);
        assert.equal(rowsA[0].status, 'SUCCESS');
        assert.equal(rowsA[0].ticket_synced, 1);
        assert.notEqual(rowsA[0].sync_retry_count, 999);
        assert.equal(rowsA[0].last_sync_error, null);

        // Buoc 3: Callback SUCCESS cua TxnB khac den cho booking da PAID
        const successBParams = {
            vnp_TxnRef: booking.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnNoB,
            vnp_BankCode: 'NCB',
            vnp_OrderInfo: 'Additional Payment B',
        };
        const queryB = buildSignedVNPayQuery(successBParams);
        const resB = await request(paymentBaseUrl, `/payments/vnpay-return?${queryB}`);
        assert.equal(resB.status, 200);
        assert.equal(resB.data.requiresManualReview, true);
        assert.equal(resB.data.financialStatus, 'SUCCESS');
        assert.equal(resB.data.ticketSynced, false);
        assert.match(resB.data.message, /Cần đối soát và xử lý hoàn tiền thủ công/i);

        // Kiem tra Payment DB: Ban ghi TxnB duoc luu voi status='SUCCESS', ticket_synced=0, sync_retry_count=999
        const [rowsB] = await paymentPool.query('SELECT * FROM payment_transactions WHERE payment_transaction_no = ?', [txnNoB]);
        assert.equal(rowsB.length, 1);
        assert.equal(rowsB[0].status, 'SUCCESS');
        assert.equal(rowsB[0].ticket_synced, 0);
        assert.equal(rowsB[0].sync_retry_count, 999);
        assert.equal(rowsB[0].last_sync_error, 'ADDITIONAL_SUCCESS_AFTER_PAID_REQUIRES_MANUAL_REFUND');

        // Buoc 4: Callback TxnB lap lai qua IPN -> Khong tao ban ghi thu hai
        const resBDupIpn = await request(paymentBaseUrl, `/payments/vnpay-ipn?${queryB}`);
        assert.equal(resBDupIpn.status, 200);
        assert.equal(resBDupIpn.data.RspCode, '02');

        const [rowsBAfter] = await paymentPool.query('SELECT * FROM payment_transactions WHERE payment_transaction_no = ?', [txnNoB]);
        assert.equal(rowsBAfter.length, 1);

        // Buoc 5: Booking va ghe o Ticket Service van giu nguyen CONFIRMED / PAID, khong goi Ticket xac nhan ve lan hai
        const [bRows2] = await ticketPool.query('SELECT status, payment_status, payment_transaction_no FROM bookings WHERE id = ?', [booking.id]);
        assert.equal(bRows2[0].status, 'CONFIRMED');
        assert.equal(bRows2[0].payment_status, 'PAID');
        assert.equal(bRows2[0].payment_transaction_no, txnNoA); // Giu nguyen txnNoA, khong bi doi thanh txnNoB

        const [sRows2] = await ticketPool.query('SELECT status FROM booking_seats WHERE booking_id = ?', [booking.id]);
        assert.equal(sRows2[0].status, 'CONFIRMED');

        // Chay reconciliation: TxnB bi bo qua do sync_retry_count = 999
        await reconcilePendingTransactions();

        const [rowsBRecon] = await paymentPool.query('SELECT ticket_synced, sync_retry_count FROM payment_transactions WHERE payment_transaction_no = ?', [txnNoB]);
        assert.equal(rowsBRecon[0].ticket_synced, 0);
        assert.equal(rowsBRecon[0].sync_retry_count, 999);
    });

    test('Scenario 10.G - Booking đã PAID: Fail-fast khi ghi DB lỗi, từ chối khi sai số tiền hoặc khác booking', async () => {
        const booking = await createTestBooking(buyerToken, 'C2', 85000);
        const txnNoA = `TXN_PRIMARY_G_${Date.now()}`;

        // Buoc 1: Confirm don ve voi TxnA
        const successAParams = {
            vnp_TxnRef: booking.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnNoA,
            vnp_BankCode: 'NCB',
        };
        await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(successAParams)}`);

        // Buoc 2: Callback cho booking da PAID nhung sai so tien (Amount Mismatch) -> Bi tu choi
        const wrongAmountParams = {
            vnp_TxnRef: booking.id,
            vnp_Amount: 5000000, // Sai so tien
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: `TXN_WRONG_AMT_${Date.now()}`,
            vnp_BankCode: 'NCB',
        };
        const resWrongAmt = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(wrongAmountParams)}`);
        assert.equal(resWrongAmt.status, 400);

        const resWrongAmtIpn = await request(paymentBaseUrl, `/payments/vnpay-ipn?${buildSignedVNPayQuery(wrongAmountParams)}`);
        assert.equal(resWrongAmtIpn.status, 200);
        assert.equal(resWrongAmtIpn.data.RspCode, '04'); // Invalid amount

        // Buoc 3: Callback thieu vnp_TransactionNo -> Fail-fast bao loi ro rang
        const missingTxnParams = {
            vnp_TxnRef: booking.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: '', // Thieu transaction no
            vnp_BankCode: 'NCB',
        };
        const resMissingTxn = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(missingTxnParams)}`);
        assert.equal(resMissingTxn.status, 400);
        assert.match(resMissingTxn.data.error, /Thiếu vnp_TransactionNo/i);

        const resMissingTxnIpn = await request(paymentBaseUrl, `/payments/vnpay-ipn?${buildSignedVNPayQuery(missingTxnParams)}`);
        assert.equal(resMissingTxnIpn.status, 200);
        assert.equal(resMissingTxnIpn.data.RspCode, '01');

        // Buoc 4: Gia lap loi CSDL khi luu giao dich SUCCESS bo sung: Return tra ve 500, IPN tra ve 99
        const originalQuery = paymentPool.query.bind(paymentPool);
        try {
            paymentPool.query = async (...args) => {
                if (typeof args[0] === 'string' && args[0].includes('INSERT INTO payment_transactions')) {
                    throw new Error('Simulated Database Crash during persistSuccessForPaidBooking');
                }
                return originalQuery(...args);
            };

            const crashParams = {
                vnp_TxnRef: booking.id,
                vnp_Amount: 8500000,
                vnp_ResponseCode: '00',
                vnp_TransactionStatus: '00',
                vnp_TmnCode: VNPAY_TMN_CODE,
                vnp_TransactionNo: `TXN_CRASH_${Date.now()}`,
                vnp_BankCode: 'NCB',
            };
            const resCrash = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(crashParams)}`);
            assert.equal(resCrash.status, 500);
            assert.match(resCrash.data.error, /Simulated Database Crash/i);

            const resCrashIpn = await request(paymentBaseUrl, `/payments/vnpay-ipn?${buildSignedVNPayQuery(crashParams)}`);
            assert.equal(resCrashIpn.status, 200);
            assert.equal(resCrashIpn.data.RspCode, '99');
        } finally {
            paymentPool.query = originalQuery;
        }
    });
});

// SUITE 11: Safe Payment Attempt Identification Suite (R3.2 Task B)

describe('11. Safe Payment Attempt Identification Suite (R3.2 Task B)', () => {
    let buyerToken;

    before(() => {
        buyerToken = createJwt({ userId: 'buyer_task_b', sub: 'buyertaskb@example.com' });
    });

    test('11.1 - Hai payment URL cho cùng một đơn vé sinh ra 2 vnp_TxnRef khác nhau và khớp với payment_transactions.id', async () => {
        const booking = await createTestBooking(buyerToken, 'D1', 85000);

        // Luot tao URL thu nhat (sinh tu dong tu booking creation)
        assert.ok(booking.paymentUrl, 'Booking creation phải trả về paymentUrl');
        const url1 = booking.paymentUrl;
        const txnRef1Match = url1.match(/vnp_TxnRef=([^&]+)/);
        assert.ok(txnRef1Match, 'URL 1 phải chứa vnp_TxnRef');
        const txnRef1 = decodeURIComponent(txnRef1Match[1]);
        assert.ok(txnRef1.startsWith('TX'), `txnRef1 (${txnRef1}) phải là ID giao dịch nội bộ`);

        // Luot tao URL thu hai cho cung don ve
        const res2 = await request(paymentBaseUrl, '/payments/create-url', {
            method: 'POST',
            headers: { Authorization: `Bearer ${buyerToken}` },
            body: { bookingId: booking.id },
        });
        assert.equal(res2.status, 200);
        assert.equal(res2.data.success, true);
        const url2 = res2.data.paymentUrl;
        const txnRef2Match = url2.match(/vnp_TxnRef=([^&]+)/);
        assert.ok(txnRef2Match, 'URL 2 phải chứa vnp_TxnRef');
        const txnRef2 = decodeURIComponent(txnRef2Match[1]);
        assert.ok(txnRef2.startsWith('TX'), `txnRef2 (${txnRef2}) phải là ID giao dịch nội bộ`);

        // Dam bao 2 vnp_TxnRef la khac biet hoan toan
        assert.notEqual(txnRef1, txnRef2, 'Hai lượt thanh toán của cùng một đơn vé phải có 2 txnRef khác biệt');

        // Kiem tra trong CSDL Payment: Da luu ben vung 2 ban ghi INITIATED tuong ung
        const [txnRows] = await paymentPool.query(
            'SELECT id, booking_id, status FROM payment_transactions WHERE id IN (?, ?) ORDER BY created_at ASC',
            [txnRef1, txnRef2]
        );
        assert.equal(txnRows.length, 2);
        assert.equal(txnRows[0].booking_id, booking.id);
        assert.equal(txnRows[0].status, 'INITIATED');
        assert.equal(txnRows[1].booking_id, booking.id);
        assert.equal(txnRows[1].status, 'INITIATED');
    });

    test('11.2 - Callback SUCCESS cập nhật chính xác bản ghi attempt INITIATED (Không sinh orphan row)', async () => {
        const booking = await createTestBooking(buyerToken, 'D2', 85000);
        const attemptId = decodeURIComponent(booking.paymentUrl.match(/vnp_TxnRef=([^&]+)/)[1]);
        const txnNo = `TXN_ATTEMPT_SUCCESS_${Date.now()}`;

        // Callback Return SUCCESS voi vnp_TxnRef = attemptId
        const params = {
            vnp_TxnRef: attemptId,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnNo,
            vnp_BankCode: 'NCB',
            vnp_PayDate: '20261120150000',
            vnp_OrderInfo: 'Thanh toan ve test',
        };
        const resReturn = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(params)}`);
        assert.equal(resReturn.status, 200);
        assert.equal(resReturn.data.success, true);
        assert.equal(resReturn.data.booking.id, booking.id);

        // Kiem tra CSDL Payment: Dung ban ghi co id = attemptId duoc UPDATE thanh SUCCESS
        const [rows] = await paymentPool.query(
            'SELECT * FROM payment_transactions WHERE id = ?',
            [attemptId]
        );
        assert.equal(rows.length, 1);
        assert.equal(rows[0].status, 'SUCCESS');
        assert.equal(rows[0].payment_transaction_no, txnNo);
        assert.equal(rows[0].ticket_synced, 1);

        // Kiem tra khong co ban ghi mo coi (orphan row) nao khac cho booking nay
        const [allBookingRows] = await paymentPool.query(
            'SELECT id FROM payment_transactions WHERE booking_id = ?',
            [booking.id]
        );
        assert.equal(allBookingRows.length, 1, 'Chỉ được có đúng 1 bản ghi giao dịch, không được sinh orphan row');
    });

    test('11.3 - Tương thích ngược: Callback Legacy với vnp_TxnRef = bookingId tiếp tục hoạt động thông suốt', async () => {
        const booking = await createTestBooking(buyerToken, 'D3', 85000);
        const legacyTxnNo = `TXN_LEGACY_${Date.now()}`;

        const legacyParams = {
            vnp_TxnRef: booking.id, // vnp_TxnRef la bookingId truyen thong
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: legacyTxnNo,
            vnp_BankCode: 'NCB',
        };
        const resReturn = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(legacyParams)}`);
        assert.equal(resReturn.status, 200);
        assert.equal(resReturn.data.success, true);
        assert.equal(resReturn.data.booking.id, booking.id);

        // Ticket Service duoc dong bo CONFIRMED / PAID
        const [bRows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [booking.id]);
        assert.equal(bRows[0].status, 'CONFIRMED');
        assert.equal(bRows[0].payment_status, 'PAID');

        // CSDL Payment Service luu dung ban ghi SUCCESS
        const [pRows] = await paymentPool.query('SELECT * FROM payment_transactions WHERE payment_transaction_no = ?', [legacyTxnNo]);
        assert.equal(pRows.length, 1);
        assert.equal(pRows[0].status, 'SUCCESS');
        assert.equal(pRows[0].booking_id, booking.id);
    });

    test('11.4 - Attempt A FAILED không được hủy booking khi Attempt B vẫn đang hoạt động (INITIATED < 15 phút)', async () => {
        const booking = await createTestBooking(buyerToken, 'D4', 85000);

        // Attempt A (duoc tao cung booking)
        const attemptA = decodeURIComponent(booking.paymentUrl.match(/vnp_TxnRef=([^&]+)/)[1]);

        // Tao Attempt B (nguoi dung mo lai tab hoac tao link thanh toan moi)
        const resUrlB = await request(paymentBaseUrl, '/payments/create-url', {
            method: 'POST',
            headers: { Authorization: `Bearer ${buyerToken}` },
            body: { bookingId: booking.id },
        });
        const attemptB = decodeURIComponent(resUrlB.data.paymentUrl.match(/vnp_TxnRef=([^&]+)/)[1]);
        assert.notEqual(attemptA, attemptB);

        // Gui callback FAILED cho Attempt A (vi du nguoi dung huy thanh toan o tab 1)
        const failParamsA = {
            vnp_TxnRef: attemptA,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '24', // Nguoi dung huy giao dich
            vnp_TransactionStatus: '02',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: `TXN_FAIL_A_${Date.now()}`,
            vnp_BankCode: 'NCB',
        };
        const resFailA = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(failParamsA)}`);
        assert.equal(resFailA.status, 200);
        assert.equal(resFailA.data.isSuccess, false);
        assert.match(resFailA.data.message, /còn lượt thanh toán khác đang hoạt động/i);

        // Kiem tra Ticket Service: Booking va ghe TUYET DOI van la PENDING_PAYMENT / UNPAID!
        const [bRows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [booking.id]);
        assert.equal(bRows[0].status, 'PENDING_PAYMENT');
        assert.equal(bRows[0].payment_status, 'UNPAID');

        const [sRows] = await ticketPool.query('SELECT status FROM booking_seats WHERE booking_id = ?', [booking.id]);
        assert.equal(sRows[0].status, 'PENDING_PAYMENT');

        // Gio nguoi dung hoan tat thanh toan thanh cong o Attempt B:
        const successTxnB = `TXN_SUCCESS_B_${Date.now()}`;
        const successParamsB = {
            vnp_TxnRef: attemptB,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: successTxnB,
            vnp_BankCode: 'NCB',
        };
        const resSuccessB = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(successParamsB)}`);
        assert.equal(resSuccessB.status, 200);
        assert.equal(resSuccessB.data.success, true);

        // Don ve duoc xac nhan thanh cong CONFIRMED / PAID!
        const [bFinal] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [booking.id]);
        assert.equal(bFinal[0].status, 'CONFIRMED');
        assert.equal(bFinal[0].payment_status, 'PAID');
    });

    test('11.5 - Đơn vé đã CANCELLED nhận callback SUCCESS của một attempt: không hồi sinh, ghi nhận SUCCESS kèm cờ hoàn tiền thủ công', async () => {
        const booking = await createTestBooking(buyerToken, 'D5', 85000);
        const attemptId = decodeURIComponent(booking.paymentUrl.match(/vnp_TxnRef=([^&]+)/)[1]);

        // Gia lap don ve bi huy qua han tren Ticket Service
        await ticketPool.query("UPDATE bookings SET status = 'CANCELLED', payment_status = 'FAILED' WHERE id = ?", [booking.id]);
        await ticketPool.query("UPDATE booking_seats SET status = 'CANCELLED' WHERE booking_id = ?", [booking.id]);

        // VNPay tra callback SUCCESS den muon cho attempt nay
        const txnNo = `TXN_LATE_SUCCESS_${Date.now()}`;
        const lateParams = {
            vnp_TxnRef: attemptId,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnNo,
            vnp_BankCode: 'NCB',
        };
        const resReturn = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(lateParams)}`);
        assert.equal(resReturn.status, 400);
        assert.equal(resReturn.data.financialStatus, 'SUCCESS');
        assert.match(resReturn.data.error, /hoàn tiền/i);

        // Kiem tra Ticket Service: Khong bi hoi sinh, van la CANCELLED / FAILED
        const [bRows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [booking.id]);
        assert.equal(bRows[0].status, 'CANCELLED');
        assert.equal(bRows[0].payment_status, 'FAILED');

        // Kiem tra Payment DB: Ban ghi attempt duoc ghi nhan la SUCCESS voi co yeu cau hoan tien
        const [pRows] = await paymentPool.query('SELECT * FROM payment_transactions WHERE id = ?', [attemptId]);
        assert.equal(pRows.length, 1);
        assert.equal(pRows[0].status, 'SUCCESS');
        assert.equal(pRows[0].sync_retry_count, 999);
        assert.equal(pRows[0].last_sync_error, 'BOOKING_ALREADY_CANCELLED_REQUIRES_MANUAL_REFUND');
    });

    test('11.6 - Giao dịch SUCCESS bổ sung cho booking đã PAID cập nhật đúng attempt và gắn cờ đối soát hoàn tiền', async () => {
        const booking = await createTestBooking(buyerToken, 'D6', 85000);

        // Attempt 1 duoc sinh cung booking
        const attempt1 = decodeURIComponent(booking.paymentUrl.match(/vnp_TxnRef=([^&]+)/)[1]);

        // Attempt 2 duoc tao them
        const resUrl2 = await request(paymentBaseUrl, '/payments/create-url', {
            method: 'POST',
            headers: { Authorization: `Bearer ${buyerToken}` },
            body: { bookingId: booking.id },
        });
        const attempt2 = decodeURIComponent(resUrl2.data.paymentUrl.match(/vnp_TxnRef=([^&]+)/)[1]);

        // Attempt 1 thanh toan thanh cong
        const txnNo1 = `TXN_PRIMARY_${Date.now()}`;
        const params1 = {
            vnp_TxnRef: attempt1,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnNo1,
            vnp_BankCode: 'NCB',
        };
        const res1 = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(params1)}`);
        assert.equal(res1.status, 200);
        assert.equal(res1.data.success, true);

        // Attempt 2 cung tra ve SUCCESS (khach hang thanh toan dup o 2 tab khac nhau)
        const txnNo2 = `TXN_DUPLICATE_PAID_${Date.now()}`;
        const params2 = {
            vnp_TxnRef: attempt2,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnNo2,
            vnp_BankCode: 'NCB',
        };
        const res2 = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(params2)}`);
        assert.equal(res2.status, 200);
        assert.equal(res2.data.requiresManualReview, true);
        assert.match(res2.data.message, /Cần đối soát và xử lý hoàn tiền thủ công/i);

        // Kiem tra Payment DB: Ban ghi attempt2 duoc cap nhat dung, status = SUCCESS, co co manual review
        const [pRows2] = await paymentPool.query('SELECT * FROM payment_transactions WHERE id = ?', [attempt2]);
        assert.equal(pRows2.length, 1);
        assert.equal(pRows2[0].status, 'SUCCESS');
        assert.equal(pRows2[0].payment_transaction_no, txnNo2);
        assert.equal(pRows2[0].sync_retry_count, 999);
        assert.equal(pRows2[0].last_sync_error, 'ADDITIONAL_SUCCESS_AFTER_PAID_REQUIRES_MANUAL_REFUND');

        // Tong cong cho booking nay dung 2 ban ghi (attempt1 va attempt2), zero orphan rows!
        const [allRows] = await paymentPool.query('SELECT id FROM payment_transactions WHERE booking_id = ?', [booking.id]);
        assert.equal(allRows.length, 2);
    });
});

describe('12. Final Attempt Binding Integrity Suite (R3.2 Final Integrity Hotfix)', () => {
    let buyerToken;

    before(() => {
        buyerToken = createJwt({ userId: 'buyer_suite12', sub: 'buyer12@example.com' });
    });

    test('12.A - Attempt SUCCESS đã gắn BANK_OLD, callback khác mang BANK_NEW -> BANK_OLD không bị ghi đè, lưu bản ghi đối soát', async () => {
        const booking = await createTestBooking(buyerToken, 'C6', 85000);
        const attempt1 = decodeURIComponent(booking.paymentUrl.match(/vnp_TxnRef=([^&]+)/)[1]);

        // Callback dau tien voi BANK_OLD
        const bankOldNo = `BANK_OLD_${Date.now()}`;
        const paramsOld = {
            vnp_TxnRef: attempt1,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: bankOldNo,
            vnp_BankCode: 'NCB',
            vnp_OrderInfo: 'Primary Old Bank',
        };
        const resOld = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(paramsOld)}`);
        assert.equal(resOld.status, 200);
        assert.equal(resOld.data.success, true);

        // Kiem tra attempt1 da gan chat voi BANK_OLD
        const [rowsOld] = await paymentPool.query('SELECT * FROM payment_transactions WHERE id = ?', [attempt1]);
        assert.equal(rowsOld.length, 1);
        assert.equal(rowsOld[0].status, 'SUCCESS');
        assert.equal(rowsOld[0].payment_transaction_no, bankOldNo);

        // Callback thu hai cho cung attempt1 nhung mang BANK_NEW
        const bankNewNo = `BANK_NEW_${Date.now()}`;
        const paramsNew = {
            vnp_TxnRef: attempt1,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: bankNewNo,
            vnp_BankCode: 'SCB',
            vnp_OrderInfo: 'Conflict New Bank',
        };
        const resNew = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(paramsNew)}`);
        assert.equal(resNew.status, 200);
        assert.equal(resNew.data.requiresManualReview, true);

        // Kiem tra CSDL: attempt1 VAN GIU BANK_OLD (khong bi ghi de!)
        const [rowsAfter] = await paymentPool.query('SELECT * FROM payment_transactions WHERE id = ?', [attempt1]);
        assert.equal(rowsAfter[0].payment_transaction_no, bankOldNo, 'BANK_OLD tuyệt đối không bị ghi đè');
        assert.equal(rowsAfter[0].status, 'SUCCESS');

        // Kiem tra CSDL: Co them ban ghi doi soat rieng cho BANK_NEW
        const [rowsNew] = await paymentPool.query('SELECT * FROM payment_transactions WHERE payment_transaction_no = ?', [bankNewNo]);
        assert.equal(rowsNew.length, 1);
        assert.equal(rowsNew[0].status, 'SUCCESS');
        assert.equal(rowsNew[0].sync_retry_count, 999);
        assert.match(rowsNew[0].last_sync_error, /ATTEMPT_ALREADY_BOUND_TO_DIFFERENT_TRANSACTION/i);
    });

    test('12.B - Hai attempt cùng booking sử dụng trùng transaction number -> không lấy nhầm transaction của attempt khác', async () => {
        const booking = await createTestBooking(buyerToken, 'C7', 85000);
        const attempt1 = decodeURIComponent(booking.paymentUrl.match(/vnp_TxnRef=([^&]+)/)[1]);

        // Tao attempt 2
        const resUrl2 = await request(paymentBaseUrl, '/payments/create-url', {
            method: 'POST',
            headers: { Authorization: `Bearer ${buyerToken}` },
            body: { bookingId: booking.id },
        });
        const attempt2 = decodeURIComponent(resUrl2.data.paymentUrl.match(/vnp_TxnRef=([^&]+)/)[1]);

        // attempt 1 hoan tat thanh cong voi txnNo
        const txnShared = `TXN_BOUND_12B_${Date.now()}`;
        const params1 = {
            vnp_TxnRef: attempt1,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnShared,
            vnp_BankCode: 'NCB',
        };
        const res1 = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(params1)}`);
        assert.equal(res1.status, 200);

        // Bay gio gui callback cho attempt2 nhung lai mang cung txnShared
        const params2 = {
            vnp_TxnRef: attempt2,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnShared,
            vnp_BankCode: 'NCB',
        };
        const res2 = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(params2)}`);
        assert.equal(res2.status, 400);
        assert.match(res2.data.error, /gán cho attempt/i);

        // Kiem tra IPN cung tu choi tuong tu (RspCode 01)
        const ipnRes = await request(paymentBaseUrl, `/payments/vnpay-ipn?${buildSignedVNPayQuery(params2)}`);
        assert.equal(ipnRes.status, 200);
        assert.equal(ipnRes.data.RspCode, '01');

        // Kiem tra CSDL: attempt2 khong bi gan nham txnShared
        const [rows2] = await paymentPool.query('SELECT * FROM payment_transactions WHERE id = ?', [attempt2]);
        assert.equal(rows2[0].payment_transaction_no, null);
    });

    test('12.C - ER_DUP_ENTRY do transaction vừa được ghi cho booking khác -> ownership mismatch, không xác nhận vé', async () => {
        const booking1 = await createTestBooking(buyerToken, 'C8', 85000);
        const booking2 = await createTestBooking(buyerToken, 'C9', 85000);

        const attempt1 = decodeURIComponent(booking1.paymentUrl.match(/vnp_TxnRef=([^&]+)/)[1]);
        const attempt2 = decodeURIComponent(booking2.paymentUrl.match(/vnp_TxnRef=([^&]+)/)[1]);

        const crossTxnNo = `TXN_CROSS_12C_${Date.now()}`;

        // Ghi transaction cho Booking 1
        const params1 = {
            vnp_TxnRef: attempt1,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: crossTxnNo,
            vnp_BankCode: 'NCB',
        };
        await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(params1)}`);

        // Gui callback cho Booking 2 voi cung crossTxnNo
        const params2 = {
            vnp_TxnRef: attempt2,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: crossTxnNo,
            vnp_BankCode: 'NCB',
        };
        const res2 = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(params2)}`);
        assert.equal(res2.status, 400);
        assert.match(res2.data.error, /thuộc về đơn vé/i);

        // Kiem tra Ticket Service: Booking 2 khong duoc xac nhan
        const [b2Rows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [booking2.id]);
        assert.equal(b2Rows[0].status, 'PENDING_PAYMENT');
        assert.equal(b2Rows[0].payment_status, 'UNPAID');
    });

    test('12.D - Legacy callback đến khi booking có hai INITIATED attempts mới -> không chiếm nhầm attempt nào', async () => {
        const booking = await createTestBooking(buyerToken, 'F3', 85000);
        const attempt1 = decodeURIComponent(booking.paymentUrl.match(/vnp_TxnRef=([^&]+)/)[1]);

        // Tao attempt 2
        const resUrl2 = await request(paymentBaseUrl, '/payments/create-url', {
            method: 'POST',
            headers: { Authorization: `Bearer ${buyerToken}` },
            body: { bookingId: booking.id },
        });
        const attempt2 = decodeURIComponent(resUrl2.data.paymentUrl.match(/vnp_TxnRef=([^&]+)/)[1]);

        // Legacy callback su dung vnp_TxnRef = booking.id
        const legacyTxnNo = `TXN_LEGACY_12D_${Date.now()}`;
        const legacyParams = {
            vnp_TxnRef: booking.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: legacyTxnNo,
            vnp_BankCode: 'NCB',
            vnp_OrderInfo: 'Legacy Callback Test',
        };
        const resLegacy = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(legacyParams)}`);
        assert.equal(resLegacy.status, 200);
        assert.equal(resLegacy.data.success, true);

        // Kiem tra Csdl: attempt1 va attempt2 Khong bi chiem doat (van la Initiated, payment_transaction_no = null)
        const [a1Rows] = await paymentPool.query('SELECT * FROM payment_transactions WHERE id = ?', [attempt1]);
        assert.equal(a1Rows[0].status, 'INITIATED');
        assert.equal(a1Rows[0].payment_transaction_no, null);

        const [a2Rows] = await paymentPool.query('SELECT * FROM payment_transactions WHERE id = ?', [attempt2]);
        assert.equal(a2Rows[0].status, 'INITIATED');
        assert.equal(a2Rows[0].payment_transaction_no, null);

        // Ban ghi legacy duoc luu doc lap voi transaction number legacyTxnNo
        const [legRows] = await paymentPool.query('SELECT * FROM payment_transactions WHERE payment_transaction_no = ?', [legacyTxnNo]);
        assert.equal(legRows.length, 1);
        assert.equal(legRows[0].status, 'SUCCESS');
        assert.notEqual(legRows[0].id, attempt1);
        assert.notEqual(legRows[0].id, attempt2);

        // Booking o Ticket Service duoc xac nhan thanh cong
        const [bRows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [booking.id]);
        assert.equal(bRows[0].status, 'CONFIRMED');
        assert.equal(bRows[0].payment_status, 'PAID');
    });

    test('12.E - Unknown new-format attemptId -> fail closed, không insert một bản ghi giao dịch dưới ID không liên quan', async () => {
        const unknownAttemptId = `TX9999999999999999`;
        const txnNo = `TXN_UNKNOWN_${Date.now()}`;
        const params = {
            vnp_TxnRef: unknownAttemptId,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnNo,
            vnp_BankCode: 'NCB',
        };

        // Return URL tra 400
        const resReturn = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(params)}`);
        assert.equal(resReturn.status, 400);
        assert.match(resReturn.data.error, /lượt thanh toán/i);

        // IPN tra RspCode 01
        const resIpn = await request(paymentBaseUrl, `/payments/vnpay-ipn?${buildSignedVNPayQuery(params)}`);
        assert.equal(resIpn.status, 200);
        assert.equal(resIpn.data.RspCode, '01');

        // Kiem tra CSDL: Tuyet doi khong insert ban ghi nao voi txnNo hoac unknownAttemptId
        const [pRows] = await paymentPool.query('SELECT * FROM payment_transactions WHERE payment_transaction_no = ? OR id = ?', [txnNo, unknownAttemptId]);
        assert.equal(pRows.length, 0, 'Không được chèn bản ghi rác khi attemptId không tồn tại');
    });

    test('12.F - Return/IPN đồng thời cùng attempt và cùng transaction number -> idempotent', async () => {
        const booking = await createTestBooking(buyerToken, 'F4', 85000);
        const attempt1 = decodeURIComponent(booking.paymentUrl.match(/vnp_TxnRef=([^&]+)/)[1]);
        const txnConcurrent = `TXN_CONCURRENT_12F_${Date.now()}`;

        const params = {
            vnp_TxnRef: attempt1,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnConcurrent,
            vnp_BankCode: 'NCB',
        };
        const query = buildSignedVNPayQuery(params);

        // Gui Return va IPN dong thoi
        const [resReturn, resIpn] = await Promise.all([
            request(paymentBaseUrl, `/payments/vnpay-return?${query}`),
            request(paymentBaseUrl, `/payments/vnpay-ipn?${query}`),
        ]);

        assert.equal(resReturn.status, 200);
        assert.equal(resIpn.status, 200);
        assert.ok(resIpn.data.RspCode === '00' || resIpn.data.RspCode === '02');

        // Kiem tra CSDL: Dung 1 ban ghi duy nhat cho attempt1
        const [rows] = await paymentPool.query('SELECT * FROM payment_transactions WHERE id = ?', [attempt1]);
        assert.equal(rows.length, 1);
        assert.equal(rows[0].status, 'SUCCESS');
        assert.equal(rows[0].payment_transaction_no, txnConcurrent);

        // Booking duoc CONFIRMED / PAID
        const [bRows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [booking.id]);
        assert.equal(bRows[0].status, 'CONFIRMED');
        assert.equal(bRows[0].payment_status, 'PAID');
    });

    test('12.G - Hai SUCCESS thực sự khác nhau cho cùng booking -> cả hai khoản tiền được ghi nhận, không cấp vé hai lần', async () => {
        const booking = await createTestBooking(buyerToken, 'F5', 85000);
        const attempt1 = decodeURIComponent(booking.paymentUrl.match(/vnp_TxnRef=([^&]+)/)[1]);

        // Tao attempt 2
        const resUrl2 = await request(paymentBaseUrl, '/payments/create-url', {
            method: 'POST',
            headers: { Authorization: `Bearer ${buyerToken}` },
            body: { bookingId: booking.id },
        });
        const attempt2 = decodeURIComponent(resUrl2.data.paymentUrl.match(/vnp_TxnRef=([^&]+)/)[1]);

        // Attempt 1 tra SUCCESS
        const txn1 = `TXN_SUCC_1_12G_${Date.now()}`;
        const params1 = {
            vnp_TxnRef: attempt1,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txn1,
            vnp_BankCode: 'NCB',
        };
        const res1 = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(params1)}`);
        assert.equal(res1.status, 200);
        assert.equal(res1.data.success, true);

        // Attempt 2 cung tra SUCCESS thuc su (khoan tien thu 2)
        const txn2 = `TXN_SUCC_2_12G_${Date.now()}`;
        const params2 = {
            vnp_TxnRef: attempt2,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txn2,
            vnp_BankCode: 'SCB',
        };
        const res2 = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(params2)}`);
        assert.equal(res2.status, 200);
        assert.equal(res2.data.requiresManualReview, true);

        // Kiem tra CSDL: Ca 2 khoan tien deu duoc ghi nhan day du
        const [pRows1] = await paymentPool.query('SELECT * FROM payment_transactions WHERE id = ?', [attempt1]);
        assert.equal(pRows1[0].status, 'SUCCESS');
        assert.equal(pRows1[0].payment_transaction_no, txn1);

        const [pRows2] = await paymentPool.query('SELECT * FROM payment_transactions WHERE id = ?', [attempt2]);
        assert.equal(pRows2[0].status, 'SUCCESS');
        assert.equal(pRows2[0].payment_transaction_no, txn2);
        assert.equal(pRows2[0].sync_retry_count, 999);
        assert.match(pRows2[0].last_sync_error, /ADDITIONAL_SUCCESS_AFTER_PAID_REQUIRES_MANUAL_REFUND/i);

        // Kiem tra Ticket Service: Khong cap ve hai lan, ghe van la CONFIRMED (dung 1 ghe F5)
        const [seats] = await ticketPool.query('SELECT * FROM booking_seats WHERE booking_id = ?', [booking.id]);
        assert.equal(seats.length, 1);
        assert.equal(seats[0].seat_code, 'F5');
        assert.equal(seats[0].status, 'CONFIRMED');
    });

    test('12.H - Repeated manual-review callback (duplicate BANK_NEW callback to bound attempt) -> idempotent 200, IPN RspCode 02, no extra row inserted', async () => {
        const booking = await createTestBooking(buyerToken, 'F6', 85000);
        const attempt1 = decodeURIComponent(booking.paymentUrl.match(/vnp_TxnRef=([^&]+)/)[1]);

        // 1. Callback dau tien voi BANK_OLD gan attempt1
        const bankOldNo = `BANK_OLD_12H_${Date.now()}`;
        const paramsOld = {
            vnp_TxnRef: attempt1,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: bankOldNo,
            vnp_BankCode: 'NCB',
            vnp_OrderInfo: 'Old Bank 12H',
        };
        const resOld = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(paramsOld)}`);
        assert.equal(resOld.status, 200);
        assert.equal(resOld.data.success, true);

        // 2. Callback thu hai cho cung attempt1 nhung mang ma ngan hang BANK_NEW (conflict on bound attempt)
        const bankNewNo = `BANK_NEW_12H_${Date.now()}`;
        const paramsNew = {
            vnp_TxnRef: attempt1,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: bankNewNo,
            vnp_BankCode: 'SCB',
            vnp_OrderInfo: 'Conflict Bank 12H',
        };
        const resNew = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(paramsNew)}`);
        assert.equal(resNew.status, 200);
        assert.equal(resNew.data.requiresManualReview, true);

        // 3. Callback thu ba TRUNG LAP Return cua BANK_NEW cho attempt1 -> xu ly idempotent 200
        const resDupReturn = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(paramsNew)}`);
        assert.equal(resDupReturn.status, 200);
        assert.equal(resDupReturn.data.requiresManualReview, true);

        // 4. Callback thu tu TRUNG LAP IPN cua BANK_NEW cho attempt1 -> RspCode '02'
        const resDupIpn = await request(paymentBaseUrl, `/payments/vnpay-ipn?${buildSignedVNPayQuery(paramsNew)}`);
        assert.equal(resDupIpn.status, 200);
        assert.equal(resDupIpn.data.RspCode, '02');

        // 5. Kiem tra CSDL: Co chinh xac 2 ban ghi cho booking nay (khong insert them ban ghi duplicate)
        const [allRows] = await paymentPool.query(
            'SELECT id, payment_transaction_no, status, sync_retry_count, last_sync_error FROM payment_transactions WHERE booking_id = ? ORDER BY created_at ASC',
            [booking.id]
        );
        assert.equal(allRows.length, 2, 'Tuyệt đối chỉ có đúng 2 bản ghi trong DB cho booking này');
        assert.equal(allRows[0].payment_transaction_no, bankOldNo);
        assert.equal(allRows[1].payment_transaction_no, bankNewNo);
        assert.equal(allRows[1].sync_retry_count, 999);
        assert.match(allRows[1].last_sync_error, /ATTEMPT_ALREADY_BOUND_TO_DIFFERENT_TRANSACTION/i);
    });

    test('12.I - Reconciliation phải chờ Attempt B đang active: Attempt A FAILED không hủy booking khi Attempt B đang INITIATED', async () => {
        const booking = await createTestBooking(buyerToken, 'F7', 85000);
        const attemptA = decodeURIComponent(booking.paymentUrl.match(/vnp_TxnRef=([^&]+)/)[1]);

        // Tao Attempt B (active INITIATED)
        const resUrlB = await request(paymentBaseUrl, '/payments/create-url', {
            method: 'POST',
            headers: { Authorization: `Bearer ${buyerToken}` },
            body: { bookingId: booking.id },
        });
        const attemptB = decodeURIComponent(resUrlB.data.paymentUrl.match(/vnp_TxnRef=([^&]+)/)[1]);

        // Attempt A nhan callback FAILED
        const txnFailA = `TXN_FAIL_A_12I_${Date.now()}`;
        const paramsFailA = {
            vnp_TxnRef: attemptA,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '24',
            vnp_TransactionStatus: '02',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnFailA,
            vnp_BankCode: 'NCB',
        };
        const resFailA = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(paramsFailA)}`);
        assert.equal(resFailA.status, 200);
        assert.equal(resFailA.data.isSuccess, false);
        assert.match(resFailA.data.message, /còn lượt thanh toán khác/i);

        // Kiem tra Payment DB: attemptA status = FAILED, ticket_synced = 0
        const [aRows] = await paymentPool.query('SELECT status, ticket_synced FROM payment_transactions WHERE id = ?', [attemptA]);
        assert.equal(aRows[0].status, 'FAILED');
        assert.equal(aRows[0].ticket_synced, 0);

        // Chay reconciliation: Worker thay attemptB con active nen defer, KHONG huy booking
        await reconcilePendingTransactions();

        // Kiem tra Ticket DB: Booking van PENDING_PAYMENT / UNPAID, ghe F7 van PENDING_PAYMENT
        const [bRows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [booking.id]);
        assert.equal(bRows[0].status, 'PENDING_PAYMENT');
        assert.equal(bRows[0].payment_status, 'UNPAID');

        const [sRows] = await ticketPool.query('SELECT status FROM booking_seats WHERE booking_id = ?', [booking.id]);
        assert.equal(sRows[0].status, 'PENDING_PAYMENT');

        // Bay gio Attempt B thanh toan SUCCESS
        const txnSuccB = `TXN_SUCC_B_12I_${Date.now()}`;
        const paramsSuccB = {
            vnp_TxnRef: attemptB,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnSuccB,
            vnp_BankCode: 'NCB',
        };
        const resSuccB = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(paramsSuccB)}`);
        assert.equal(resSuccB.status, 200);
        assert.equal(resSuccB.data.success, true);

        // Booking chuyen thanh CONFIRMED / PAID, ghe F7 la CONFIRMED
        const [bRowsFinal] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [booking.id]);
        assert.equal(bRowsFinal[0].status, 'CONFIRMED');
        assert.equal(bRowsFinal[0].payment_status, 'PAID');

        const [sRowsFinal] = await ticketPool.query('SELECT status FROM booking_seats WHERE booking_id = ?', [booking.id]);
        assert.equal(sRowsFinal[0].status, 'CONFIRMED');

        // Chay lai reconciliation: attemptA duoc danh dau synced nho hasRecordedSuccess safeguard
        await reconcilePendingTransactions();
        const [aRowsFinal] = await paymentPool.query('SELECT status, ticket_synced FROM payment_transactions WHERE id = ?', [attemptA]);
        assert.equal(aRowsFinal[0].ticket_synced, 1);
    });

    test('12.J - Legacy FAILED callback đến khi booking có attempt mới đang active -> không hủy booking; attempt mới thành công xác nhận CONFIRMED', async () => {
        const booking = await createTestBooking(buyerToken, 'F8', 85000);
        const attemptB = decodeURIComponent(booking.paymentUrl.match(/vnp_TxnRef=([^&]+)/)[1]);

        // Gui legacy callback FAILED voi vnp_TxnRef = booking.id
        const txnLegacyFail = `TXN_LEGACY_FAIL_12J_${Date.now()}`;
        const legacyParams = {
            vnp_TxnRef: booking.id,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '24',
            vnp_TransactionStatus: '02',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnLegacyFail,
            vnp_BankCode: 'NCB',
            vnp_OrderInfo: 'Legacy Failed with Active Attempt',
        };
        const resLegacyFail = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(legacyParams)}`);
        assert.equal(resLegacyFail.status, 200);
        assert.equal(resLegacyFail.data.isSuccess, false);
        assert.match(resLegacyFail.data.message, /còn lượt thanh toán khác/i);

        // Kiem tra Ticket DB: Booking TUYET DOI KHONG bi huy, van la PENDING_PAYMENT / UNPAID
        const [bRows] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [booking.id]);
        assert.equal(bRows[0].status, 'PENDING_PAYMENT');
        assert.equal(bRows[0].payment_status, 'UNPAID');

        const [sRows] = await ticketPool.query('SELECT status FROM booking_seats WHERE booking_id = ?', [booking.id]);
        assert.equal(sRows[0].status, 'PENDING_PAYMENT');

        // Attempt B sau do tra ve SUCCESS
        const txnSuccB = `TXN_SUCC_B_12J_${Date.now()}`;
        const paramsSuccB = {
            vnp_TxnRef: attemptB,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnSuccB,
            vnp_BankCode: 'NCB',
        };
        const resSuccB = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(paramsSuccB)}`);
        assert.equal(resSuccB.status, 200);
        assert.equal(resSuccB.data.success, true);

        // Booking va ghe chuyen sang CONFIRMED / PAID
        const [bRowsFinal] = await ticketPool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [booking.id]);
        assert.equal(bRowsFinal[0].status, 'CONFIRMED');
        assert.equal(bRowsFinal[0].payment_status, 'PAID');

        const [sRowsFinal] = await ticketPool.query('SELECT status FROM booking_seats WHERE booking_id = ?', [booking.id]);
        assert.equal(sRowsFinal[0].status, 'CONFIRMED');
    });

    test('12.K - Final Ledger Status Correction: BANK_NEW FAILED -> SUCCESS triggers atomic update of manual-review row from FAILED to SUCCESS with response_code 00', async () => {
        // Step 1: Create booking, extract real Attempt A (TX...)
        const booking = await createTestBooking(buyerToken, 'F9', 85000);
        const attemptA = decodeURIComponent(booking.paymentUrl.match(/vnp_TxnRef=([^&]+)/)[1]);
        assert.ok(attemptA, 'Phải trích xuất được attemptA từ paymentUrl');

        // Step 2: BANK_OLD SUCCESS when Ticket not yet synced (simulate Ticket offline)
        const originalConfirm = ticketClient.confirmPayment.bind(ticketClient);
        ticketClient.confirmPayment = async () => ({
            success: false,
            status: 503,
            error: 'Ticket Service temporarily unreachable',
            isNetworkError: true,
        });

        const bankOldNo = `BANK_OLD_12K_${Date.now()}`;
        const paramsOld = {
            vnp_TxnRef: attemptA,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: bankOldNo,
            vnp_BankCode: 'NCB',
            vnp_OrderInfo: 'Old Bank 12K Success',
        };
        const resOld = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(paramsOld)}`);
        assert.equal(resOld.status, 200);

        // Khoi phuc Ticket Client
        ticketClient.confirmPayment = originalConfirm;

        // Kiem tra CSDL: attemptA da luu voi BANK_OLD, status = 'SUCCESS', ticket_synced = 0
        const [rowsOld] = await paymentPool.query(
            'SELECT id, payment_transaction_no, status, ticket_synced FROM payment_transactions WHERE id = ?',
            [attemptA]
        );
        assert.equal(rowsOld.length, 1);
        assert.equal(rowsOld[0].payment_transaction_no, bankOldNo);
        assert.equal(rowsOld[0].status, 'SUCCESS');
        assert.equal(rowsOld[0].ticket_synced, 0);

        // Step 3: BANK_NEW FAILED with same Attempt A -> creates manual-review row with status = 'FAILED'
        const bankNewNo = `BANK_NEW_12K_${Date.now()}`;
        const paramsNewFailed = {
            vnp_TxnRef: attemptA,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '24', // Nguoi dung huy giao dich
            vnp_TransactionStatus: '02',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: bankNewNo,
            vnp_BankCode: 'SCB',
            vnp_OrderInfo: 'New Bank 12K Failed',
        };
        const resNewFailed = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(paramsNewFailed)}`);
        assert.equal(resNewFailed.status, 200);
        assert.equal(resNewFailed.data.isSuccess, false);

        // Kiem tra trong CSDL: Ban ghi manual review duoc tao voi status = 'FAILED'
        const [manualRows] = await paymentPool.query(
            'SELECT id, payment_transaction_no, status, response_code, transaction_status, ticket_synced, sync_retry_count, last_sync_error FROM payment_transactions WHERE payment_transaction_no = ?',
            [bankNewNo]
        );
        assert.equal(manualRows.length, 1);
        assert.equal(manualRows[0].status, 'FAILED');
        assert.equal(manualRows[0].response_code, '24');
        assert.equal(manualRows[0].transaction_status, '02');
        assert.equal(manualRows[0].sync_retry_count, 999);
        assert.equal(manualRows[0].last_sync_error, 'ATTEMPT_ALREADY_BOUND_TO_DIFFERENT_TRANSACTION_MANUAL_REFUND');
        const manualRowId = manualRows[0].id;

        // Step 4: BANK_NEW SUCCESS with same vnp_TransactionNo -> triggers atomic update
        const paramsNewSuccess = {
            vnp_TxnRef: attemptA,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: bankNewNo,
            vnp_BankCode: 'SCB',
            vnp_OrderInfo: 'New Bank 12K Success After Failed',
        };
        const resNewSuccess = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(paramsNewSuccess)}`);
        assert.equal(resNewSuccess.status, 200);
        assert.equal(resNewSuccess.data.isSuccess, true);
        assert.equal(resNewSuccess.data.financialStatus, 'SUCCESS');
        assert.equal(resNewSuccess.data.requiresManualReview, true);
        assert.equal(resNewSuccess.data.ticketSynced, false);

        // Step 5: Verify in DB that BANK_NEW switched to SUCCESS, response_code = '00', transaction_status = '00'
        const [updatedManualRows] = await paymentPool.query(
            'SELECT id, payment_transaction_no, status, response_code, transaction_status, ticket_synced, sync_retry_count, last_sync_error FROM payment_transactions WHERE id = ?',
            [manualRowId]
        );
        assert.equal(updatedManualRows.length, 1);
        assert.equal(updatedManualRows[0].payment_transaction_no, bankNewNo);
        assert.equal(updatedManualRows[0].status, 'SUCCESS');
        assert.equal(updatedManualRows[0].response_code, '00');
        assert.equal(updatedManualRows[0].transaction_status, '00');
        assert.equal(updatedManualRows[0].ticket_synced, 0);
        assert.equal(updatedManualRows[0].sync_retry_count, 999);

        // Step 6: Verify in DB that BANK_OLD is unchanged
        const [oldRowsCheck] = await paymentPool.query(
            'SELECT id, payment_transaction_no, status, ticket_synced FROM payment_transactions WHERE id = ?',
            [attemptA]
        );
        assert.equal(oldRowsCheck.length, 1);
        assert.equal(oldRowsCheck[0].payment_transaction_no, bankOldNo);
        assert.equal(oldRowsCheck[0].status, 'SUCCESS');
        assert.equal(oldRowsCheck[0].ticket_synced, 0);

        // Step 7: Verify no 3rd row is created (exactly 2 rows for that booking)
        const [allBookingRows] = await paymentPool.query(
            'SELECT id, payment_transaction_no, status FROM payment_transactions WHERE booking_id = ?',
            [booking.id]
        );
        assert.equal(allBookingRows.length, 2, 'Chính xác chỉ có 2 bản ghi cho booking này trong payment_transactions');

        // Step 8: Verify no double ticketing (ticket_synced = 0, seats unchanged)
        const [seatRows] = await ticketPool.query(
            'SELECT * FROM booking_seats WHERE booking_id = ?',
            [booking.id]
        );
        assert.equal(seatRows.length, 1);
        assert.equal(seatRows[0].seat_code, 'F9');
        assert.equal(updatedManualRows[0].ticket_synced, 0);

        // Step 9: Repeated BANK_NEW SUCCESS callback via Return and IPN remains idempotent (Return 200, IPN RspCode 02)
        const resDupReturn = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(paramsNewSuccess)}`);
        assert.equal(resDupReturn.status, 200);
        assert.equal(resDupReturn.data.requiresManualReview, true);

        const resDupIpn = await request(paymentBaseUrl, `/payments/vnpay-ipn?${buildSignedVNPayQuery(paramsNewSuccess)}`);
        assert.equal(resDupIpn.status, 200);
        assert.equal(resDupIpn.data.RspCode, '02');

        // Step 10: Late FAILED callback cannot downgrade BANK_NEW from SUCCESS to FAILED
        const resLateFailed = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(paramsNewFailed)}`);
        assert.equal(resLateFailed.status, 200);

        const [finalManualRows] = await paymentPool.query(
            'SELECT id, status, response_code, transaction_status FROM payment_transactions WHERE id = ?',
            [manualRowId]
        );
        assert.equal(finalManualRows[0].status, 'SUCCESS', 'Late FAILED callback TUYỆT ĐỐI không được downgrade bản ghi sang FAILED');
        assert.equal(finalManualRows[0].response_code, '00');
        assert.equal(finalManualRows[0].transaction_status, '00');
    });

    test('F-02 Regression - Hai giao dịch hủy liên tiếp trên VNPay Sandbox cùng trả vnp_TransactionNo="0" đều chuyển về CANCELLED/FAILED mà không bị TRANSACTION_OWNERSHIP_MISMATCH', async () => {
        const buyerToken = createJwt({ userId: 'buyer_f02_cancel', sub: 'buyer_f02@example.com', role: 'USER' });

        // Tao 2 don ve khac nhau (moi don sinh 1 payment attempt TX... trong payment_transactions)
        const booking1 = await createTestBooking(buyerToken, 'B7', 85000);
        const booking2 = await createTestBooking(buyerToken, 'B8', 85000);
        assert.ok(booking1.paymentUrl, 'Booking 1 phải nhận được paymentUrl');
        assert.ok(booking2.paymentUrl, 'Booking 2 phải nhận được paymentUrl');

        const attempt1 = new URL(booking1.paymentUrl).searchParams.get('vnp_TxnRef');
        const attempt2 = new URL(booking2.paymentUrl).searchParams.get('vnp_TxnRef');
        assert.match(attempt1, /^TX/i);
        assert.match(attempt2, /^TX/i);

        // Lan huy 1 tu VNPay Sandbox: vnp_ResponseCode='24', vnp_TransactionStatus='02', vnp_TransactionNo='0'
        const cancelParams1 = {
            vnp_TxnRef: attempt1,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '24',
            vnp_TransactionStatus: '02',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: '0',
            vnp_BankCode: 'NCB',
            vnp_OrderInfo: `Thanh toan ve - Ma: ${booking1.id}`,
        };
        const resCancel1 = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(cancelParams1)}`);
        assert.equal(resCancel1.status, 200);
        assert.equal(resCancel1.data.isSuccess, false);
        assert.equal(resCancel1.data.booking.status, 'CANCELLED');
        assert.equal(resCancel1.data.booking.paymentStatus, 'FAILED');

        // Lan huy 2 tu VNPay Sandbox cho don khac: CUNG tra vnp_TransactionNo='0'
        const cancelParams2 = {
            vnp_TxnRef: attempt2,
            vnp_Amount: 8500000,
            vnp_ResponseCode: '24',
            vnp_TransactionStatus: '02',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: '0',
            vnp_BankCode: 'NCB',
            vnp_OrderInfo: `Thanh toan ve - Ma: ${booking2.id}`,
        };
        const resCancel2 = await request(paymentBaseUrl, `/payments/vnpay-return?${buildSignedVNPayQuery(cancelParams2)}`);
        assert.equal(resCancel2.status, 200, `Lần hủy thứ 2 với vnp_TransactionNo='0' không được lỗi 400: ${JSON.stringify(resCancel2.data)}`);
        assert.equal(resCancel2.data.isSuccess, false);
        assert.equal(resCancel2.data.booking.status, 'CANCELLED');
        assert.equal(resCancel2.data.booking.paymentStatus, 'FAILED');

        // Kiem tra DB: Ca 2 booking deu CANCELLED/FAILED, ghe deu duoc giai phong, va payment_transaction_no luu la NULL (khong luu '0')
        const [bRows] = await ticketPool.query(
            'SELECT id, status, payment_status FROM bookings WHERE id IN (?, ?)',
            [booking1.id, booking2.id]
        );
        assert.equal(bRows.length, 2);
        for (const row of bRows) {
            assert.equal(row.status, 'CANCELLED');
            assert.equal(row.payment_status, 'FAILED');
        }

        const [pRows] = await paymentPool.query(
            'SELECT id, status, payment_transaction_no, ticket_synced FROM payment_transactions WHERE id IN (?, ?)',
            [attempt1, attempt2]
        );
        assert.equal(pRows.length, 2);
        for (const row of pRows) {
            assert.equal(row.status, 'FAILED');
            assert.equal(row.payment_transaction_no, null, 'vnp_TransactionNo="0" phải được chuẩn hóa về NULL');
            assert.equal(row.ticket_synced, 1);
        }
    });
});
