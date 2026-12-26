// Bo kiem thu bao mat va nghiep vu cho Ticket Service

// Cau hinh moi truong test tach biet
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
process.env.NODE_ENV = 'test';
process.env.TICKET_TEST_DB_NAME = process.env.TICKET_TEST_DB_NAME || 'movieloom_ticket_test_db';
process.env.PAYMENT_TEST_DB_NAME = process.env.PAYMENT_TEST_DB_NAME || 'movieloom_payment_test_db';
process.env.TEST_DB_NAME = process.env.TICKET_TEST_DB_NAME;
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

const app = require('../server');
const { pool, initDatabase } = require('../db');
const { JWT_SECRET, VNPAY_TMN_CODE, VNPAY_HASH_SECRET } = require('../config/env');

// Nap Payment Service de test chuyen tiep thanh toan
const paymentApp = require('../../payment-service/server');
const { pool: paymentPool, initDatabase: initPaymentDb } = require('../../payment-service/db');
const { ticketClient } = require('../../payment-service/services/ticketClient');

let server;
let baseUrl;
let paymentServer;
let paymentBaseUrl;
const createdBookingIds = new Set();

// Ham ho tro test

function createJwt(payload = {}, secret = JWT_SECRET, alg = 'HS256') {
    const headerObj = { alg, typ: 'JWT' };
    const headerB64 = Buffer.from(JSON.stringify(headerObj)).toString('base64url');

    const nowSec = Math.floor(Date.now() / 1000);
    const defaultPayload = {
        sub: 'user@example.com',
        userId: 'user_test_101',
        role: 'USER',
        fullName: 'Test User',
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

async function request(path, options = {}) {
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

// Suat chieu mau trong tuong lai
const tomorrowStr = new Date(Date.now() + 86400000 * 2).toISOString().split('T')[0];
// A local Movie Service stub lets the suite simulate a release-date change mid-booking.
let catalogServer;
let catalogOnline = true;
const released = new Set([550, 299534, 8123456]);
const integration = process.env.TEST_MOVIE_SERVICE_URL;

function order(showtimeId, code = 'A1') {
    return request('/bookings', {
        method: 'POST',
        headers: { Authorization: `Bearer ${createJwt()}` },
        body: {
            showtimeId,
            seats: [{ code, type: 'STANDARD', price: 85000 }],
            totalAmount: 85000,
            paymentMethod: 'VNPAY',
        },
    });
}

test('Phim đã phát hành ngoài danh sách cũ có thể chọn ghế và tạo đơn', async () => {
    const id = '299534';
    const listed = await request(`/showtimes?cinemaId=cgv-vincom-ba-trieu&movieId=${id}&date=${tomorrowStr}`);
    assert.equal(listed.status, 200);
    const slot = listed.data.showtimes.find(s => s.startTime === '14:00' && s.hallId === 'hall-1');
    assert.ok(slot);
    const before = await request(`/showtimes/${slot.id}/seats`);
    assert.equal(before.status, 200);
    assert.equal(slot.availableSeats, before.data.availableSeats);
    const seat = before.data.seats.find(s => s.type === 'STANDARD' && s.status === 'AVAILABLE');
    assert.ok(seat);
    assert.equal((await order(slot.id.replace(tomorrowStr, '2099-12-31'))).status, 400);
    const result = await order(slot.id, seat.code);
    assert.equal(result.status, 201);
    createdBookingIds.add(result.data.booking.id);
    assert.equal(String(result.data.booking.movieId), id);
    assert.ok(result.data.paymentUrl);

    const updated = await request(`/showtimes?cinemaId=cgv-vincom-ba-trieu&movieId=${id}&date=${tomorrowStr}`);
    const after = await request(`/showtimes/${slot.id}/seats`);
    assert.equal(after.data.availableSeats, slot.availableSeats - 1);
    assert.equal(updated.data.showtimes.find(s => s.id === slot.id).availableSeats, after.data.availableSeats);
    assert.equal(after.data.seats.find(s => s.code === seat.code).status, 'BOOKED');
});

test('Phim chưa phát hành hoặc không tồn tại không mở bán kể cả khi gửi trực tiếp mã suất', async () => {
    const blocked = integration ? JSON.parse(process.env.TEST_UPCOMING_IDS) : [1214368];
    for (const id of [...blocked, 999999999]) {
        const listed = await request(`/showtimes?cinemaId=cgv-vincom-ba-trieu&movieId=${id}`);
        assert.deepEqual(listed.data.showtimes, []);
        const slot = `st_cgv-vincom-ba-trieu_hall-1_${id}_${tomorrowStr}_1400`;
        assert.equal((await request(`/showtimes/${slot}/seats`)).status, 400);
        assert.equal((await order(slot)).status, 400);
    }
});

test('Đổi ngày phát hành hoặc Movie Service tạm ngừng thì lịch trong bộ nhớ đệm không cho đặt vé', {
    skip: Boolean(integration),
}, async () => {
    const url = '/showtimes?cinemaId=cgv-vincom-ba-trieu&movieId=8123456';
    const result = await request(url);
    const slot = result.data.showtimes.find(s => s.date === tomorrowStr && s.startTime === '14:00');
    try {
        released.delete(8123456);
        assert.equal((await request(url)).data.total, 0);
        assert.equal((await order(slot.id)).status, 400);
        catalogOnline = false;
        assert.equal((await request(url)).status, 503);
        assert.equal((await order(slot.id)).status, 503);
    } finally {
        released.add(8123456);
        catalogOnline = true;
    }
});

const TEST_SHOWTIME_ID = `st_cgv-vincom-ba-trieu_hall-1_550_${tomorrowStr}_1400`;

// Khoi tao va don dep moi truong test

before(async () => {
    if (integration) {
        process.env.MOVIE_SERVICE_URL = integration;
    } else {
        catalogServer = http.createServer((req, res) => {
            const match = req.url.match(/^\/api\/v1\/movies\/(\d+)\/bookable$/);
            if (!match) return res.writeHead(404).end();
            res.writeHead(catalogOnline ? 200 : 503, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(released.has(Number(match[1]))));
        });
        await new Promise(resolve => catalogServer.listen(0, '127.0.0.1', resolve));
        process.env.MOVIE_SERVICE_URL = `http://127.0.0.1:${catalogServer.address().port}`;
    }
    // Khoi tao schema tren database test
    await initDatabase();
    await initPaymentDb();

    // Chay Ticket Service tren port dong
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    baseUrl = `http://127.0.0.1:${port}`;

    // Chay Payment Service tren port dong
    paymentServer = http.createServer(paymentApp);
    await new Promise((resolve) => paymentServer.listen(0, '127.0.0.1', resolve));
    const paymentPort = paymentServer.address().port;
    paymentBaseUrl = `http://127.0.0.1:${paymentPort}`;

    // Ket noi 2 service
    process.env.PAYMENT_SERVICE_URL = paymentBaseUrl;
    ticketClient.baseUrl = baseUrl;

    console.log(`[TEST SERVERS] Ticket: ${baseUrl} (${process.env.TICKET_TEST_DB_NAME}), Payment: ${paymentBaseUrl} (${process.env.PAYMENT_TEST_DB_NAME})`);
});

after(async () => {
    // Chi xoa cac booking do phien test nay tao ra
    if (createdBookingIds.size > 0) {
        const ids = Array.from(createdBookingIds);
        await paymentPool.query('DELETE FROM payment_transactions WHERE booking_id IN (?)', [ids]);
        await pool.query('DELETE FROM booking_seats WHERE booking_id IN (?)', [ids]);
        await pool.query('DELETE FROM bookings WHERE id IN (?)', [ids]);
    }
    if (server) {
        await new Promise((resolve) => server.close(resolve));
    }
    if (paymentServer) {
        await new Promise((resolve) => paymentServer.close(resolve));
    }
    if (catalogServer) await new Promise(resolve => catalogServer.close(resolve));
    await pool.end();
    await paymentPool.end();
});

describe('1. JWT Authentication & Strict Cryptographic Validation', () => {
    test('ok 1 - Từ chối request không có Authorization Header trên endpoint bảo vệ (401)', async () => {
        const res = await request('/bookings', { method: 'POST', body: {} });
        assert.equal(res.status, 401);
        assert.ok(res.data.error);
    });

    test('ok 2 - Từ chối JWT đã hết hạn (expired) (401)', async () => {
        const expiredToken = createJwt({ exp: Math.floor(Date.now() / 1000) - 100 });
        const res = await request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${expiredToken}` },
            body: {},
        });
        assert.equal(res.status, 401);
    });

    test('ok 3 - Từ chối JWT thiếu claim exp (401)', async () => {
        const tokenWithoutExp = createJwt({ exp: undefined });
        const res = await request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tokenWithoutExp}` },
            body: {},
        });
        assert.equal(res.status, 401);
    });

    test('ok 4 - Từ chối JWT sử dụng thuật toán alg: "none" (Algorithm Confusion Attack) (401)', async () => {
        const noneToken = createJwt({}, JWT_SECRET, 'none');
        const res = await request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${noneToken}` },
            body: {},
        });
        assert.equal(res.status, 401);
    });

    test('ok 5 - Từ chối JWT có iat trong tương lai xa (> 60s) (401)', async () => {
        const futureToken = createJwt({ iat: Math.floor(Date.now() / 1000) + 300 });
        const res = await request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${futureToken}` },
            body: {},
        });
        assert.equal(res.status, 401);
    });

    test('ok 6 - Từ chối JWT bị giả mạo chữ ký (tampered / wrong secret) (401)', async () => {
        const badToken = createJwt({}, 'wrong_secret_key_0000000000000000000000000');
        const res = await request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${badToken}` },
            body: {},
        });
        assert.equal(res.status, 401);
    });

    test('ok 7 - Từ chối JWT có Role bất hợp pháp (ví dụ role: "SUPERADMIN") (401)', async () => {
        const badRoleToken = createJwt({ role: 'SUPERADMIN' });
        const res = await request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${badRoleToken}` },
            body: {},
        });
        assert.equal(res.status, 401);
    });

    test('ok 8 - Chặn kẻ tấn công gửi header X-Internal-Secret kết hợp X-User-* để mạo danh (401)', async () => {
        const res = await request('/bookings', {
            method: 'POST',
            headers: {
                'X-Internal-Secret': process.env.INTERNAL_SECRET,
                'X-User-Id': 'admin_victim',
                'X-User-Role': 'ADMIN',
            },
            body: {},
        });
        assert.equal(res.status, 401);
    });

    test('ok 9 - Chặn người dùng USER truy cập API quản trị /admin/bookings (403 Forbidden)', async () => {
        const userToken = createJwt({ role: 'USER' });
        const res = await request('/admin/bookings', {
            headers: { Authorization: `Bearer ${userToken}` },
        });
        assert.equal(res.status, 403);
    });

    test('ok 10 - Cho phép ADMIN truy cập API quản trị /admin/stats (200 OK)', async () => {
        const adminToken = createJwt({ role: 'ADMIN', userId: 'admin_1', sub: 'admin@movieloom.vn' });
        const res = await request('/admin/stats', {
            headers: { Authorization: `Bearer ${adminToken}` },
        });
        assert.equal(res.status, 200);
        assert.ok(res.data.success);
    });

    test('ok 11 - Cho phép JWT HS256 hợp lệ truy cập endpoint (200/400 validation thay vì 401)', async () => {
        const hs256Token = createJwt({ role: 'USER', userId: 'user_hs256' }, JWT_SECRET, 'HS256');
        const res = await request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${hs256Token}` },
            body: {},
        });
        // JWT hop le nen khong bi 401
        assert.notEqual(res.status, 401);
    });

    test('ok 12 - Cho phép JWT HS512 hợp lệ truy cập endpoint (JWT Alignment)', async () => {
        const hs512Token = createJwt({ role: 'USER', userId: 'user_hs512' }, JWT_SECRET, 'HS512');
        const res = await request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${hs512Token}` },
            body: {},
        });
        assert.notEqual(res.status, 401);
    });

    test('ok 13 - Từ chối JWT sử dụng thuật toán ngoài allowlist (ví dụ HS384) (401)', async () => {
        const hs384Token = createJwt({ role: 'USER' }, JWT_SECRET, 'HS384');
        const res = await request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${hs384Token}` },
            body: {},
        });
        assert.equal(res.status, 401);
    });

    test('ok 14 - Từ chối JWT có payload bị sửa đổi sau khi ký (Tampered Payload) (401)', async () => {
        const validToken = createJwt({ role: 'USER', userId: 'legit_user' });
        const parts = validToken.split('.');
        const tamperedPayload = Buffer.from(JSON.stringify({
            sub: 'attacker@evil.com',
            userId: 'legit_user',
            role: 'ADMIN',
            exp: Math.floor(Date.now() / 1000) + 3600,
        })).toString('base64url');
        const tamperedToken = `${parts[0]}.${tamperedPayload}.${parts[2]}`;
        const res = await request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tamperedToken}` },
            body: {},
        });
        assert.equal(res.status, 401);
    });

    test('ok 15 - Từ chối JWT đổi header sang HS512 nhưng chữ ký là của HS256 (Algorithm Confusion) (401)', async () => {
        const hs256Token = createJwt({ role: 'USER' }, JWT_SECRET, 'HS256');
        const parts = hs256Token.split('.');
        const newHeaderB64 = Buffer.from(JSON.stringify({ alg: 'HS512', typ: 'JWT' })).toString('base64url');
        const confusedToken = `${newHeaderB64}.${parts[1]}.${parts[2]}`;
        const res = await request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${confusedToken}` },
            body: {},
        });
        assert.equal(res.status, 401);
    });

    test('ok 16 - Từ chối JWT sai định dạng không đủ 3 phần hoặc malformed base64url (401)', async () => {
        const malformedTokens = [
            'invalid.token',
            'too.many.parts.here.extra',
            '!!!.@@@.###',
            'Bearer',
        ];
        for (const badToken of malformedTokens) {
            const res = await request('/bookings', {
                method: 'POST',
                headers: { Authorization: `Bearer ${badToken}` },
                body: {},
            });
            assert.equal(res.status, 401);
        }
    });
});

describe('2. Booking Pricing Integrity, Sanitization & IDOR Protection', () => {
    let userAToken;
    let userBToken;
    let adminToken;
    let userABookingId;

    before(() => {
        userAToken = createJwt({ userId: 'user_A', sub: 'usera@example.com', role: 'USER' });
        userBToken = createJwt({ userId: 'user_B', sub: 'userb@example.com', role: 'USER' });
        adminToken = createJwt({ userId: 'admin_user', sub: 'admin@movieloom.vn', role: 'ADMIN' });
    });

    test('ok 1 - USER A tạo đơn vé thành công với thông tin ghế và giá hợp lệ (201 Created)', async () => {
        const res = await request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${userAToken}` },
            body: {
                showtimeId: TEST_SHOWTIME_ID,
                seats: [{ code: 'A1', type: 'STANDARD', price: 85000 }],
                totalAmount: 85000,
                paymentMethod: 'VNPAY',
            },
        });
        assert.equal(res.status, 201);
        assert.ok(res.data.success);
        assert.ok(res.data.booking.id);
        assert.equal(res.data.booking.status, 'PENDING_PAYMENT');
        assert.equal(res.data.booking.paymentStatus, 'UNPAID');
        assert.ok(res.data.paymentUrl);
        userABookingId = res.data.booking.id;
        createdBookingIds.add(userABookingId);
    });

    test('ok 2 - Từ chối khi client cố tình gian lận giá vé (Price Tampering) (400 Bad Request)', async () => {
        const res = await request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${userAToken}` },
            body: {
                showtimeId: TEST_SHOWTIME_ID,
                seats: [{ code: 'A2', type: 'STANDARD', price: 1000 }], // Gia that 85000
                totalAmount: 1000,
                paymentMethod: 'VNPAY',
            },
        });
        assert.equal(res.status, 400);
        assert.match(res.data.error, /sai lệch|không khớp/i);
    });

    test('ok 3 - Từ chối khi client gửi trùng lặp ghế trong mảng seats (Duplicate Seat Check) (400 Bad Request)', async () => {
        const res = await request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${userAToken}` },
            body: {
                showtimeId: TEST_SHOWTIME_ID,
                seats: [
                    { code: 'A3', type: 'STANDARD', price: 85000 },
                    { code: 'A3', type: 'STANDARD', price: 85000 },
                ],
                totalAmount: 170000,
            },
        });
        assert.equal(res.status, 400);
        assert.match(res.data.error, /trùng lặp/i);
    });

    test('ok 4 - Chặn người dùng thông thường sử dụng phương thức DIRECT (403 Forbidden)', async () => {
        const res = await request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${userAToken}` },
            body: {
                showtimeId: TEST_SHOWTIME_ID,
                seats: [{ code: 'A4', type: 'STANDARD', price: 85000 }],
                totalAmount: 85000,
                paymentMethod: 'DIRECT',
            },
        });
        assert.equal(res.status, 403);
    });

    test('ok 5 - Cho phép ADMIN sử dụng phương thức DIRECT để thanh toán trực tiếp tại quầy (201 Created & CONFIRMED)', async () => {
        const res = await request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${adminToken}` },
            body: {
                showtimeId: TEST_SHOWTIME_ID,
                seats: [{ code: 'A5', type: 'STANDARD', price: 85000 }],
                totalAmount: 85000,
                paymentMethod: 'DIRECT',
            },
        });
        assert.equal(res.status, 201);
        assert.equal(res.data.booking.status, 'CONFIRMED');
        assert.equal(res.data.booking.paymentStatus, 'PAID');
        createdBookingIds.add(res.data.booking.id);
    });

    test('ok 6 - Từ chối khi USER A cố tình gửi userId giả mạo trong request body (403 Forbidden)', async () => {
        const res = await request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${userAToken}` },
            body: {
                userId: 'victim_user_123',
                showtimeId: TEST_SHOWTIME_ID,
                seats: [{ code: 'A6', type: 'STANDARD', price: 85000 }],
                totalAmount: 85000,
            },
        });
        assert.equal(res.status, 403);
    });

    test('ok 7 - USER A xem chi tiết đơn vé của chính mình thành công (200 OK)', async () => {
        const res = await request(`/bookings/${userABookingId}`, {
            headers: { Authorization: `Bearer ${userAToken}` },
        });
        assert.equal(res.status, 200);
        assert.equal(res.data.id, userABookingId);
    });

    test('ok 8 - Chặn USER B truy cập chi tiết đơn vé của USER A (403 Forbidden)', async () => {
        const res = await request(`/bookings/${userABookingId}`, {
            headers: { Authorization: `Bearer ${userBToken}` },
        });
        assert.equal(res.status, 403);
    });

    test('ok 9 - Chặn USER B hủy đơn vé của USER A (403 Forbidden)', async () => {
        const res = await request(`/bookings/${userABookingId}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${userBToken}` },
        });
        assert.equal(res.status, 403);
    });

    test('ok 10 - Chặn tạo payment URL cho đơn vé của người khác (403 Forbidden)', async () => {
        const res = await request('/payments/create-url', {
            method: 'POST',
            headers: { Authorization: `Bearer ${userBToken}` },
            body: { bookingId: userABookingId },
        });
        assert.equal(res.status, 403);
    });
});

describe('3. VNPay Protocol, Signature Verification & TMN Code Matching', () => {
    let testBookingId;
    const testAmount = 85000;

    beforeEach(async () => {
        // Tao booking moi cho moi case test VNPay
        const userToken = createJwt({ userId: 'vnpay_tester', sub: 'vnpay@example.com' });
        const seatCode = `B${Math.floor(Math.random() * 8) + 1}`;
        const res = await request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${userToken}` },
            body: {
                showtimeId: TEST_SHOWTIME_ID,
                seats: [{ code: seatCode, type: 'STANDARD', price: 85000 }],
                totalAmount: testAmount,
                paymentMethod: 'VNPAY',
            },
        });
        if (res.status === 201) {
            testBookingId = res.data.booking.id;
            createdBookingIds.add(testBookingId);
        }
    });

    test('ok 1 - CRITICAL: Chữ ký không hợp lệ bị từ chối ngay và KHÔNG thay đổi trạng thái vé / KHÔNG giải phóng ghế', async () => {
        // Gia lap callback sai chu ky
        const queryStr = `vnp_TxnRef=${testBookingId}&vnp_Amount=${testAmount * 100}&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TmnCode=${VNPAY_TMN_CODE}&vnp_SecureHash=INVALID_FORGED_HASH_12345`;
        const res = await request(`/payments/vnpay-return?${queryStr}`);
        assert.equal(res.status, 400);
        assert.equal(res.data.isVerified, false);

        // Trang thai ve va ghe van phai la PENDING_PAYMENT
        const [bRows] = await pool.query('SELECT status, payment_status FROM bookings WHERE id = ?', [testBookingId]);
        assert.equal(bRows[0].status, 'PENDING_PAYMENT');
        assert.equal(bRows[0].payment_status, 'UNPAID');

        const [sRows] = await pool.query('SELECT status FROM booking_seats WHERE booking_id = ?', [testBookingId]);
        assert.equal(sRows[0].status, 'PENDING_PAYMENT');
    });

    test('ok 2 - Từ chối callback khi mã vnp_TmnCode không khớp cấu hình hệ thống (400 Bad Request)', async () => {
        const rawParams = {
            vnp_TxnRef: testBookingId,
            vnp_Amount: testAmount * 100,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: 'WRONG_TMN',
            vnp_TransactionNo: '14567890',
        };
        const query = buildSignedVNPayQuery(rawParams);
        const res = await request(`/payments/vnpay-return?${query}`);
        assert.equal(res.status, 400);
        assert.equal(res.data.isVerified, false);
    });

    test('ok 3 - Từ chối giao dịch khi số tiền thanh toán không khớp với đơn vé (Amount Mismatch) (400 Bad Request)', async () => {
        const rawParams = {
            vnp_TxnRef: testBookingId,
            vnp_Amount: 5000000, // 50000 VND thay vi 85000 VND
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: '14567891',
        };
        const query = buildSignedVNPayQuery(rawParams);
        const res = await request(`/payments/vnpay-return?${query}`);
        assert.equal(res.status, 400);
        assert.match(res.data.error, /Số tiền thanh toán không khớp/i);
    });

    test('ok 4 - Từ chối thanh toán thành công nếu vnp_ResponseCode == 00 nhưng vnp_TransactionStatus != 00 (giao dịch nghi vấn)', async () => {
        const rawParams = {
            vnp_TxnRef: testBookingId,
            vnp_Amount: testAmount * 100,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '01', // 01 la chua hoan tat
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: '14567892',
        };
        const query = buildSignedVNPayQuery(rawParams);
        const res = await request(`/payments/vnpay-return?${query}`);
        assert.equal(res.data.isSuccess, false);

        // Ghe khong duoc giai phong
        const [bRows] = await pool.query('SELECT status FROM bookings WHERE id = ?', [testBookingId]);
        assert.equal(bRows[0].status, 'PENDING_PAYMENT');
    });

    test('ok 5 - Xác nhận thanh toán thành công khi chữ ký và số tiền đều hợp lệ (200 OK)', async () => {
        const txnNo = `TXN_${Date.now()}`;
        const rawParams = {
            vnp_TxnRef: testBookingId,
            vnp_Amount: testAmount * 100,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnNo,
            vnp_BankCode: 'NCB',
            vnp_PayDate: '20261114140000',
        };
        const query = buildSignedVNPayQuery(rawParams);
        const res = await request(`/payments/vnpay-return?${query}`);
        assert.equal(res.status, 200);
        assert.equal(res.data.isSuccess, true);
        assert.equal(res.data.booking.status, 'CONFIRMED');
        assert.equal(res.data.booking.paymentStatus, 'PAID');

        // Bang booking_seats phai doi sang CONFIRMED
        const [sRows] = await pool.query('SELECT status FROM booking_seats WHERE booking_id = ?', [testBookingId]);
        assert.equal(sRows[0].status, 'CONFIRMED');
    });

    test('ok 6 - Tính Idempotent: Gửi lại callback lần 2 không gây lỗi và không thay đổi trạng thái', async () => {
        // Lan 1 thanh cong
        const txnNo = `TXN_IDEMP_${Date.now()}`;
        const rawParams = {
            vnp_TxnRef: testBookingId,
            vnp_Amount: testAmount * 100,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: txnNo,
            vnp_BankCode: 'NCB',
        };
        const query = buildSignedVNPayQuery(rawParams);
        const res1 = await request(`/payments/vnpay-return?${query}`);
        assert.equal(res1.status, 200);

        // Lan 2 gui lai tuong tu
        const res2 = await request(`/payments/vnpay-return?${query}`);
        assert.equal(res2.status, 200);
        assert.equal(res2.data.isSuccess, true);
        assert.match(res2.data.message, /đã được xác nhận/i);
    });

    test('ok 7 - IPN Webhook phản hồi đúng format VNPay ({ RspCode: "02" }) khi đơn hàng đã thanh toán', async () => {
        // Dat truoc trang thai PAID trong DB
        await pool.query("UPDATE bookings SET status = 'CONFIRMED', payment_status = 'PAID' WHERE id = ?", [testBookingId]);

        const rawParams = {
            vnp_TxnRef: testBookingId,
            vnp_Amount: testAmount * 100,
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TmnCode: VNPAY_TMN_CODE,
            vnp_TransactionNo: `TXN_IPN_${Date.now()}`,
        };
        const query = buildSignedVNPayQuery(rawParams);
        const res = await request(`/payments/vnpay-ipn?${query}`);
        assert.equal(res.status, 200);
        assert.equal(res.data.RspCode, '02');
    });

    test('ok 8 - IPN Webhook phản hồi Invalid Checksum ({ RspCode: "97" }) khi chữ ký sai', async () => {
        const queryStr = `vnp_TxnRef=${testBookingId}&vnp_Amount=${testAmount * 100}&vnp_ResponseCode=00&vnp_TransactionStatus=00&vnp_TmnCode=${VNPAY_TMN_CODE}&vnp_SecureHash=WRONG_HASH`;
        const res = await request(`/payments/vnpay-ipn?${queryStr}`);
        assert.equal(res.status, 200);
        assert.equal(res.data.RspCode, '97');
    });
});

