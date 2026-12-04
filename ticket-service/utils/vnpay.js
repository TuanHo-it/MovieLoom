/**
 * utils/vnpay.js - Helper xu ly tich hop cong thanh toan VNPay Sandbox
 * Tuan thu quy chuan VNPay v2.1.0 (HMAC-SHA512)
 */

const crypto = require('crypto');
const qs = require('qs');
const { VNPay } = require('vnpay');
const {
    VNPAY_TMN_CODE,
    VNPAY_HASH_SECRET,
    VNPAY_API_URL,
    VNPAY_RETURN_URL,
    isValidReturnUrl,
} = require('../config/env');

const TMN_CODE = VNPAY_TMN_CODE;
const HASH_SECRET = VNPAY_HASH_SECRET;
const VNP_URL = VNPAY_API_URL;
const DEFAULT_RETURN_URL = VNPAY_RETURN_URL;

// Khoi tao instance thu vien vnpay
const vnpayInstance = new VNPay({
    tmnCode: TMN_CODE,
    secureSecret: HASH_SECRET,
    vnpayHost: 'https://sandbox.vnpayment.vn',
    testMode: true,
});

/**
 * Sap xep cac tham so URL theo thu tu bang chu cai chuan VNPay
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
 * Format ngay theo chuan VNPay (YYYYMMDDHHmmss) theo mui gio Viet Nam GMT+7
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
 * Tao URL thanh toan VNPay Sandbox
 */
function buildPaymentUrl({
    bookingId,
    totalAmount,
    movieTitle = 'Vé xem phim',
    ipAddr = '127.0.0.1',
    returnUrl = DEFAULT_RETURN_URL,
    bankCode = null,
}) {
    // Validate returnUrl voi Allowlist bang URL Parser chinh xac de chong Open Redirect
    let targetReturnUrl = DEFAULT_RETURN_URL;
    if (returnUrl && typeof returnUrl === 'string' && isValidReturnUrl(returnUrl)) {
        targetReturnUrl = returnUrl;
    }

    // 1. Thu dung vnpayInstance truoc
    try {
        const orderInfo = `Thanh toan ve ${movieTitle} - Ma: ${bookingId}`;
        const paymentUrl = vnpayInstance.buildPaymentUrl({
            vnp_Amount: Number(totalAmount),
            vnp_IpAddr: ipAddr || '127.0.0.1',
            vnp_TxnRef: bookingId,
            vnp_OrderInfo: orderInfo,
            vnp_OrderType: 'other',
            vnp_ReturnUrl: targetReturnUrl,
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
        vnp_ReturnUrl: targetReturnUrl,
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
 * Xac thuc chu ky phan hoi tu VNPay (Return URL / IPN Callback)
 * Tuan thu giao thuc chuan VNPay v2.1.0: Bat buoc ca vnp_ResponseCode va vnp_TransactionStatus
 */
function verifyReturnUrl(query) {
    if (!query || typeof query !== 'object') {
        return { isVerified: false, isSuccess: false, message: 'Dữ liệu phản hồi không hợp lệ', vnpParams: query };
    }

    // 1. Kiem tra vnp_TmnCode phai khop cau hinh he thong
    if (query.vnp_TmnCode !== TMN_CODE) {
        return {
            isVerified: false,
            isSuccess: false,
            message: 'Mã TMN (vnp_TmnCode) không khớp với cấu hình hệ thống',
            vnpParams: query,
        };
    }

    const params = { ...query };
    const secureHash = params['vnp_SecureHash'];
    delete params['vnp_SecureHash'];
    delete params['vnp_SecureHashType'];

    let isVerified = false;

    // Thu xac thuc qua thu vien vnpay
    try {
        const verifyRes = vnpayInstance.verifyReturnUrl(query);
        if (verifyRes && typeof verifyRes.isVerified === 'boolean') {
            isVerified = verifyRes.isVerified;
        }
    } catch (e) {
        // Fallback sang native checksum
    }

    // Native checksum verification neu thu vien khong xac thuc duoc
    if (!isVerified && secureHash) {
        const sorted = sortObject(params);
        const signData = qs.stringify(sorted, { encode: false });
        const hmac = crypto.createHmac('sha512', HASH_SECRET);
        const checkHash = hmac.update(Buffer.from(signData, 'utf-8')).digest('hex');
        isVerified = secureHash.toLowerCase() === checkHash.toLowerCase();
    }

    if (!isVerified) {
        return {
            isVerified: false,
            isSuccess: false,
            isFinalFailure: false,
            isPendingOrSuspicious: false,
            message: 'Chữ ký giao dịch không hợp lệ (Invalid Checksum)',
            vnpParams: query,
        };
    }

    // 2. Kiem tra bat buoc su hien dien cua vnp_TransactionStatus (High Fix D)
    if (!query.vnp_TransactionStatus) {
        return {
            isVerified: true,
            isSuccess: false,
            isFinalFailure: false,
            isPendingOrSuspicious: true,
            message: 'Thiếu trường vnp_TransactionStatus bắt buộc theo chuẩn VNPay v2.1.0',
            vnpParams: query,
        };
    }

    // 3. Phan dinh trang thai giao dich
    // Thanh cong: CA vnp_ResponseCode va vnp_TransactionStatus DEU PHAI LA '00'
    const isSuccess = query.vnp_ResponseCode === '00' && query.vnp_TransactionStatus === '00';

    // That bai cuoi cung (Final Failure): Nguoi dung huy giao dich tai cong hoac ngan hang tu choi dut khoat
    const finalFailureCodes = ['09', '10', '11', '12', '13', '24', '51', '65', '75', '79'];
    const isFinalFailure = query.vnp_ResponseCode === '24' ||
        query.vnp_TransactionStatus === '02' ||
        finalFailureCodes.includes(query.vnp_ResponseCode);

    // Chua hoan tat, dang xu ly hoac nghi van gian lan
    const isPendingOrSuspicious = !isSuccess && !isFinalFailure;

    let message;
    if (isSuccess) {
        message = 'Giao dịch thành công';
    } else if (query.vnp_ResponseCode === '24') {
        message = 'Khách hàng hủy giao dịch tại cổng thanh toán';
    } else if (isPendingOrSuspicious) {
        message = 'Giao dịch đang chờ xử lý hoặc nghi vấn, chưa có kết quả cuối cùng';
    } else {
        message = getVNPayErrorMessage(query.vnp_ResponseCode);
    }

    return {
        isVerified: true,
        isSuccess,
        isFinalFailure,
        isPendingOrSuspicious,
        message,
        vnpParams: query,
    };
}

/**
 * Dien giai ma loi VNPay sang tieng Viet than thien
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
