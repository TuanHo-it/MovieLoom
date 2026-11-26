/**
 * config/env.js — Centralized environment configuration and security validator
 *
 * Loại bỏ toàn bộ hardcoded secret fallback.
 * Bắt buộc validate các biến môi trường nhạy cảm khi khởi động ứng dụng (Fail-fast).
 * Bắt buộc cách ly database kiểm thử độc lập (TEST_DB_NAME).
 */

const path = require('path');
require('dotenv').config();
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const NODE_ENV = process.env.NODE_ENV || 'development';

// ─── 1. JWT Configuration ────────────────────────────────────────────────────
const JWT_SECRET = process.env.JWT_SECRET || process.env.AUTH_JWT_SECRET;
if (!JWT_SECRET && NODE_ENV !== 'test') {
    throw new Error('[SECURITY FATAL] Cấu hình JWT_SECRET chưa được thiết lập. Server từ chối khởi động.');
}
if (JWT_SECRET && Buffer.byteLength(JWT_SECRET, 'utf8') < 32 && NODE_ENV !== 'test') {
    throw new Error('[SECURITY FATAL] JWT_SECRET phải có độ dài tối thiểu 32 bytes (256 bits) cho thuật toán HMAC-SHA256.');
}

// ─── 2. Internal Service Secret ──────────────────────────────────────────────
const INTERNAL_SECRET = process.env.INTERNAL_SECRET || process.env.CF_INTERNAL_SECRET;

// ─── 3. Database Configuration & Isolation ───────────────────────────────────
const DB_HOST = process.env.DB_HOST || '127.0.0.1';
const DB_PORT = parseInt(process.env.DB_PORT || '3306', 10);
const DB_USER = NODE_ENV === 'test'
    ? (process.env.TICKET_TEST_DB_USER || process.env.DB_USER || 'root')
    : (process.env.DB_USER || 'ml_ticket');
const DB_PASSWORD = NODE_ENV === 'test'
    ? (process.env.TICKET_TEST_DB_PASS !== undefined ? process.env.TICKET_TEST_DB_PASS : process.env.DB_PASSWORD)
    : process.env.DB_PASSWORD;
if (DB_PASSWORD === undefined && NODE_ENV !== 'test') {
    throw new Error('[SECURITY FATAL] Cấu hình DB_PASSWORD chưa được thiết lập. Server từ chối khởi động với mật khẩu mặc định.');
}

// Ràng buộc cách ly Database kiểm thử & loại bỏ silent fallback về movieloom_db
let DB_NAME;
if (NODE_ENV === 'test') {
    const testDbName = (process.env.TICKET_TEST_DB_NAME || process.env.TEST_DB_NAME || '').trim();
    if (!testDbName) {
        throw new Error('[SECURITY FATAL] Bắt buộc phải cấu hình TICKET_TEST_DB_NAME (hoặc TEST_DB_NAME) khi NODE_ENV=test để cách ly hoàn toàn dữ liệu kiểm thử.');
    }
    const prodDb = (process.env.DB_NAME || 'movieloom_ticket_db').trim();
    if (testDbName === prodDb || testDbName === 'movieloom_db' || testDbName === 'movieloom_ticket_db') {
        throw new Error(`[SECURITY FATAL] Test DB (${testDbName}) không được phép trùng với database chính (${prodDb}). Nguy cơ làm hỏng dữ liệu hệ thống!`);
    }
    DB_NAME = testDbName;
} else {
    const configuredDb = process.env.DB_NAME ? process.env.DB_NAME.trim() : '';
    if (!configuredDb && NODE_ENV === 'production') {
        throw new Error('[SECURITY FATAL] Bắt buộc phải cấu hình DB_NAME cho Ticket Service trong môi trường production (không dùng silent fallback).');
    }
    DB_NAME = configuredDb || 'movieloom_ticket_db';
}

