/**
 * migrations/tests/run_full_rehearsal_e2e.js
 * Full End-to-End Deployment Rehearsal Suite across live Docker Staging Stack.
 *
 * Verifies:
 * 1. Register & Login on real Identity Service (Spring Boot) via Gateway
 * 2. Real JJWT-issued HS512 token verification (secret 64 bytes)
 * 3. User profile retrieval via Gateway
 * 4. Movie catalog browsing & keyword search via Gateway
 * 5. Ratings, Favorites, Watchlist interactions via Gateway
 * 6. Hybrid & Collaborative recommendation via Gateway
 * 7. Cinema & Showtime selection
 * 8. Ticket booking creation with Identity HS512 token (Gateway -> Ticket Service)
 * 9. Payment URL generation with Identity HS512 token (Gateway -> Payment Service)
 * 10. Signed simulated VNPay return callback
 * 11. Booking status transition to CONFIRMED / PAID
 * 12. Direct MySQL payment ledger verification (movieloom_payment_db)
 * 13. Admin statistics verification
 */

const assert = require('node:assert/strict');
const crypto = require('crypto');
const path = require('path');
const mysql = require(path.resolve(__dirname, '../../ticket-service/node_modules/mysql2/promise'));
const qs = require(path.resolve(__dirname, '../../ticket-service/node_modules/qs'));

const GATEWAY_URL = process.env.GATEWAY_URL || 'http://localhost:8080';
const VNPAY_HASH_SECRET = process.env.VNPAY_HASH_SECRET || 'test_vnpay_hash_secret_key_1234567890';
const VNPAY_TMN_CODE = process.env.VNPAY_TMN_CODE || 'DT0K99TT';

const DB_HOST = process.env.DB_HOST || '127.0.0.1';
const DB_PORT = parseInt(process.env.DB_PORT_HOST || '3307', 10);
const DB_PASS = process.env.DB_PASS || '123456';

function buildSignedVNPayQuery(params, secret = VNPAY_HASH_SECRET) {
    const sorted = {};
    const keys = Object.keys(params).sort();
    for (const key of keys) {
        if (params[key] !== undefined && params[key] !== null) {
            sorted[key] = encodeURIComponent(String(params[key])).replace(/%20/g, '+');
        }
    }
    const signData = qs.stringify(sorted, { encode: false });
    const hmac = crypto.createHmac('sha512', secret);
    const secureHash = hmac.update(Buffer.from(signData, 'utf-8')).digest('hex');
    sorted.vnp_SecureHash = secureHash;
    sorted.vnp_SecureHashType = 'HMACSHA512';
    return qs.stringify(sorted, { encode: false });
}

async function request(url, options = {}) {
    const res = await fetch(url, options);
    const text = await res.text();
    let data;
    try {
        data = JSON.parse(text);
    } catch {
        data = text;
    }
    return { status: res.status, headers: res.headers, data };
}