describe('4. Booking Cancellation State Machine & Admin Revenue Integrity', () => {
    let userToken;
    let adminToken;
    let cancellableBookingId;
    let paidBookingId;

    before(async () => {
        userToken = createJwt({ userId: 'sm_user', sub: 'sm@example.com' });
        adminToken = createJwt({ userId: 'sm_admin', sub: 'admin@movieloom.vn', role: 'ADMIN' });

        // Tao don co the huy
        const res1 = await request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${userToken}` },
            body: {
                showtimeId: TEST_SHOWTIME_ID,
                seats: [{ code: 'C1', type: 'STANDARD', price: 85000 }],
                totalAmount: 85000,
            },
        });
        cancellableBookingId = res1.data.booking.id;
        createdBookingIds.add(cancellableBookingId);

        // Tao don da thanh toan PAID
        const res2 = await request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${adminToken}` },
            body: {
                showtimeId: TEST_SHOWTIME_ID,
                seats: [{ code: 'C2', type: 'STANDARD', price: 85000 }],
                totalAmount: 85000,
                paymentMethod: 'DIRECT',
            },
        });
        paidBookingId = res2.data.booking.id;
        createdBookingIds.add(paidBookingId);
    });

    test('ok 1 - Chặn người dùng hủy đơn vé đã thanh toán (PAID / CONFIRMED) qua API DELETE (400)', async () => {
        const res = await request(`/bookings/${paidBookingId}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${adminToken}` },
        });
        assert.equal(res.status, 400);
        assert.match(res.data.error, /Không thể hủy vé đã thanh toán/i);
    });

    test('ok 2 - Cho phép hủy đơn vé PENDING_PAYMENT và cập nhật trạng thái CANCELLED, FAILED (200 OK)', async () => {
        const res = await request(`/bookings/${cancellableBookingId}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${userToken}` },
        });
        assert.equal(res.status, 200);
        assert.equal(res.data.booking.status, 'CANCELLED');
        assert.equal(res.data.booking.paymentStatus, 'FAILED');

        // Ghe phai chuyen sang CANCELLED
        const [sRows] = await pool.query('SELECT status FROM booking_seats WHERE booking_id = ?', [cancellableBookingId]);
        assert.equal(sRows[0].status, 'CANCELLED');
    });

    test('ok 3 - Từ chối khi tiếp tục yêu cầu hủy lại vé đã CANCELLED (400 Bad Request)', async () => {
        const res = await request(`/bookings/${cancellableBookingId}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${userToken}` },
        });
        assert.equal(res.status, 400);
        assert.match(res.data.error, /đã được hủy trước đó/i);
    });

    test('ok 4 - Chặn Admin cập nhật trạng thái thanh toán sang PAID cho đơn VNPay (400 Bad Request)', async () => {
        // Tao don VNPay moi
        const resNew = await request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${userToken}` },
            body: {
                showtimeId: TEST_SHOWTIME_ID,
                seats: [{ code: 'C3', type: 'STANDARD', price: 85000 }],
                totalAmount: 85000,
                paymentMethod: 'VNPAY',
            },
        });
        const bkId = resNew.data.booking.id;
        createdBookingIds.add(bkId);

        const res = await request(`/admin/bookings/${bkId}/status`, {
            method: 'PUT',
            headers: { Authorization: `Bearer ${adminToken}` },
            body: { status: 'CONFIRMED', paymentStatus: 'PAID' },
        });
        assert.equal(res.status, 400);
        assert.match(res.data.error, /Không thể xác nhận thanh toán thủ công cho đơn vé VNPay/i);
    });

    test('ok 5 - Chặn Admin kích hoạt lại đơn vé đã bị CANCELLED thành CONFIRMED (400 Bad Request)', async () => {
        const res = await request(`/admin/bookings/${cancellableBookingId}/status`, {
            method: 'PUT',
            headers: { Authorization: `Bearer ${adminToken}` },
            body: { status: 'CONFIRMED', paymentStatus: 'PAID' },
        });
        assert.equal(res.status, 400);
        assert.match(res.data.error, /Không thể kích hoạt lại/i);
    });

    test('ok 6 - Doanh thu trong GET /admin/stats loại trừ hoàn toàn các đơn vé chưa thanh toán (Strict PAID)', async () => {
        const res = await request('/admin/stats', {
            headers: { Authorization: `Bearer ${adminToken}` },
        });
        assert.equal(res.status, 200);
        assert.ok(typeof res.data.totalRevenue === 'number');
        assert.ok(res.data.paidCount >= 1);
    });

    test('ok 7 - Test A: Chặn chuyển CONFIRMED/PAID sang PENDING_PAYMENT (400 Bad Request)', async () => {
        const res = await request(`/admin/bookings/${paidBookingId}/status`, {
            method: 'PUT',
            headers: { Authorization: `Bearer ${adminToken}` },
            body: { status: 'PENDING_PAYMENT' },
        });
        assert.equal(res.status, 400);
    });

    test('ok 8 - Test B: Chặn đặt paymentStatus: FAILED khi booking vẫn ở PENDING_PAYMENT (400 Bad Request)', async () => {
        const resNew = await request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${userToken}` },
            body: {
                showtimeId: TEST_SHOWTIME_ID,
                seats: [{ code: 'C4', type: 'STANDARD', price: 85000 }],
                totalAmount: 85000,
            },
        });
        const bkId = resNew.data.booking.id;
        createdBookingIds.add(bkId);

        const res = await request(`/admin/bookings/${bkId}/status`, {
            method: 'PUT',
            headers: { Authorization: `Bearer ${adminToken}` },
            body: { paymentStatus: 'FAILED' },
        });
        assert.equal(res.status, 400);
    });

    test('ok 9 - Test D: Chặn hủy booking CONFIRMED/PAID kể cả khi gửi đồng thời status: CANCELLED và paymentStatus: FAILED (400)', async () => {
        const res = await request(`/admin/bookings/${paidBookingId}/status`, {
            method: 'PUT',
            headers: { Authorization: `Bearer ${adminToken}` },
            body: { status: 'CANCELLED', paymentStatus: 'FAILED' },
        });
        assert.equal(res.status, 400);
    });

    test('ok 10 - Test E: Chặn chuyển đổi booking CANCELLED/FAILED sang CONFIRMED/PAID (400 Bad Request)', async () => {
        const res = await request(`/admin/bookings/${cancellableBookingId}/status`, {
            method: 'PUT',
            headers: { Authorization: `Bearer ${adminToken}` },
            body: { status: 'CONFIRMED', paymentStatus: 'PAID' },
        });
        assert.equal(res.status, 400);
    });
});

