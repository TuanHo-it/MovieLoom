// Middleware xac thuc JWT (HMAC-SHA256/512) va phan quyen

const crypto = require('crypto');
const { JWT_SECRET, INTERNAL_SECRET } = require('../config/env');

const ALLOWED_JWT_ALGORITHMS = Object.freeze({
    HS256: 'sha256',
    HS512: 'sha512',
});

// Giai ma va xac thuc chu ky JWT
function verifyJwtToken(token) {
    if (!token || typeof token !== 'string') return null;
    const parts = token.trim().split('.');
    if (parts.length !== 3) return null;

    const [headerB64, payloadB64, signatureB64] = parts;

    // Kiem tra header va thuat toan cho phep (HS256, HS512)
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

    // Xac thuc chu ky HMAC
    if (!JWT_SECRET) return null;
    const hmac = crypto.createHmac(hmacAlgorithm, JWT_SECRET);
    const expectedSig = hmac.update(`${headerB64}.${payloadB64}`).digest('base64url');

    if (signatureB64.length !== expectedSig.length) return null;
    const sigBuf = Buffer.from(signatureB64);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;

    // Giai ma payload
    let payload;
    try {
        payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    } catch {
        return null;
    }

    if (!payload || typeof payload !== 'object') return null;

    const nowSec = Math.floor(Date.now() / 1000);

    // Bat buoc co claim exp hop le
    if (payload.exp === undefined || payload.exp === null || typeof payload.exp !== 'number' || isNaN(payload.exp)) {
        return null;
    }

    // Kiem tra token het han
    if (nowSec >= payload.exp) {
        return null;
    }

    // Kiem tra thoi diem bat dau hieu luc (nbf)
    if (payload.nbf !== undefined && typeof payload.nbf === 'number' && nowSec < payload.nbf) {
        return null;
    }

    // Kiem tra thoi diem phat hanh (iat), cho phep lech 60s
    if (payload.iat !== undefined && typeof payload.iat === 'number' && payload.iat > nowSec + 60) {
        return null;
    }

    // Kiem tra dinh danh sub hoac userId
    const sub = typeof payload.sub === 'string' ? payload.sub.trim() : '';
    const userId = payload.userId != null ? String(payload.userId).trim() : sub;
    if (!userId && !sub) {
        return null;
    }

    // Chi cho phep role USER hoac ADMIN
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

// Xac thuc nguoi dung tu Bearer JWT, khong tin tuong header X-User-*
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

    // Ghi nhan request noi bo, khong cap quyen user
    const internalSecret = req.headers['x-internal-secret'];
    if (internalSecret && INTERNAL_SECRET && internalSecret === INTERNAL_SECRET) {
        req.isInternalService = true;
    }

    next();
}

// Bat buoc dang nhap bang JWT hop le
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

// Bat buoc quyen ADMIN tu JWT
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

module.exports = {
    JWT_SECRET,
    INTERNAL_SECRET,
    verifyJwtToken,
    authenticate,
    requireAuth,
    requireAdmin,
};