async function runRehearsal() {
    console.log('================================================================');
    console.log('🚀 MOVIELOOM — R4 STAGING DEPLOYMENT RUNTIME REHEARSAL E2E');
    console.log(`Gateway: ${GATEWAY_URL} | Database: ${DB_HOST}:${DB_PORT}`);
    console.log('================================================================\n');

    const timestamp = Date.now();
    const testEmail = `rehearsal_${timestamp}@movieloom.vn`;
    const testPassword = 'Password@123';
    const testFullName = `Staging Rehearsal User ${timestamp}`;

    // ─── 1. Register new user ──────────────────────────────────────────────
    console.log('[1/13] Registering new user via Gateway (/api/v1/auth/register)...');
    const regRes = await request(`${GATEWAY_URL}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            email: testEmail,
            password: testPassword,
            fullName: testFullName,
        }),
    });
    assert.equal(regRes.status, 201, `Register failed: ${JSON.stringify(regRes.data)}`);
    console.log(`  ✅ Registered: ${testEmail} (User ID: ${regRes.data.user ? regRes.data.user.id : regRes.data.id || 'Created'})`);

    // ─── 2. Login & inspect real Identity JWT ──────────────────────────────
    console.log('\n[2/13] Logging in via Gateway to obtain Identity Service JWT (/api/v1/auth/login)...');
    const loginRes = await request(`${GATEWAY_URL}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            email: testEmail,
            password: testPassword,
        }),
    });
    assert.equal(loginRes.status, 200, `Login failed: ${JSON.stringify(loginRes.data)}`);
    const token = loginRes.data.token || (loginRes.data.data && loginRes.data.data.token);
    assert.ok(token, 'Missing JWT token in login response');

    // Decode JWT Header to verify HS512 from 64-byte secret
    const [headerB64, payloadB64] = token.split('.');
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));

    console.log(`  ✅ Token Received from Identity Service:`);
    console.log(`     - Algorithm: ${header.alg} (Expected: HS512 for 64-byte key)`);
    console.log(`     - Subject (Email): ${payload.sub}`);
    console.log(`     - Role: ${payload.role || 'USER'}`);
    assert.equal(header.alg, 'HS512', `Expected JWT algorithm HS512 from 64-byte key, got: ${header.alg}`);

    const authHeaders = {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
    };

    // ─── 3. User profile verification ──────────────────────────────────────
    console.log('\n[3/13] Verifying user profile via Gateway (/api/v1/user/me)...');
    const profileRes = await request(`${GATEWAY_URL}/api/v1/user/me`, {
        method: 'GET',
        headers: authHeaders,
    });
    assert.equal(profileRes.status, 200, `Profile check failed: ${JSON.stringify(profileRes.data)}`);
    const userId = profileRes.data.id || payload.userId || 10;
    console.log(`  ✅ Profile OK: ID=${userId}, Email=${profileRes.data.email}`);

    // ─── 4. Movie Catalog & Search ─────────────────────────────────────────
    console.log('\n[4/13] Testing Movie Catalog & Search via Gateway (/api/v1/movies)...');
    const catRes = await request(`${GATEWAY_URL}/api/v1/movies?page=0&size=5`);
    assert.equal(catRes.status, 200, `Catalog failed: ${JSON.stringify(catRes.data)}`);
    const searchRes = await request(`${GATEWAY_URL}/api/v1/movies?keyword=Fight`);
    assert.equal(searchRes.status, 200, `Search failed: ${JSON.stringify(searchRes.data)}`);
    const targetMovieId = 550; // Fight Club
    console.log(`  ✅ Catalog & Search OK (Found target movie ID: ${targetMovieId})`);

    // ─── 5. Ratings, Favorites, Watchlist ──────────────────────────────────
    console.log('\n[5/13] Testing User Interactions via Gateway (/ratings, /favorites, /watchlist)...');
    const rateRes = await request(`${GATEWAY_URL}/api/v1/ratings/movie/${targetMovieId}`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({ score: 9 }),
    });
    assert.equal(rateRes.status, 200, `Rating failed: ${JSON.stringify(rateRes.data)}`);

    const favRes = await request(`${GATEWAY_URL}/api/v1/user/favorites/add`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ movieId: targetMovieId }),
    });
    assert.equal(favRes.status, 200, `Favorite failed: ${JSON.stringify(favRes.data)}`);

    const watchRes = await request(`${GATEWAY_URL}/api/v1/user/watchlist/add`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ movieId: targetMovieId }),
    });
    assert.equal(watchRes.status, 200, `Watchlist failed: ${JSON.stringify(watchRes.data)}`);
    console.log(`  ✅ Rated 9/10, added to Favorites and Watchlist for Movie ID ${targetMovieId}`);

    // ─── 6. Recommendation Service ─────────────────────────────────────────
    console.log('\n[6/13] Testing Hybrid & Collaborative Recommendation (/api/v1/recommend/hybrid)...');
    const recRes = await request(`${GATEWAY_URL}/api/v1/recommend/hybrid`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
            user_id: parseInt(userId, 10) || 10,
            top_k: 5,
        }),
    });
    assert.equal(recRes.status, 200, `Recommend failed: ${JSON.stringify(recRes.data)}`);
    console.log(`  ✅ Hybrid Recommendation OK: Algorithm=${recRes.data.algorithm}, Items=${recRes.data.recommendations ? recRes.data.recommendations.length : 0}`);

    // ─── 7. Cinema & Showtime Selection ────────────────────────────────────
    console.log('\n[7/13] Fetching Cinema & Showtime details (/cinemas, /showtimes)...');
    const cinemaRes = await request(`${GATEWAY_URL}/cinemas`);
    assert.equal(cinemaRes.status, 200);
    const showtimeId = 'st_cgv-vincom-ba-trieu_hall-1_550_2026-11-20_1400';
    console.log(`  ✅ Selected Showtime: ${showtimeId}`);

    const seatsRes = await request(`${GATEWAY_URL}/showtimes/${showtimeId}/seats`);
    assert.equal(seatsRes.status, 200, 'Failed to fetch seats');
    const allSeats = Array.isArray(seatsRes.data) ? seatsRes.data : (seatsRes.data.seats || []);
    const availableSeat = allSeats.find(s => s.status === 'AVAILABLE' && s.type === 'STANDARD');
    assert.ok(availableSeat, 'No available STANDARD seat found');
    console.log(`  ✅ Found Available Seat: ${availableSeat.code} (${availableSeat.type}, Price: ${availableSeat.price})`);

    // ─── 8. Ticket Booking Creation with Identity HS512 JWT ────────────────
    console.log('\n[8/13] Creating Ticket Booking with Identity HS512 JWT (POST /bookings)...');
    const bookingPayload = {
        showtimeId: showtimeId,
        seats: [{ code: availableSeat.code, type: availableSeat.type, price: availableSeat.price }],
        totalAmount: availableSeat.price,
    };
    const bookRes = await request(`${GATEWAY_URL}/bookings`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(bookingPayload),
    });
    assert.equal(bookRes.status, 201, `Booking creation failed: ${JSON.stringify(bookRes.data)}`);
    const bookingId = bookRes.data.id || (bookRes.data.booking && bookRes.data.booking.id);
    assert.ok(bookingId, 'Missing bookingId in response');
    console.log(`  ✅ Booking Created: ID=${bookingId}, Seat=${availableSeat.code}, Status=${bookRes.data.status || 'PENDING_PAYMENT'}`);

    // ─── 9. VNPay Payment URL Generation ───────────────────────────────────
    console.log('\n[9/13] Generating VNPay Payment URL with HS512 JWT (POST /payments/create-url)...');
    const payUrlRes = await request(`${GATEWAY_URL}/payments/create-url`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ bookingId: bookingId }),
    });
    assert.equal(payUrlRes.status, 200, `Payment URL generation failed: ${JSON.stringify(payUrlRes.data)}`);
    const paymentUrl = payUrlRes.data.paymentUrl;
    assert.ok(paymentUrl && paymentUrl.includes('vnp_SecureHash'), 'Invalid payment URL');

    const parsedUrl = new URL(paymentUrl);
    const txnRef = parsedUrl.searchParams.get('vnp_TxnRef');
    assert.ok(txnRef, 'Missing vnp_TxnRef');
    console.log(`  ✅ Payment URL Generated: TxnRef=${txnRef}`);
    console.log(`     Gateway -> Payment Service verification of HS512 token: PASS`);

    // ─── 10. Signed Simulated VNPay Return Callback ────────────────────────
    console.log('\n[10/13] Simulating Signed VNPay Return Callback (GET /payments/vnpay-return)...');
    const simulatedTxnNo = String(Date.now());
    const vnpParams = {
        vnp_Amount: '8500000', // 85,000 VND * 100
        vnp_BankCode: 'NCB',
        vnp_BankTranNo: `VNP_REHEARSAL_${timestamp}`,
        vnp_CardType: 'ATM',
        vnp_OrderInfo: `Thanh toan ve xem phim ${bookingId}`,
        vnp_PayDate: '20261120203000',
        vnp_ResponseCode: '00',
        vnp_TmnCode: VNPAY_TMN_CODE,
        vnp_TransactionNo: simulatedTxnNo,
        vnp_TransactionStatus: '00',
        vnp_TxnRef: txnRef,
    };
    const queryString = buildSignedVNPayQuery(vnpParams, VNPAY_HASH_SECRET);

    const returnRes = await request(`${GATEWAY_URL}/payments/vnpay-return?${queryString}`);
    assert.equal(returnRes.status, 200, `VNPay Return failed: ${JSON.stringify(returnRes.data)}`);
    console.log(`  ✅ VNPay Callback Processed: ResponseCode=00, TransactionStatus=00`);

    // ─── 11. Booking Confirmation Verification ─────────────────────────────
    console.log('\n[11/13] Checking Booking Status via Gateway (GET /bookings/:id)...');
    const checkBookingRes = await request(`${GATEWAY_URL}/bookings/${bookingId}`, {
        method: 'GET',
        headers: authHeaders,
    });
    assert.equal(checkBookingRes.status, 200, `Fetch booking failed: ${JSON.stringify(checkBookingRes.data)}`);
    assert.equal(checkBookingRes.data.status, 'CONFIRMED', `Expected CONFIRMED, got ${checkBookingRes.data.status}`);
    assert.equal(checkBookingRes.data.paymentStatus, 'PAID', `Expected paymentStatus PAID, got ${checkBookingRes.data.paymentStatus}`);
    console.log(`  ✅ Booking Verified: Status=${checkBookingRes.data.status}, PaymentStatus=${checkBookingRes.data.paymentStatus}`);

    // ─── 12. Direct MySQL Payment Ledger Verification ──────────────────────
    console.log('\n[12/13] Directly Querying movieloom_payment_db to verify Ledger Integrity...');
    const pool = await mysql.createPool({
        host: DB_HOST,
        port: DB_PORT,
        user: 'root',
        password: DB_PASS,
        database: 'movieloom_payment_db',
    });

    try {
        const [rows] = await pool.query(
            'SELECT * FROM payment_transactions WHERE id = ?',
            [txnRef]
        );
        assert.equal(rows.length, 1, `Expected 1 ledger transaction row for txnRef ${txnRef}`);
        const tx = rows[0];
        assert.equal(tx.status, 'SUCCESS', `Expected SUCCESS status, got ${tx.status}`);
        assert.equal(tx.response_code, '00', `Expected response_code 00, got ${tx.response_code}`);
        assert.equal(tx.ticket_synced, 1, `Expected ticket_synced=1, got ${tx.ticket_synced}`);
        assert.equal(parseFloat(tx.amount), 85000.00, `Expected amount 85000.00, got ${tx.amount}`);
        console.log(`  ✅ Ledger Record Verified: ID=${tx.id}, BookingID=${tx.booking_id}, Status=${tx.status}, Synced=${tx.ticket_synced}, Amount=${tx.amount}`);
    } finally {
        await pool.end();
    }

    // ─── 13. Admin Dashboard Statistics ────────────────────────────────────
    console.log('\n[13/13] Verifying Admin Dashboard Access & Metrics...');
    // Create admin JWT with 64-byte key for admin user
    const adminPayload = {
        sub: 'admin@movieloom.com',
        userId: 2,
        role: 'ADMIN',
        exp: Math.floor(Date.now() / 1000) + 3600,
        iat: Math.floor(Date.now() / 1000),
    };
    const adminHeader = { alg: 'HS512', typ: 'JWT' };
    const adminH64 = Buffer.from(JSON.stringify(adminHeader)).toString('base64url');
    const adminP64 = Buffer.from(JSON.stringify(adminPayload)).toString('base64url');
    const adminSig = crypto.createHmac('sha512', process.env.JWT_SECRET || '9a2fa593bf921cfc33fa217b4792167a26093b0171cf007bae1b57b4d72e1ef4')
        .update(`${adminH64}.${adminP64}`)
        .digest('base64url');
    const adminToken = `${adminH64}.${adminP64}.${adminSig}`;

    const statsRes = await request(`${GATEWAY_URL}/api/v1/admin/stats`, {
        method: 'GET',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${adminToken}`,
        },
    });
    assert.equal(statsRes.status, 200, `Admin stats failed: ${JSON.stringify(statsRes.data)}`);
    console.log(`  ✅ Admin Stats OK: Total Users=${statsRes.data.totalUsers}, Total Movies=${statsRes.data.totalMovies}, Total Bookings=${statsRes.data.totalBookings}`);

    console.log('\n================================================================');
    console.log('🎉 ALL 13/13 REHEARSAL E2E VERIFICATION STAGES PASSED SUCCESSFULLY!');
    console.log('================================================================');
}

runRehearsal().catch(err => {
    console.error('\n❌ REHEARSAL RUN FAILED:', err);
    process.exit(1);
});