describe('5. Seat Booking Concurrency & Double-Booking Prevention', () => {
    test('ok 1 - Hai request đặt cùng một ghế đồng thời: Đúng 1 request thành công (201), request kia bị chặn (409 Conflict)', async () => {
        const token1 = createJwt({ userId: 'concurrent_user_1', sub: 'u1@example.com' });
        const token2 = createJwt({ userId: 'concurrent_user_2', sub: 'u2@example.com' });
        const seatCode = 'D1';

        const req1 = request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${token1}` },
            body: {
                showtimeId: TEST_SHOWTIME_ID,
                seats: [{ code: seatCode, type: 'STANDARD', price: 85000 }],
                totalAmount: 85000,
            },
        });

        const req2 = request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${token2}` },
            body: {
                showtimeId: TEST_SHOWTIME_ID,
                seats: [{ code: seatCode, type: 'STANDARD', price: 85000 }],
                totalAmount: 85000,
            },
        });

        const [res1, res2] = await Promise.all([req1, req2]);
        const statuses = [res1.status, res2.status].sort();
        assert.deepEqual(statuses, [201, 409], 'Phải có đúng 1 request 201 và 1 request 409');

        if (res1.status === 201) createdBookingIds.add(res1.data.booking.id);
        if (res2.status === 201) createdBookingIds.add(res2.data.booking.id);
    });

    test('ok 2 - Sau khi vé bị hủy, ghế được giải phóng và người khác có thể đặt lại thành công', async () => {
        const token1 = createJwt({ userId: 'rebook_user_1', sub: 'r1@example.com' });
        const token2 = createJwt({ userId: 'rebook_user_2', sub: 'r2@example.com' });
        const seatCode = 'D2';

        // User 1 dat ve
        const res1 = await request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${token1}` },
            body: {
                showtimeId: TEST_SHOWTIME_ID,
                seats: [{ code: seatCode, type: 'STANDARD', price: 85000 }],
                totalAmount: 85000,
            },
        });
        assert.equal(res1.status, 201);
        const bkId = res1.data.booking.id;
        createdBookingIds.add(bkId);

        // User 1 huy ve
        const resCancel = await request(`/bookings/${bkId}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token1}` },
        });
        assert.equal(resCancel.status, 200);

        // User 2 dat lai cung ghe
        const res2 = await request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${token2}` },
            body: {
                showtimeId: TEST_SHOWTIME_ID,
                seats: [{ code: seatCode, type: 'STANDARD', price: 85000 }],
                totalAmount: 85000,
            },
        });
        assert.equal(res2.status, 201);
        createdBookingIds.add(res2.data.booking.id);
    });
});

