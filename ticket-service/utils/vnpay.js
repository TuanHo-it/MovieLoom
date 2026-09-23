/**
 * utils/vnpay.js — Helper xử lý tích hợp cổng thanh toán VNPay Sandbox
 * Tuân thủ quy chuẩn VNPay v2.1.0 (HMAC-SHA512)
 */

require('dotenv').config();
const crypto = require('crypto');
const qs = require('qs');
const { VNPay } = require('vnpay');

const TMN_CODE = process.env.VNPAY_TMN_CODE || 'DT0K99TT';
const HASH_SECRET = process.env.VPNAY_HASH_SECRET || process.env.VNPAY_HASH_SECRET || 'HNKDGDUGXOOGOWMALTTLEIQPCHMADZLT';
const VNP_URL = process.env.VNPAY_API_URL || 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html';
const DEFAULT_RETURN_URL = process.env.VNPAY_RETURN_URL || 'http://localhost:5173/payment-return';

// Khởi tạo instance thư viện vnpay
const vnpayInstance = new VNPay({
    tmnCode: TMN_CODE,
    secureSecret: HASH_SECRET,
    vnpayHost: 'https://sandbox.vnpayment.vn',
    testMode: true,
});

/**
 * Sắp xếp các tham số URL theo thứ tự bảng chữ cái chuẩn VNPay
 */
function sortObject(obj) {
    const sorted = {};
    const str = [];
    let key;
    for (key in obj) {
        if (Object.prototype.hasOwnProperty.call(obj, key)) {
            str.push(encodeURIComponent(key));
        }
    }
    str.sort();
    for (key = 0; key < str.length; key++) {
        sorted[str[key]] = encodeURIComponent(obj[str[key]]).replace(/%20/g, '+');
    }
    return sorted;
}

/**
 * Format ngày theo chuẩn VNPay (YYYYMMDDHHmmss) theo múi giờ Việt Nam GMT+7
 */