// ─── 4. VNPay Configuration ──────────────────────────────────────────────────
const VNPAY_TMN_CODE = process.env.VNPAY_TMN_CODE;
const VNPAY_HASH_SECRET = process.env.VNPAY_HASH_SECRET || process.env.VPNAY_HASH_SECRET;
if ((!VNPAY_TMN_CODE || !VNPAY_HASH_SECRET) && NODE_ENV !== 'test') {
    throw new Error('[SECURITY FATAL] Cấu hình VNPay (VNPAY_TMN_CODE, VNPAY_HASH_SECRET) chưa được thiết lập.');
}
const VNPAY_API_URL = process.env.VNPAY_API_URL || 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html';
const VNPAY_RETURN_URL = process.env.VNPAY_RETURN_URL || 'http://localhost:5173/payment-return';

// Danh sách Return URL hợp lệ (Allowlist — hỗ trợ VNPAY_RETURN_URL, PUBLIC_ORIGIN và ALLOWED_RETURN_URLS trên Azure/Cloud)
const PUBLIC_ORIGIN = (process.env.PUBLIC_ORIGIN || '').trim().replace(/\/$/, '');
const EXTRA_RETURN_URLS = (process.env.ALLOWED_RETURN_URLS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);

const ALLOWED_RETURN_URLS = Array.from(new Set([
    'http://localhost:5173/payment-return',
    'http://127.0.0.1:5173/payment-return',
    'http://localhost:3000/payment-return',
    VNPAY_RETURN_URL,
    ...(PUBLIC_ORIGIN ? [`${PUBLIC_ORIGIN}/payment-return`] : []),
    ...EXTRA_RETURN_URLS,
]));

const EXTRA_CORS_ORIGINS = (process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map(s => s.trim().replace(/\/$/, ''))
    .filter(Boolean);

const CORS_ORIGINS = Array.from(new Set([
    'http://localhost:5173',
    'http://localhost:8080',
    'http://localhost:8081',
    'http://localhost:3000',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:8080',
    ...(PUBLIC_ORIGIN ? [PUBLIC_ORIGIN] : []),
    ...EXTRA_CORS_ORIGINS,
]));

const DB_SSL = String(process.env.DB_SSL || 'false').trim().toLowerCase() === 'true';
const DB_SSL_REJECT_UNAUTHORIZED = String(process.env.DB_SSL_REJECT_UNAUTHORIZED || 'true').trim().toLowerCase() !== 'false';

/**
 * Kiểm tra tính hợp lệ của Return URL bằng URL parser chính xác (origin + pathname)
 */
function isValidReturnUrl(urlStr) {
    if (!urlStr || typeof urlStr !== 'string') return false;
    try {
        const parsed = new URL(urlStr);
        const normalized = `${parsed.origin}${parsed.pathname}`;
        return ALLOWED_RETURN_URLS.some(allowed => {
            try {
                const a = new URL(allowed);
                return `${a.origin}${a.pathname}` === normalized;
            } catch {
                return allowed === normalized;
            }
        });
    } catch {
        return false;
    }
}

module.exports = {
    NODE_ENV,
    JWT_SECRET: JWT_SECRET || (NODE_ENV === 'test' ? 'test_jwt_secret_must_be_at_least_32_bytes_long_12345' : ''),
    INTERNAL_SECRET: INTERNAL_SECRET || (NODE_ENV === 'test' ? 'test_internal_secret_key' : ''),
    DB_HOST,
    DB_PORT,
    DB_USER,
    DB_PASSWORD: DB_PASSWORD !== undefined ? DB_PASSWORD : (NODE_ENV === 'test' ? '123456' : ''),
    DB_NAME,
    DB_SSL,
    DB_SSL_REJECT_UNAUTHORIZED,
    VNPAY_TMN_CODE: VNPAY_TMN_CODE || (NODE_ENV === 'test' ? 'DT0K99TT' : ''),
    VNPAY_HASH_SECRET: VNPAY_HASH_SECRET || (NODE_ENV === 'test' ? 'test_vnpay_hash_secret_key_1234567890' : ''),
    VNPAY_API_URL,
    VNPAY_RETURN_URL,
    ALLOWED_RETURN_URLS,
    CORS_ORIGINS,
    isValidReturnUrl,
};