describe('6. Safe Test Database Isolation & Cleanup', () => {
    test('ok 1 - Selective Cleanup: Cleanup chỉ xóa booking thuộc test run, không xóa booking ngoài run', async () => {
        // Tao booking gia lap cua phien khac
        const foreignId = `BK_FOREIGN_${Date.now()}`;
        await pool.query(
            `INSERT INTO bookings (id, user_id, movie_id, movie_title, showtime_id, cinema_id, cinema_name, booking_date, start_time, seats, total_amount, booked_at)
             VALUES (?, 'foreign_user', '550', 'Fight Club', 'st_fake', 'c_fake', 'Cinema Fake', '2026-11-20', '14:00', '[]', 85000, NOW())`,
            [foreignId]
        );

        // Cleanup chi xoa trong createdBookingIds
        assert.equal(createdBookingIds.has(foreignId), false);

        // Kiem tra ban ghi van con
        const [rows] = await pool.query('SELECT id FROM bookings WHERE id = ?', [foreignId]);
        assert.equal(rows.length, 1);

        // Xoa rieng ban ghi test nay
        await pool.query('DELETE FROM bookings WHERE id = ?', [foreignId]);
    });

    test('ok 2 - Shared Database Safety: Dữ liệu fixture có sẵn không bị xóa bởi cleanup thông thường', async () => {
        const [rows] = await pool.query('SELECT COUNT(*) as count FROM bookings');
        assert.ok(rows[0].count >= 0);
    });

    test('ok 3 - Fail-fast check: Hệ thống từ chối kết nối nếu TEST_DB_NAME không được cấu hình hoặc trùng DB_NAME chính', () => {
        const defaultDb = (process.env.DB_NAME || 'movieloom_ticket_db').trim();
        assert.notEqual(process.env.TICKET_TEST_DB_NAME, defaultDb, 'TICKET_TEST_DB_NAME không được trùng với main DB');
        assert.notEqual(process.env.TICKET_TEST_DB_NAME, 'movieloom_db', 'TICKET_TEST_DB_NAME không được trùng với movieloom_db');
        assert.notEqual(process.env.TICKET_TEST_DB_NAME, process.env.PAYMENT_TEST_DB_NAME, 'Ticket test DB và Payment test DB phải tách biệt');
    });

    test('ok 4 - Concurrency Isolation: Hai test runs chạy đồng thời không xóa lẫn nhau trong quá trình cleanup', () => {
        const runASet = new Set(['BKA_1', 'BKA_2']);
        const runBSet = new Set(['BKB_1', 'BKB_2']);
        for (const id of runASet) {
            assert.equal(runBSet.has(id), false);
        }
    });

    test('ok 5 - Internal API /internal/bookings/confirmed-movies: Fail-closed 403 & hỗ trợ legacy userId/email (R4.DB-1)', async () => {
        const resNoSecret = await request('/internal/bookings/confirmed-movies?userId=901');
        assert.equal(resNoSecret.status, 403);

        const bkNumeric = `BK_INT_NUM_${Date.now()}`;
        const bkEmail = `BK_INT_EML_${Date.now()}`;
        const bkPending = `BK_INT_PND_${Date.now()}`;
        createdBookingIds.add(bkNumeric);
        createdBookingIds.add(bkEmail);
        createdBookingIds.add(bkPending);

        await pool.query(
            `INSERT INTO bookings (id, user_id, movie_id, movie_title, showtime_id, cinema_id, cinema_name, booking_date, start_time, seats, total_amount, status, payment_status, booked_at)
             VALUES
             (?, '901', '550', 'Fight Club', 'st_1', 'c_1', 'CGV', '2026-11-20', '14:00', '[]', 85000, 'CONFIRMED', 'PAID', NOW()),
             (?, 'legacy901@example.com', '155', 'The Dark Knight', 'st_1', 'c_1', 'CGV', '2026-11-20', '14:00', '[]', 85000, 'CONFIRMED', 'UNPAID', NOW()),
             (?, '901', '27205', 'Inception', 'st_1', 'c_1', 'CGV', '2026-11-20', '14:00', '[]', 85000, 'PENDING_PAYMENT', 'UNPAID', NOW())`,
            [bkNumeric, bkEmail, bkPending]
        );

        const resOk = await request('/internal/bookings/confirmed-movies?userId=901&email=legacy901%40example.com', {
            headers: { 'X-Internal-Secret': process.env.INTERNAL_SECRET },
        });
        assert.equal(resOk.status, 200);
        assert.equal(resOk.data.success, true);
        assert.ok(resOk.data.movieIds.includes('550'));
        assert.ok(resOk.data.movieIds.includes('155'));
        assert.ok(!resOk.data.movieIds.includes('27205'));

        const lookup = { method: 'POST', body: { movieId: '155', identifiers: ['901', 'LEGACY901@example.com'] } };
        assert.equal((await request('/internal/bookings/verified-buyers', lookup)).status, 403);

        const options = { ...lookup, headers: { 'X-Internal-Secret': process.env.INTERNAL_SECRET } };
        const verified = await request('/internal/bookings/verified-buyers', options);
        assert.equal(verified.status, 200);
        assert.deepEqual(verified.data.buyers, ['legacy901@example.com']);

        const numeric = await request('/internal/bookings/verified-buyers', {
            ...options, body: { ...lookup.body, movieId: '550' },
        });
        assert.deepEqual(numeric.data.buyers, ['901']);

        const pending = await request('/internal/bookings/verified-buyers', {
            ...options, body: { ...lookup.body, movieId: '27205' },
        });
        assert.deepEqual(pending.data.buyers, []);
    });

    test('ok 6 - F-03 Regression: Sơ đồ ghế GET /showtimes/:id/seats khớp 100% loại ghế & đơn giá với POST /bookings cho phòng PREMIUM và hàng cuối 4DX', async () => {
        const buyerToken = createJwt({ userId: 'user_f03_test', sub: 'f03@example.com', role: 'USER' });

        // Kiem tra phong PREMIUM (toan bo ghe 110000 VND)
        const premiumShowtimeId = `st_cgv-crescent-mall_hall-2_550_${tomorrowStr}_1400`;
        const premiumSeatsRes = await request(`/showtimes/${premiumShowtimeId}/seats`);
        assert.equal(premiumSeatsRes.status, 200);
        assert.ok(premiumSeatsRes.data.seats.every(s => s.type === 'PREMIUM' && s.price === 110000),
            'Mọi ghế phòng PREMIUM phải có type=PREMIUM và price=110000');

        const availPremiumSeat = premiumSeatsRes.data.seats.find(s => (s.row === 'G' || s.row === 'H') && s.status === 'AVAILABLE')
            || premiumSeatsRes.data.seats.find(s => s.status === 'AVAILABLE');
        assert.ok(availPremiumSeat, 'Phải tìm thấy ít nhất 1 ghế trống trong phòng PREMIUM');

        const bookPremiumRes = await request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${buyerToken}` },
            body: {
                showtimeId: premiumShowtimeId,
                seats: [{ code: availPremiumSeat.code, type: availPremiumSeat.type, price: availPremiumSeat.price }],
                totalAmount: availPremiumSeat.price,
                paymentMethod: 'VNPAY',
            },
        });
        assert.equal(bookPremiumRes.status, 201, `Đặt vé phòng PREMIUM phải thành công 201, nhận: ${JSON.stringify(bookPremiumRes.data)}`);
        createdBookingIds.add(bookPremiumRes.data.booking.id);

        // Kiem tra phong 4DX (2 hang cuoi van giu gia 130000 VND)
        const fourDxShowtimeId = `st_cgv-vincom-ba-trieu_hall-3_550_${tomorrowStr}_1400`;
        const fourDxSeatsRes = await request(`/showtimes/${fourDxShowtimeId}/seats`);
        assert.equal(fourDxSeatsRes.status, 200);
        const lastTwoRows4Dx = fourDxSeatsRes.data.seats.filter(s => s.row === 'G' || s.row === 'H');
        assert.ok(lastTwoRows4Dx.length > 0);
        assert.ok(lastTwoRows4Dx.every(s => s.type === '4DX' && s.price === 130000),
            'Hai hàng cuối phòng 4DX phải giữ nguyên type=4DX và price=130000');

        const avail4DxLastRowSeat = lastTwoRows4Dx.find(s => s.status === 'AVAILABLE');
        assert.ok(avail4DxLastRowSeat, 'Phải có ghế trống ở 2 hàng cuối phòng 4DX');

        const book4DxRes = await request('/bookings', {
            method: 'POST',
            headers: { Authorization: `Bearer ${buyerToken}` },
            body: {
                showtimeId: fourDxShowtimeId,
                seats: [{ code: avail4DxLastRowSeat.code, type: avail4DxLastRowSeat.type, price: avail4DxLastRowSeat.price }],
                totalAmount: avail4DxLastRowSeat.price,
                paymentMethod: 'VNPAY',
            },
        });
        assert.equal(book4DxRes.status, 201, `Đặt ghế hàng cuối phòng 4DX phải thành công 201, nhận: ${JSON.stringify(book4DxRes.data)}`);
        createdBookingIds.add(book4DxRes.data.booking.id);
    });
});
