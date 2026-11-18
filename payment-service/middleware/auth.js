/**
 * middleware/auth.js — Authentication & Authorization Middleware for Payment Service
 *
 * HMAC-SHA256 JWT Verification and Internal Service Secret Verification.
 */

const crypto = require('crypto');
const { JWT_SECRET, INTERNAL_SECRET } = require('../config/env');

const ALLOWED_JWT_ALGORITHMS = Object.freeze({
    HS256: 'sha256',
    HS512: 'sha512',
});

/**
 * Giải mã và kiểm tra chữ ký số của token JWT
 */
function verifyJwtToken(token) {
    if (!token || typeof token !== 'string') return null;
    const parts = token.trim().split('.');
    if (parts.length !== 3) return null;

    const [headerB64, payloadB64, signatureB64] = parts;

    // 1. Kiểm tra Header & Strict Algorithm Allowlist (HS256, HS512)
    let header;
    try {
        header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    } catch {
        return null;
    }
    if (
        !header ||
        typeof header.alg !== 'string' ||
        !Object.hasOwn(ALLOWED_JWT_ALGORITHMS, header.alg)
    ) {
        return null;
    }

    const hmacAlgorithm = ALLOWED_JWT_ALGORITHMS[header.alg];

    // 2. Xác thực chữ ký số HMAC tương ứng với thuật toán trong allowlist
    if (!JWT_SECRET) return null;
    const hmac = crypto.createHmac(hmacAlgorithm, JWT_SECRET);
    const expectedSig = hmac.update(`${headerB64}.${payloadB64}`).digest('base64url');

    if (signatureB64.length !== expectedSig.length) return null;
    const sigBuf = Buffer.from(signatureB64);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;

    // 3. Giải mã Payload
    let payload;
    try {
        payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    } catch {
        return null;
    }

    if (!payload || typeof payload !== 'object') return null;

    const nowSec = Math.floor(Date.now() / 1000);

    // 4. BẮT BUỘC có claim 'exp'
    if (payload.exp === undefined || payload.exp === null || typeof payload.exp !== 'number' || isNaN(payload.exp)) {
        return null;
    }

    if (nowSec >= payload.exp) {
        return null;
    }

    if (payload.nbf !== undefined && typeof payload.nbf === 'number' && nowSec < payload.nbf) {
        return null;
    }

    if (payload.iat !== undefined && typeof payload.iat === 'number' && payload.iat > nowSec + 60) {
        return null;
    }

    // 5. Kiểm tra định danh
    const sub = typeof payload.sub === 'string' ? payload.sub.trim() : '';
    const userId = payload.userId != null ? String(payload.userId).trim() : sub;
    if (!userId && !sub) {
        return null;
    }

    // 6. Kiểm tra Role
    if (payload.role !== undefined && typeof payload.role !== 'string') {
        return null;
    }
    const roleUpper = (typeof payload.role === 'string') ? payload.role.trim().toUpperCase() : 'USER';
    if (roleUpper !== 'USER' && roleUpper !== 'ADMIN') {
        return null;
    }

    return {
        ...payload,
        sub: sub || userId,
        userId: userId || sub,
        role: roleUpper,
    };
}

/**
 * Middleware xác thực danh tính người dùng từ Bearer JWT
 */
function authenticate(req, res, next) {
    req.user = null;
    req.authError = null;

    const authHeader = req.headers['authorization'];
    if (authHeader && typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
        const token = authHeader.substring(7).trim();
        const payload = verifyJwtToken(token);
        if (payload) {
            req.user = {
                id: String(payload.userId),
                email: String(payload.sub),
                role: payload.role,
                fullName: typeof payload.fullName === 'string' ? payload.fullName : '',
            };
            return next();
        } else {
            req.authError = 'Token xác thực không hợp lệ hoặc đã hết hạn';
        }
    }

    const internalSecret = req.headers['x-internal-secret'];
    if (internalSecret && INTERNAL_SECRET && internalSecret === INTERNAL_SECRET) {
        req.isInternalService = true;
    }

    next();
}

function requireAuth(req, res, next) {
    if (!req.user) {
        return res.status(401).json({
            error: req.authError || 'Yêu cầu đăng nhập để truy cập tài nguyên này',
            status: 401,
            timestamp: new Date().toISOString(),
        });
    }
    next();
}

function requireAdmin(req, res, next) {
    if (!req.user) {
        return res.status(401).json({
            error: req.authError || 'Yêu cầu đăng nhập để truy cập tài nguyên này',
            status: 401,
            timestamp: new Date().toISOString(),
        });
    }
    if (req.user.role !== 'ADMIN') {
        return res.status(403).json({
            error: 'Bạn không có quyền truy cập quản trị',
            status: 403,
            timestamp: new Date().toISOString(),
        });
    }
    next();
}

function requireInternalSecret(req, res, next) {
    const incomingSecret = req.headers['x-internal-secret'];
    if (!incomingSecret || !INTERNAL_SECRET || incomingSecret !== INTERNAL_SECRET) {
        return res.status(403).json({
            error: 'Truy cập nội bộ bị từ chối: Sai hoặc thiếu X-Internal-Secret',
            status: 403,
            timestamp: new Date().toISOString(),
        });
    }
    next();
}

module.exports = {
    JWT_SECRET,
    INTERNAL_SECRET,
    verifyJwtToken,
    authenticate,
    requireAuth,
    requireAdmin,
    requireInternalSecret,
};