function formatVNPayDate(date = new Date()) {
    const vnDate = new Date(date.toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
    const pad = (n) => String(n).padStart(2, '0');
    return (
        '' +
        vnDate.getFullYear() +
        pad(vnDate.getMonth() + 1) +
        pad(vnDate.getDate()) +
        pad(vnDate.getHours()) +
        pad(vnDate.getMinutes()) +
        pad(vnDate.getSeconds())
    );
}

/**
 * Tạo URL thanh toán VNPay Sandbox
 */
function buildPaymentUrl({
    bookingId,
    totalAmount,
    movieTitle = 'Vé xem phim',
    ipAddr = '127.0.0.1',
    returnUrl = DEFAULT_RETURN_URL,
    bankCode = null,
}) {
    // 1. Thử dùng vnpayInstance trước
    try {
        const orderInfo = `Thanh toan ve ${movieTitle} - Ma: ${bookingId}`;
        const paymentUrl = vnpayInstance.buildPaymentUrl({
            vnp_Amount: Number(totalAmount),
            vnp_IpAddr: ipAddr || '127.0.0.1',
            vnp_TxnRef: bookingId,
            vnp_OrderInfo: orderInfo,
            vnp_OrderType: 'other',
            vnp_ReturnUrl: returnUrl,
            ...(bankCode && { vnp_BankCode: bankCode }),
        });
        return paymentUrl;
    } catch (err) {
        console.warn('[VNPAY] Fallback sang native URL builder:', err.message);
    }

    // 2. Fallback sang native SHA512 builder
    const createDate = formatVNPayDate();
    let vnp_Params = {
        vnp_Version: '2.1.0',
        vnp_Command: 'pay',
        vnp_TmnCode: TMN_CODE,
        vnp_Locale: 'vn',
        vnp_CurrCode: 'VND',
        vnp_TxnRef: bookingId,
        vnp_OrderInfo: `Thanh toan ve ${movieTitle} - Ma: ${bookingId}`,
        vnp_OrderType: 'other',
        vnp_Amount: Math.round(Number(totalAmount) * 100),
        vnp_ReturnUrl: returnUrl,
        vnp_IpAddr: ipAddr || '127.0.0.1',
        vnp_CreateDate: createDate,
    };

    if (bankCode) {
        vnp_Params['vnp_BankCode'] = bankCode;
    }

    vnp_Params = sortObject(vnp_Params);
    const signData = qs.stringify(vnp_Params, { encode: false });
    const hmac = crypto.createHmac('sha512', HASH_SECRET);
    const signed = hmac.update(Buffer.from(signData, 'utf-8')).digest('hex');
    vnp_Params['vnp_SecureHash'] = signed;

    return `${VNP_URL}?${qs.stringify(vnp_Params, { encode: false })}`;
}

/**
 * Xác thực chữ ký phản hồi từ VNPay (Return URL Callback)
 */
function verifyReturnUrl(query) {
    const params = { ...query };
    const secureHash = params['vnp_SecureHash'];
    delete params['vnp_SecureHash'];
    delete params['vnp_SecureHashType'];

    // 1. Thử xác thực qua thư viện vnpay
    try {
        const verifyRes = vnpayInstance.verifyReturnUrl(query);
        if (verifyRes && typeof verifyRes.isVerified === 'boolean') {
            return {
                isVerified: verifyRes.isVerified,
                isSuccess: verifyRes.isSuccess || query.vnp_ResponseCode === '00',
                message: verifyRes.message || (query.vnp_ResponseCode === '00' ? 'Thành công' : 'Thất bại'),
                vnpParams: query,
            };
        }
    } catch (e) {
        // Fallback sang native checksum
    }

    // 2. Native checksum verification
    const sorted = sortObject(params);
    const signData = qs.stringify(sorted, { encode: false });
    const hmac = crypto.createHmac('sha512', HASH_SECRET);
    const checkHash = hmac.update(Buffer.from(signData, 'utf-8')).digest('hex');

    const isVerified = secureHash && secureHash.toLowerCase() === checkHash.toLowerCase();
    const isSuccess = isVerified && query.vnp_ResponseCode === '00';

    return {
        isVerified: Boolean(isVerified),
        isSuccess: Boolean(isSuccess),
        message: isSuccess ? 'Giao dịch thành công' : getVNPayErrorMessage(query.vnp_ResponseCode),
        vnpParams: query,
    };
}

/**
 * Diễn giải mã lỗi VNPay sang tiếng Việt thân thiện
 */
function getVNPayErrorMessage(code) {
    const errorMap = {
        '00': 'Giao dịch thành công',
        '07': 'Trừ tiền thành công nhưng giao dịch nghi ngờ (liên hệ hỗ trợ)',
        '09': 'Thẻ/Tài khoản chưa đăng ký dịch vụ Internet Banking',
        '10': 'Xác thực thông tin thẻ/tài khoản không đúng quá 3 lần',
        '11': 'Hết hạn chờ thanh toán',
        '12': 'Thẻ/Tài khoản bị khóa',
        '13': 'Nhập sai mật khẩu xác thực giao dịch (OTP)',
        '24': 'Khách hàng hủy giao dịch',
        '51': 'Tài khoản không đủ số dư để thực hiện giao dịch',
        '65': 'Tài khoản đã vượt quá hạn mức giao dịch trong ngày',
        '75': 'Ngân hàng thanh toán đang bảo trì',
        '79': 'Nhập sai mật khẩu thanh toán quá số lần quy định',
        '99': 'Lỗi không xác định khác',
    };
    return errorMap[code] || `Mã lỗi VNPay: ${code || 'Unknown'}`;
}

module.exports = {
    TMN_CODE,
    HASH_SECRET,
    VNP_URL,
    DEFAULT_RETURN_URL,
    buildPaymentUrl,
    verifyReturnUrl,
    getVNPayErrorMessage,
};
