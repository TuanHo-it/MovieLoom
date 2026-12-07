// Xu ly nghiep vu thanh toan VNPay va doi soat voi Ticket Service

const crypto = require('crypto');
const { pool } = require('../db');
const { buildPaymentUrl, verifyReturnUrl } = require('../utils/vnpay');
const { ticketClient } = require('./ticketClient');

function generateTransactionId() {
    return `TX${Date.now().toString(36).toUpperCase()}${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function normalizeClientIpv4(clientIp) {
    if (typeof clientIp !== 'string' || !clientIp.trim()) {
        return '127.0.0.1';
    }
    let ip = clientIp.split(',')[0].trim();
    ip = ip.replace(/^::ffff:/i, '');
    // Bo hau to :port neu co tu proxy hoac load balancer
    const ipv4WithPort = ip.match(/^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/);
    if (ipv4WithPort) {
        ip = ipv4WithPort[1];
    }
    if (ip === '::1' || ip.includes(':')) {
        return '127.0.0.1';
    }
    return ip || '127.0.0.1';
}

// Tao URL thanh toan VNPay cho don ve
async function createPaymentUrl({ bookingId, returnUrl, bankCode, user, clientIp = '127.0.0.1' }) {
    if (!bookingId) {
        return { status: 400, error: 'Thiếu bookingId' };
    }

    // Lay thong tin don ve tu Ticket Service
    const bookingRes = await ticketClient.getBooking(bookingId);
    if (!bookingRes.success) {
        return { status: bookingRes.status || 500, error: bookingRes.error };
    }

    const booking = bookingRes.booking;

    // Kiem tra quyen so huu don ve
    const isOwner = (booking.userId === user.id || booking.userId === user.email);
    if (!isOwner && user.role !== 'ADMIN') {
        return { status: 403, error: 'Bạn không có quyền thanh toán cho đơn vé này' };
    }

    if (booking.status === 'CANCELLED') {
        return { status: 400, error: 'Đơn vé đã bị hủy, không thể tạo link thanh toán' };
    }

    if (booking.paymentStatus === 'PAID' || booking.status === 'CONFIRMED') {
        return { status: 400, error: 'Đơn vé đã được thanh toán trước đó' };
    }

    // Luu ban ghi giao dich INITIATED vao bang payment_transactions
    const txnId = generateTransactionId();
    try {
        await pool.query(
            `INSERT INTO payment_transactions
             (id, booking_id, user_id, amount, payment_method, status, created_at)
             VALUES (?, ?, ?, ?, 'VNPAY', 'INITIATED', NOW())`,
            [txnId, booking.id, user.id || user.email, booking.totalAmount]
        );
    } catch (dbErr) {
        console.error('[PAYMENT TXN INSERT ERROR]', dbErr.message);
        return {
            status: 500,
            error: 'Lỗi cơ sở dữ liệu khi lưu thông tin khởi tạo giao dịch thanh toán: ' + dbErr.message,
        };
    }

    const ipAddr = normalizeClientIpv4(clientIp);
    const paymentUrl = buildPaymentUrl({
        bookingId: booking.id,
        txnRef: txnId,
        totalAmount: booking.totalAmount,
        movieTitle: booking.movieTitle,
        ipAddr,
        returnUrl,
        bankCode,
    });

    return {
        status: 200,
        data: {
            success: true,
            bookingId: booking.id,
            totalAmount: booking.totalAmount,
            paymentUrl,
        },
    };
}

// Tra cuu attempt va bookingId tu vnp_TxnRef sau khi da xac thuc chu ky
async function resolveAttemptAndBooking(txnRef) {
    if (!txnRef || typeof txnRef !== 'string') {
        return { bookingId: null, attemptId: null, isLegacy: false, attemptRecord: null };
    }
    const cleanRef = txnRef.trim();
    if (!cleanRef) {
        return { bookingId: null, attemptId: null, isLegacy: false, attemptRecord: null };
    }

    // Tim theo ID luot thanh toan trong payment_transactions
    const [txnRows] = await pool.query(
        `SELECT id, booking_id, user_id, amount, status, ticket_synced, payment_transaction_no
         FROM payment_transactions
         WHERE id = ?
         LIMIT 1`,
        [cleanRef]
    );

    if (txnRows.length > 0) {
        const row = txnRows[0];
        return {
            bookingId: row.booking_id,
            attemptId: row.id,
            isLegacy: false,
            attemptRecord: row,
        };
    }

    // Neu co tien to TX ma khong ton tai trong DB thi tu choi ngay
    if (/^TX/i.test(cleanRef)) {
        return {
            bookingId: null,
            attemptId: cleanRef,
            isLegacy: false,
            attemptRecord: null,
            error: 'UNKNOWN_ATTEMPT_ID',
        };
    }

    // Tuong thich nguoc voi URL cu dung bookingId lam vnp_TxnRef
    return {
        bookingId: cleanRef,
        attemptId: null,
        isLegacy: true,
        attemptRecord: null,
    };
}

const ACTIVE_PAYMENT_ATTEMPT_MS = 15 * 60 * 1000;

// Kiem tra don ve co giao dich thanh cong hoac luot khac dang hoat dong khong
function classifyOtherAttempts(rows, nowMs = Date.now()) {
    const hasRecordedSuccess = rows.some(row => row.status === 'SUCCESS');
    const hasOtherActiveAttempt = rows.some(row => {
        if (row.status !== 'INITIATED') return false;
        const createdAtMs = new Date(row.created_at).getTime();
        if (!Number.isFinite(createdAtMs)) return false;
        const ageMs = nowMs - createdAtMs;
        return ageMs >= 0 && ageMs < ACTIVE_PAYMENT_ATTEMPT_MS;
    });
    return { hasRecordedSuccess, hasOtherActiveAttempt };
}

// Xu ly callback Return URL tu trinh duyet nguoi dung
async function processPaymentReturn(queryParams) {
    const rawTxnRef = queryParams.vnp_TxnRef;
    if (!rawTxnRef) {
        return {
            status: 400,
            data: {
                success: false,
                error: 'Thiếu mã đơn hàng vnp_TxnRef trong tham số phản hồi của VNPay',
            },
        };
    }

    // Xac thuc chu ky HMAC-SHA512
    const verifyResult = verifyReturnUrl(queryParams);
    if (!verifyResult.isVerified) {
        console.warn('[VNPAY SECURITY ALERT] Chữ ký không hợp lệ từ return callback');
        return {
            status: 400,
            data: {
                success: false,
                isVerified: false,
                isSuccess: false,
                error: verifyResult.message || 'Chữ ký giao dịch không hợp lệ (Invalid Checksum). Yêu cầu bị từ chối.',
            },
        };
    }

    // Phan giai luot thanh toan va bookingId
    let resolved;
    try {
        resolved = await resolveAttemptAndBooking(rawTxnRef);
    } catch (err) {
        console.error('[RETURN RESOLVE ATTEMPT ERROR]', err.message);
        return {
            status: 500,
            data: {
                success: false,
                isVerified: true,
                isSuccess: false,
                error: 'Lỗi cơ sở dữ liệu khi tra cứu thông tin lượt thanh toán: ' + err.message,
            },
        };
    }

    const bookingId = resolved.bookingId;
    const attemptId = resolved.attemptId;
    if (resolved.error === 'UNKNOWN_ATTEMPT_ID' || !bookingId) {
        return {
            status: 400,
            data: {
                success: false,
                isVerified: true,
                isSuccess: false,
                error: resolved.error === 'UNKNOWN_ATTEMPT_ID'
                    ? 'Không tìm thấy thông tin lượt thanh toán (Invalid/Unknown Attempt ID)'
                    : 'Không tìm thấy thông tin đơn vé từ tham số vnp_TxnRef',
            },
        };
    }

    // Lay thong tin don ve tu Ticket Service, fallback DB cuc bo neu mat ket noi
    let currentBooking = null;
    const bookingRes = await ticketClient.getBooking(bookingId);
    if (bookingRes.success) {
        currentBooking = bookingRes.booking;
    } else if (bookingRes.isNetworkError) {
        const [localTxns] = await pool.query(
            'SELECT * FROM payment_transactions WHERE booking_id = ? ORDER BY created_at DESC LIMIT 1',
            [bookingId]
        );
        if (localTxns.length > 0) {
            currentBooking = {
                id: localTxns[0].booking_id,
                userId: localTxns[0].user_id,
                totalAmount: Number(localTxns[0].amount),
                status: 'PENDING_PAYMENT',
                paymentStatus: 'UNPAID',
            };
            console.log(`[PAYMENT RESILIENCE] Ticket Service unreachable. Used local transaction cache for booking ${bookingId}`);
        } else {
            return {
                status: 503,
                data: { success: false, error: 'Ticket Service tạm thời không khả dụng và không tìm thấy bản ghi cục bộ' },
            };
        }
    } else {
        return {
            status: bookingRes.status || 500,
            data: { success: false, error: bookingRes.error },
        };
    }

    // Doi soat so tien thanh toan
    const expectedVnpAmount = String(Math.round(Number(currentBooking.totalAmount)) * 100);
    if (String(queryParams.vnp_Amount) !== expectedVnpAmount) {
        console.warn(`[VNPAY AMOUNT MISMATCH] Đơn ${bookingId}: Cổng gửi ${queryParams.vnp_Amount} != Kỳ vọng ${expectedVnpAmount}`);
        return {
            status: 400,
            data: {
                success: false,
                isVerified: true,
                isSuccess: false,
                error: 'Số tiền thanh toán không khớp với giá trị đơn vé',
            },
        };
    }

    // Xu ly truong hop don ve da thanh toan truoc do
    if (currentBooking.paymentStatus === 'PAID') {
        if (verifyResult.isSuccess) {
            let recorded;

            try {
                recorded = await persistSuccessForPaidBooking(
                    currentBooking,
                    queryParams,
                    attemptId
                );
            } catch (err) {
                console.error('[PAID CALLBACK LEDGER ERROR]', err.message);

                return {
                    status: (err.code === 'MISSING_VNP_TRANSACTION_NO' ||
                        err.code === 'TRANSACTION_OWNERSHIP_MISMATCH' ||
                        err.code === 'TRANSACTION_AMOUNT_MISMATCH' ||
                        err.code === 'ATTEMPT_TRANSACTION_MISMATCH')
                        ? 400
                        : 500,
                    data: {
                        success: false,
                        isVerified: true,
                        error: 'Không thể xác minh hoặc lưu giao dịch: ' + err.message,
                    },
                };
            }

            if (recorded.needsManualReview) {
                return {
                    status: 200,
                    data: {
                        success: false,
                        isVerified: true,
                        isSuccess: true,
                        financialStatus: 'SUCCESS',
                        requiresManualReview: true,
                        ticketSynced: false,
                        transactionId: recorded.transactionId,
                        booking: currentBooking,
                        message:
                            'Đã ghi nhận thêm một khoản thanh toán ' +
                            'cho đơn vé đã được xác nhận. ' +
                            'Cần đối soát và xử lý hoàn tiền thủ công.',
                    },
                };
            }
        }

        // Giu nguyen phan hoi thanh cong cho don da PAID
        return {
            status: 200,
            data: {
                success: true,
                isVerified: true,
                isSuccess: true,
                message: 'Đơn vé đã được xác nhận thanh toán trước đó.',
                booking: currentBooking,
                transaction: {
                    transactionNo: queryParams.vnp_TransactionNo || currentBooking.paymentTransactionNo,
                    bankCode: queryParams.vnp_BankCode || currentBooking.paymentBankCode,
                    amount: Number(currentBooking.totalAmount),
                    payDate: queryParams.vnp_PayDate,
                    orderInfo: queryParams.vnp_OrderInfo,
                },
            },
        };
    }

    // Xu ly callback den muon cho don ve da bi huy
    if (currentBooking.status === 'CANCELLED') {
        // Ghi nhan ket qua tai chinh de doi soat, khong cap lai ve da huy
        const financialStatus = verifyResult.isSuccess ? 'SUCCESS' : 'FAILED';
        let txnRecord = null;
        try {
            txnRecord = await recordPaymentTransaction({
                attemptId,
                bookingId,
                userId: currentBooking.userId,
                amount: currentBooking.totalAmount,
                queryParams,
                status: financialStatus,
                ticketSynced: verifyResult.isSuccess ? false : true,
                syncRetryCount: verifyResult.isSuccess ? 999 : 0,
                lastSyncError: verifyResult.isSuccess ? 'BOOKING_ALREADY_CANCELLED_REQUIRES_MANUAL_REFUND' : null,
            });
        } catch (dbErr) {
            console.error('[RETURN CANCELLED BOOKING DB ERROR]', dbErr.message);
            return {
                status: 500,
                data: {
                    success: false,
                    isVerified: true,
                    isSuccess: verifyResult.isSuccess,
                    financialStatus,
                    error: 'Lỗi cơ sở dữ liệu khi ghi nhận giao dịch của đơn đã hủy: ' + dbErr.message,
                },
            };
        }

        return {
            status: 400,
            data: {
                success: false,
                isVerified: true,
                isSuccess: verifyResult.isSuccess,
                financialStatus,
                transactionId: txnRecord ? txnRecord.id : null,
                error: verifyResult.isSuccess
                    ? 'Đơn vé đã bị hủy trước đó do quá hạn. Giao dịch thanh toán đã được ghi nhận thành công nhưng không thể cấp lại vé. Vui lòng liên hệ hỗ trợ khách hàng để được hoàn tiền.'
                    : 'Đơn vé đã bị hủy trước đó. Giao dịch thanh toán thất bại.',
                booking: currentBooking,
            },
        };
    }

    if (verifyResult.isSuccess) {
        // Giao dich thanh cong
        const paymentTime = new Date().toISOString();

        // Luu ban ghi thanh toan SUCCESS vao DB
        let txnRecord = null;
        try {
            txnRecord = await recordPaymentTransaction({
                attemptId,
                bookingId,
                userId: currentBooking.userId,
                amount: currentBooking.totalAmount,
                queryParams,
                status: 'SUCCESS',
                ticketSynced: false,
            });
        } catch (dbErr) {
            if (dbErr.code === 'TRANSACTION_OWNERSHIP_MISMATCH' ||
                dbErr.code === 'TRANSACTION_AMOUNT_MISMATCH' ||
                dbErr.code === 'ATTEMPT_TRANSACTION_MISMATCH') {
                console.warn(`[PAYMENT OWNERSHIP MISMATCH] ${dbErr.message}`);
                return {
                    status: 400,
                    data: {
                        success: false,
                        isVerified: true,
                        isSuccess: false,
                        error: dbErr.message,
                    },
                };
            }
            console.error('[PAYMENT TXN RECORD ERROR]', dbErr.message);
            return {
                status: 500,
                data: {
                    success: false,
                    isVerified: true,
                    isSuccess: false,
                    error: 'Lỗi cơ sở dữ liệu khi lưu thông tin giao dịch thanh toán: ' + dbErr.message,
                },
            };
        }

        // Neu attempt da gan voi ma giao dich khac thi chuyen doi soat thu cong
        if (txnRecord.isDifferentTransactionOnBoundAttempt) {
            console.warn(`[BOUND ATTEMPT CONFLICT] Đơn vé ${bookingId}: Lượt thanh toán ${attemptId} đã gán transaction khác. Lưu bản ghi đối soát thủ công ${txnRecord.id}. Không cấp thêm vé.`);
            return {
                status: 200,
                data: {
                    success: false,
                    isVerified: true,
                    isSuccess: true,
                    financialStatus: 'SUCCESS',
                    requiresManualReview: true,
                    ticketSynced: false,
                    transactionId: txnRecord.id,
                    booking: currentBooking,
                    message: 'Đã ghi nhận thêm một khoản thanh toán cho lượt thanh toán đã ràng buộc giao dịch khác. Cần đối soát và xử lý hoàn tiền thủ công.',
                },
            };
        }

        const txnRecordId = txnRecord.id;

        // Dong bo ket qua thanh toan sang Ticket Service
        const confirmRes = await ticketClient.confirmPayment(bookingId, {
            bookingId,
            paymentTransactionNo: queryParams.vnp_TransactionNo,
            paymentBankCode: queryParams.vnp_BankCode,
            totalAmount: Number(currentBooking.totalAmount),
            paymentTime,
            paymentStatus: 'PAID',
            bookingStatus: 'CONFIRMED',
            idempotencyKey: `IDEMP_${bookingId}_${queryParams.vnp_TransactionNo}`,
        });

        let updatedBooking = currentBooking;
        let isFullySynced = false;
        let responseMessage = 'Thanh toán vé xem phim thành công!';

        if (confirmRes.success) {
            isFullySynced = true;
            updatedBooking = confirmRes.booking || {
                ...currentBooking,
                status: 'CONFIRMED',
                paymentStatus: 'PAID',
                paymentTransactionNo: queryParams.vnp_TransactionNo,
                paymentBankCode: queryParams.vnp_BankCode,
                paymentTime,
            };
            // Danh dau da dong bo thanh cong
            if (txnRecordId) {
                await markTicketSynced(txnRecordId, true);
            }
        } else {
            if (confirmRes.isCancelled) {
                console.warn(`[RETURN CONFIRM CANCELLED] Đơn vé ${bookingId} đã bị hủy ở Ticket Service. Không thể cấp vé.`);
                if (txnRecordId) {
                    await pool.query(
                        'UPDATE payment_transactions SET sync_retry_count = 999, last_sync_error = ? WHERE id = ?',
                        ['BOOKING_ALREADY_CANCELLED_REQUIRES_MANUAL_REFUND', txnRecordId]
                    );
                }
                return {
                    status: 400,
                    data: {
                        success: false,
                        isVerified: true,
                        isSuccess: true,
                        financialStatus: 'SUCCESS',
                        error: 'Đơn vé đã bị hủy trong quá trình xử lý. Thanh toán đã ghi nhận thành công, vui lòng liên hệ CSKH để được hoàn tiền.',
                        booking: currentBooking,
                    },
                };
            }
            // Khi Ticket Service khong phan hoi, giu trang thai cho va thu dong bo lai
            responseMessage = 'Thanh toán đã được ghi nhận thành công. Đang đồng bộ xác nhận vé với hệ thống đặt vé.';
            console.warn(`[PAYMENT SYNC PENDING] Ticket service unavailable for booking ${bookingId}. Error: ${confirmRes.error}`);
            triggerAsyncRetry(txnRecordId, bookingId, queryParams, currentBooking);
        }

        return {
            status: 200,
            data: {
                success: true,
                isVerified: true,
                isSuccess: true,
                ticketSynced: isFullySynced,
                message: responseMessage,
                booking: updatedBooking,
                transaction: {
                    transactionNo: queryParams.vnp_TransactionNo,
                    bankCode: queryParams.vnp_BankCode,
                    amount: Number(currentBooking.totalAmount),
                    payDate: queryParams.vnp_PayDate,
                    orderInfo: queryParams.vnp_OrderInfo,
                },
            },
        };
    } else if (verifyResult.isFinalFailure) {
        // Giao dich that bai hoac nguoi dung huy
        if (currentBooking.paymentStatus === 'PAID' || currentBooking.status === 'CONFIRMED') {
            return {
                status: 200,
                data: {
                    success: true,
                    isVerified: true,
                    isSuccess: true,
                    message: 'Đơn vé đã được thanh toán thành công (PAID). Bỏ qua callback thất bại đến muộn.',
                    booking: currentBooking,
                },
            };
        }

        // Luu ban ghi FAILED vao DB
        let txnRecord = null;
        try {
            txnRecord = await recordPaymentTransaction({
                attemptId,
                bookingId,
                userId: currentBooking.userId,
                amount: currentBooking.totalAmount,
                queryParams,
                status: 'FAILED',
                ticketSynced: false,
            });
        } catch (dbErr) {
            if (dbErr.code === 'TRANSACTION_OWNERSHIP_MISMATCH' ||
                dbErr.code === 'TRANSACTION_AMOUNT_MISMATCH' ||
                dbErr.code === 'ATTEMPT_TRANSACTION_MISMATCH') {
                console.warn(`[PAYMENT FAILED OWNERSHIP MISMATCH] ${dbErr.message}`);
                return {
                    status: 400,
                    data: {
                        success: false,
                        isVerified: true,
                        isSuccess: false,
                        error: dbErr.message,
                    },
                };
            }
            // Khong huy booking neu luu giao dich FAILED vao DB that bai
            console.error('[PAYMENT FAILED RECORD ERROR]', dbErr.message);
            return {
                status: 500,
                data: {
                    success: false,
                    isVerified: true,
                    isSuccess: false,
                    error: 'Lỗi cơ sở dữ liệu khi lưu thông tin giao dịch thất bại: ' + dbErr.message,
                },
            };
        }

        // Khong huy ve neu giao dich nay da duoc ghi nhan SUCCESS truoc do
        if (txnRecord.isTerminalSuccess || txnRecord.status === 'SUCCESS') {
            console.warn(`[TERMINAL SUCCESS SHIELD] Đơn vé ${bookingId} giao dịch này đã là SUCCESS (txn: ${txnRecord.id}). Chặn hủy đơn vé từ Return FAILED.`);
            return {
                status: 200,
                data: {
                    success: false,
                    isVerified: true,
                    isSuccess: false,
                    isTerminalSuccess: true,
                    message: 'Giao dịch đã được ghi nhận thành công trước đó.',
                    bookingId,
                    booking: currentBooking,
                },
            };
        }

        if (txnRecord.isDifferentTransactionOnBoundAttempt) {
            console.warn(`[BOUND ATTEMPT CONFLICT SHIELD] Đơn vé ${bookingId} ghi nhận giao dịch VNPay khác (${queryParams.vnp_TransactionNo}) trên cùng attempt. Giữ nguyên trạng thái vé, chuyển soát vé thủ công.`);
            return {
                status: 200,
                data: {
                    success: false,
                    isVerified: true,
                    isSuccess: false,
                    requiresManualReview: true,
                    isDifferentTransactionOnBoundAttempt: true,
                    message: 'Giao dịch mới trên lượt thanh toán cũ cần đối soát thủ công.',
                    bookingId,
                    booking: currentBooking,
                },
            };
        }

        const failTxnId = txnRecord.id;

        // Kiem tra don ve co giao dich SUCCESS hoac luot khac dang hoat dong khong
        const [otherAttempts] = await pool.query(
            `SELECT id, status, created_at FROM payment_transactions WHERE booking_id = ? AND id != ?`,
            [bookingId, failTxnId]
        );
        const { hasRecordedSuccess, hasOtherActiveAttempt } = classifyOtherAttempts(otherAttempts);

        // Khong huy don ve neu con luot thanh toan hop le khac
        if (hasRecordedSuccess || hasOtherActiveAttempt) {
            console.warn(`[TERMINAL SUCCESS SHIELD] Đơn vé ${bookingId} có giao dịch SUCCESS hoặc attempt khác đang hoạt động. Chặn hủy đơn vé từ Return FAILED.`);
            if (hasRecordedSuccess && failTxnId) {
                await markTicketSynced(failTxnId, true);
            }
            return {
                status: 200,
                data: {
                    success: false,
                    isVerified: true,
                    isSuccess: false,
                    isTerminalSuccess: hasRecordedSuccess,
                    ticketSynced: hasRecordedSuccess,
                    message: hasRecordedSuccess
                        ? 'Đơn vé đã có giao dịch thành công khác.'
                        : 'Đơn vé còn lượt thanh toán khác đang hoạt động.',
                    bookingId,
                    booking: currentBooking,
                },
            };
        }

        // Gui yeu cau huy don va giai phong ghe sang Ticket Service
        const cancelRes = await ticketClient.confirmPayment(bookingId, {
            bookingId,
            paymentStatus: 'FAILED',
            bookingStatus: 'CANCELLED',
            paymentTime: new Date().toISOString(),
        });

        const isSynced = !!(cancelRes.success && failTxnId);
        if (isSynced) {
            await markTicketSynced(failTxnId, true);
        } else {
            console.warn(`[PAYMENT FAILED SYNC PENDING] Ticket service unavailable to cancel booking ${bookingId}`);
        }

        return {
            status: 200,
            data: {
                success: false,
                isVerified: true,
                isSuccess: false,
                ticketSynced: isSynced,
                error: verifyResult.message || 'Giao dịch thanh toán không thành công hoặc đã bị hủy.',
                bookingId,
                movieId: currentBooking.movieId,
                movieTitle: currentBooking.movieTitle,
                booking: {
                    ...currentBooking,
                    status: cancelRes.success ? 'CANCELLED' : currentBooking.status,
                    paymentStatus: cancelRes.success ? 'FAILED' : currentBooking.paymentStatus,
                },
                responseCode: queryParams.vnp_ResponseCode,
            },
        };
    } else {
        // Giao dich dang cho xu ly, khong huy ve
        return {
            status: 200,
            data: {
                success: false,
                isVerified: true,
                isSuccess: false,
                error: verifyResult.message || 'Giao dịch chưa hoàn tất hoặc đang được ngân hàng đối soát.',
                bookingId,
                booking: currentBooking,
                responseCode: queryParams.vnp_ResponseCode,
            },
        };
    }
}

// Xu ly webhook IPN tu may chu VNPay
async function processPaymentIpn(queryParams) {
    const rawTxnRef = queryParams.vnp_TxnRef;
    if (!rawTxnRef) {
        return { status: 200, data: { RspCode: '01', Message: 'Order not found' } };
    }

    // Kiem tra chu ky
    const verifyResult = verifyReturnUrl(queryParams);
    if (!verifyResult.isVerified) {
        console.warn('[VNPAY IPN SECURITY ALERT] Chữ ký không hợp lệ từ IPN');
        return { status: 200, data: { RspCode: '97', Message: 'Invalid Checksum' } };
    }

    // Phan giai luot thanh toan va bookingId
    let resolved;
    try {
        resolved = await resolveAttemptAndBooking(rawTxnRef);
    } catch (err) {
        console.error('[IPN RESOLVE ATTEMPT ERROR]', err.message);
        return { status: 200, data: { RspCode: '99', Message: 'Database error resolving transaction attempt' } };
    }

    const bookingId = resolved.bookingId;
    const attemptId = resolved.attemptId;
    if (resolved.error === 'UNKNOWN_ATTEMPT_ID' || !bookingId) {
        return { status: 200, data: { RspCode: '01', Message: 'Order not found' } };
    }

    // Lay thong tin booking tu Ticket Service, fallback DB cuc bo neu loi mang
    let currentBooking = null;
    const bookingRes = await ticketClient.getBooking(bookingId);
    if (bookingRes.success) {
        currentBooking = bookingRes.booking;
    } else if (bookingRes.isNetworkError) {
        const [localTxns] = await pool.query(
            'SELECT * FROM payment_transactions WHERE booking_id = ? ORDER BY created_at DESC LIMIT 1',
            [bookingId]
        );
        if (localTxns.length > 0) {
            currentBooking = {
                id: localTxns[0].booking_id,
                userId: localTxns[0].user_id,
                totalAmount: Number(localTxns[0].amount),
                status: 'PENDING_PAYMENT',
                paymentStatus: 'UNPAID',
            };
        } else {
            return { status: 200, data: { RspCode: '99', Message: 'Ticket Service temporarily unavailable' } };
        }
    } else {
        return { status: 200, data: { RspCode: '01', Message: 'Order not found' } };
    }

    // Doi soat so tien
    const expectedVnpAmount = String(Math.round(Number(currentBooking.totalAmount)) * 100);
    if (String(queryParams.vnp_Amount) !== expectedVnpAmount) {
        return { status: 200, data: { RspCode: '04', Message: 'Invalid amount' } };
    }

    // Xu ly truong hop don ve da thanh toan truoc do
    if (currentBooking.paymentStatus === 'PAID') {
        if (verifyResult.isSuccess) {
            try {
                await persistSuccessForPaidBooking(
                    currentBooking,
                    queryParams,
                    attemptId
                );
            } catch (err) {
                console.error('[PAID IPN LEDGER ERROR]', err.message);

                return {
                    status: 200,
                    data: {
                        RspCode: (err.code === 'MISSING_VNP_TRANSACTION_NO' ||
                            err.code === 'TRANSACTION_OWNERSHIP_MISMATCH' ||
                            err.code === 'ATTEMPT_TRANSACTION_MISMATCH')
                            ? '01'
                            : err.code === 'TRANSACTION_AMOUNT_MISMATCH'
                                ? '04'
                                : '99',
                        Message: 'Cannot record verified payment: ' + err.message,
                    },
                };
            }
        }

        return {
            status: 200,
            data: {
                RspCode: '02',
                Message: 'Order already confirmed',
            },
        };
    }

    if (currentBooking.status === 'CANCELLED') {
        const financialStatus = verifyResult.isSuccess ? 'SUCCESS' : 'FAILED';
        try {
            await recordPaymentTransaction({
                attemptId,
                bookingId,
                userId: currentBooking.userId,
                amount: currentBooking.totalAmount,
                queryParams,
                status: financialStatus,
                ticketSynced: verifyResult.isSuccess ? false : true,
                syncRetryCount: verifyResult.isSuccess ? 999 : 0,
                lastSyncError: verifyResult.isSuccess ? 'BOOKING_ALREADY_CANCELLED_REQUIRES_MANUAL_REFUND' : null,
            });
        } catch (dbErr) {
            console.error('[IPN CANCELLED BOOKING DB ERROR]', dbErr.message);
            return { status: 200, data: { RspCode: '99', Message: 'Database error on recording cancelled booking payment' } };
        }
        return { status: 200, data: { RspCode: '02', Message: 'Order already cancelled' } };
    }

    if (verifyResult.isSuccess) {
        let txnRecord = null;
        try {
            txnRecord = await recordPaymentTransaction({
                attemptId,
                bookingId,
                userId: currentBooking.userId,
                amount: currentBooking.totalAmount,
                queryParams,
                status: 'SUCCESS',
                ticketSynced: false,
            });
        } catch (dbErr) {
            if (dbErr.code === 'ER_DUP_ENTRY') {
                return { status: 200, data: { RspCode: '02', Message: 'Transaction number already used' } };
            }
            if (dbErr.code === 'TRANSACTION_AMOUNT_MISMATCH') {
                return { status: 200, data: { RspCode: '04', Message: 'Invalid amount' } };
            }
            if (dbErr.code === 'TRANSACTION_OWNERSHIP_MISMATCH' ||
                dbErr.code === 'ATTEMPT_TRANSACTION_MISMATCH') {
                console.warn(`[IPN OWNERSHIP MISMATCH] ${dbErr.message}`);
                return { status: 200, data: { RspCode: '01', Message: 'Transaction ownership mismatch' } };
            }
            // Loi DB khi luu giao dich thi khong xac nhan ve
            console.error('[VNPAY IPN DB ERROR] Không thể lưu giao dịch thanh toán:', dbErr.message);
            return { status: 200, data: { RspCode: '99', Message: 'Database error: không thể lưu dữ liệu thanh toán' } };
        }

        // Neu attempt da gan ma giao dich khac thi khong cap them ve
        if (txnRecord.isDifferentTransactionOnBoundAttempt) {
            console.warn(`[IPN BOUND ATTEMPT CONFLICT] Đơn vé ${bookingId}: Lượt thanh toán ${attemptId} đã gán transaction khác. Không cấp thêm vé.`);
            return {
                status: 200,
                data: {
                    RspCode: '02',
                    Message: 'Order already confirmed or attempt already bound to different transaction',
                },
            };
        }

        const txnRecordId = txnRecord.id;

        const confirmRes = await ticketClient.confirmPayment(bookingId, {
            bookingId,
            paymentTransactionNo: queryParams.vnp_TransactionNo,
            paymentBankCode: queryParams.vnp_BankCode,
            totalAmount: Number(currentBooking.totalAmount),
            paymentTime: new Date().toISOString(),
            paymentStatus: 'PAID',
            bookingStatus: 'CONFIRMED',
            idempotencyKey: `IDEMP_IPN_${bookingId}_${queryParams.vnp_TransactionNo}`,
        });

        if (confirmRes.success && txnRecordId) {
            await markTicketSynced(txnRecordId, true);
        } else if (!confirmRes.success) {
            if (confirmRes.isCancelled) {
                console.warn(`[IPN CONFIRM CANCELLED] Đơn vé ${bookingId} đã bị hủy ở Ticket Service. Không retry.`);
                if (txnRecordId) {
                    await pool.query(
                        'UPDATE payment_transactions SET sync_retry_count = 999, last_sync_error = ? WHERE id = ?',
                        ['BOOKING_ALREADY_CANCELLED_REQUIRES_MANUAL_REFUND', txnRecordId]
                    );
                }
                return { status: 200, data: { RspCode: '02', Message: 'Order already cancelled' } };
            }
            triggerAsyncRetry(txnRecordId, bookingId, queryParams, currentBooking);
        }

        return { status: 200, data: { RspCode: '00', Message: 'Confirm Success' } };
    } else if (verifyResult.isFinalFailure) {
        if (currentBooking.paymentStatus === 'PAID' || currentBooking.status === 'CONFIRMED') {
            return { status: 200, data: { RspCode: '02', Message: 'Order already confirmed' } };
        }

        let txnRecord = null;
        try {
            txnRecord = await recordPaymentTransaction({
                attemptId,
                bookingId,
                userId: currentBooking.userId,
                amount: currentBooking.totalAmount,
                queryParams,
                status: 'FAILED',
                ticketSynced: false,
            });
        } catch (dbErr) {
            if (dbErr.code === 'TRANSACTION_AMOUNT_MISMATCH') {
                return { status: 200, data: { RspCode: '04', Message: 'Invalid amount' } };
            }
            if (dbErr.code === 'TRANSACTION_OWNERSHIP_MISMATCH' ||
                dbErr.code === 'ATTEMPT_TRANSACTION_MISMATCH') {
                return { status: 200, data: { RspCode: '01', Message: 'Transaction ownership mismatch' } };
            }
            console.error('[VNPAY IPN FAILED DB ERROR]', dbErr.message);
            return { status: 200, data: { RspCode: '99', Message: 'Database error on recording failure' } };
        }

        // Khong huy ve neu giao dich nay da duoc ghi nhan SUCCESS truoc do
        if (txnRecord.isTerminalSuccess || txnRecord.status === 'SUCCESS') {
            console.warn(`[IPN TERMINAL SUCCESS SHIELD] Đơn vé ${bookingId} giao dịch này đã là SUCCESS. Chặn hủy đơn vé từ IPN FAILED.`);
            return { status: 200, data: { RspCode: '02', Message: 'Order already confirmed' } };
        }

        if (txnRecord.isDifferentTransactionOnBoundAttempt) {
            console.warn(`[IPN BOUND ATTEMPT CONFLICT SHIELD] Đơn vé ${bookingId} ghi nhận giao dịch VNPay khác (${queryParams.vnp_TransactionNo}) trên cùng attempt. Giữ nguyên trạng thái vé.`);
            return { status: 200, data: { RspCode: '02', Message: 'Order already processed' } };
        }

        const failTxnId = txnRecord.id;

        // Kiem tra lai DB xem don ve co luot SUCCESS hoac dang hoat dong khong
        const [otherAttempts] = await pool.query(
            `SELECT id, status, created_at FROM payment_transactions WHERE booking_id = ? AND id != ?`,
            [bookingId, failTxnId]
        );
        const { hasRecordedSuccess, hasOtherActiveAttempt } = classifyOtherAttempts(otherAttempts);

        if (hasRecordedSuccess || hasOtherActiveAttempt) {
            console.warn(`[IPN TERMINAL SUCCESS SHIELD] Đơn vé ${bookingId} có giao dịch SUCCESS hoặc attempt khác đang hoạt động. Chặn hủy đơn vé từ IPN FAILED.`);
            if (hasRecordedSuccess && failTxnId) {
                await markTicketSynced(failTxnId, true);
            }
            return {
                status: 200,
                data: {
                    RspCode: '02',
                    Message: hasRecordedSuccess
                        ? 'Booking has another successful payment'
                        : 'Booking has another active payment attempt',
                },
            };
        }

        const cancelRes = await ticketClient.confirmPayment(bookingId, {
            bookingId,
            paymentStatus: 'FAILED',
            bookingStatus: 'CANCELLED',
            paymentTime: new Date().toISOString(),
        });

        if (cancelRes.success && failTxnId) {
            await markTicketSynced(failTxnId, true);
        } else {
            console.warn(`[PAYMENT FAILED SYNC PENDING] Ticket service unavailable to cancel booking ${bookingId}`);
        }

        return { status: 200, data: { RspCode: '00', Message: 'Confirm Success' } };
    } else {
        return { status: 200, data: { RspCode: '00', Message: 'Order pending or in-process' } };
    }
}

// Cac ham thao tac DB giao dich

// Kiem tra ban ghi trung co phai ban ghi doi soat thu cong do xung dot attempt khong
async function findBoundAttemptManualDuplicate(row, { attemptId, bookingId, amount, vnpTxnNo }) {
    if (!row || !attemptId || row.id === attemptId) {
        return null;
    }

    if (String(row.booking_id) !== String(bookingId)) {
        const mismatchErr = new Error(`Mã giao dịch VNPay ${vnpTxnNo} đã thuộc về đơn khác: ${row.booking_id}`);
        mismatchErr.code = 'TRANSACTION_OWNERSHIP_MISMATCH';
        throw mismatchErr;
    }

    if (Math.round(Number(row.amount)) !== Math.round(Number(amount))) {
        const mismatchErr = new Error(`Số tiền giao dịch ${amount} không khớp với số tiền đã ghi nhận ${row.amount}`);
        mismatchErr.code = 'TRANSACTION_AMOUNT_MISMATCH';
        throw mismatchErr;
    }

    let storedParams = {};
    try {
        storedParams = typeof row.raw_vnpay_params === 'string'
            ? JSON.parse(row.raw_vnpay_params)
            : (row.raw_vnpay_params || {});
    } catch (parseErr) {
        storedParams = {};
    }

    const matchesAttempt = storedParams.vnp_TxnRef === attemptId;
    const matchesTxnNo = storedParams.vnp_TransactionNo === vnpTxnNo;
    const isManualRefundRow =
        Number(row.sync_retry_count) === 999 &&
        row.last_sync_error === 'ATTEMPT_ALREADY_BOUND_TO_DIFFERENT_TRANSACTION_MANUAL_REFUND';

    if (!matchesAttempt || !matchesTxnNo || !isManualRefundRow) {
        return null;
    }

    const [originRows] = await pool.query(
        `SELECT id, payment_transaction_no FROM payment_transactions WHERE id = ? LIMIT 1`,
        [attemptId]
    );
    const origin = originRows[0] || null;
    const originHasDifferentTxn = !!(origin && origin.payment_transaction_no && origin.payment_transaction_no !== vnpTxnNo);

    if (!originHasDifferentTxn) {
        return null;
    }

    return {
        id: row.id,
        status: row.status,
        isTerminalSuccess: row.status === 'SUCCESS',
        ticketSynced: row.ticket_synced === 1,
        isDifferentTransactionOnBoundAttempt: true,
    };
}

// Dong bo trang thai ban ghi doi soat thu cong, bao ve trang thai SUCCESS
async function syncBoundAttemptManualDuplicate(manualDuplicate, { bookingId, vnpTxnNo, status, queryParams }) {
    if (!manualDuplicate) return null;

    const isIncomingSuccess = status === 'SUCCESS' &&
        queryParams &&
        (queryParams.vnp_ResponseCode === '00' || queryParams.vnp_ResponseCode === 0) &&
        (queryParams.vnp_TransactionStatus === '00' || queryParams.vnp_TransactionStatus === 0 || !queryParams.vnp_TransactionStatus);

    // Giu nguyen SUCCESS neu ban ghi da thanh cong
    if (manualDuplicate.status === 'SUCCESS') {
        return {
            id: manualDuplicate.id,
            status: 'SUCCESS',
            isTerminalSuccess: true,
            ticketSynced: manualDuplicate.ticketSynced !== undefined ? manualDuplicate.ticketSynced : (manualDuplicate.ticket_synced === 1),
            isDifferentTransactionOnBoundAttempt: true,
        };
    }

    // Bo qua neu ca ban ghi va callback deu la FAILED
    if (manualDuplicate.status === 'FAILED' && !isIncomingSuccess) {
        return {
            id: manualDuplicate.id,
            status: 'FAILED',
            isTerminalSuccess: false,
            ticketSynced: manualDuplicate.ticketSynced !== undefined ? manualDuplicate.ticketSynced : (manualDuplicate.ticket_synced === 1),
            isDifferentTransactionOnBoundAttempt: true,
        };
    }

    // Cap nhat atomic tu FAILED sang SUCCESS khi nhan callback hop le
    if (manualDuplicate.status === 'FAILED' && isIncomingSuccess) {
        await pool.query(
            `UPDATE payment_transactions
             SET response_code = ?,
                 transaction_status = ?,
                 raw_vnpay_params = ?,
                 ticket_synced = FALSE,
                 status = 'SUCCESS',
                 updated_at = NOW()
             WHERE id = ?
               AND booking_id = ?
               AND payment_transaction_no = ?
               AND status = 'FAILED'
               AND sync_retry_count = 999
               AND last_sync_error = 'ATTEMPT_ALREADY_BOUND_TO_DIFFERENT_TRANSACTION_MANUAL_REFUND'`,
            [
                queryParams.vnp_ResponseCode || '00',
                queryParams.vnp_TransactionStatus || '00',
                JSON.stringify(queryParams),
                manualDuplicate.id,
                bookingId,
                vnpTxnNo,
            ]
        );

        // Doc lai ban ghi tu DB de xac nhan ket qua cap nhat
        const [freshRows] = await pool.query(
            `SELECT id, status, ticket_synced, response_code, transaction_status
             FROM payment_transactions
             WHERE id = ? AND booking_id = ? AND payment_transaction_no = ?
             LIMIT 1`,
            [manualDuplicate.id, bookingId, vnpTxnNo]
        );

        const freshRow = freshRows[0] || null;
        if (!freshRow || freshRow.status !== 'SUCCESS') {
            const err = new Error(`Không thể cập nhật trạng thái SUCCESS cho giao dịch đối soát ${vnpTxnNo}`);
            err.code = 'MANUAL_REVIEW_UPDATE_FAILED';
            throw err;
        }

        return {
            id: freshRow.id,
            status: freshRow.status,
            isTerminalSuccess: true,
            ticketSynced: freshRow.ticket_synced === 1,
            isDifferentTransactionOnBoundAttempt: true,
        };
    }

    return {
        id: manualDuplicate.id,
        status: manualDuplicate.status,
        isTerminalSuccess: manualDuplicate.status === 'SUCCESS',
        ticketSynced: manualDuplicate.ticketSynced !== undefined ? manualDuplicate.ticketSynced : (manualDuplicate.ticket_synced === 1),
        isDifferentTransactionOnBoundAttempt: true,
    };
}

function normalizeVnpTransactionNo(rawTxnNo) {
    if (rawTxnNo === undefined || rawTxnNo === null) return null;
    const trimmed = String(rawTxnNo).trim();
    if (!trimmed || trimmed === '0') return null;
    return trimmed;
}

async function recordPaymentTransaction({
    attemptId = null,
    bookingId,
    userId,
    amount,
    queryParams,
    status,
    ticketSynced,
    syncRetryCount = null,
    lastSyncError = null,
}) {
    const vnpTxnNo = normalizeVnpTransactionNo(queryParams.vnp_TransactionNo);

    // Kiem tra giao dich da ton tai theo payment_transaction_no chua
    if (vnpTxnNo) {
        const [existing] = await pool.query(
            `SELECT id, booking_id, amount, ticket_synced, status, response_code, transaction_status, raw_vnpay_params, sync_retry_count, last_sync_error
             FROM payment_transactions
             WHERE payment_transaction_no = ?
             LIMIT 1`,
            [vnpTxnNo]
        );

        if (existing.length > 0) {
            const existingRow = existing[0];

            // Kiem tra quyen so huu don ve va so tien
            if (existingRow.booking_id !== bookingId) {
                const err = new Error(`Mã giao dịch VNPay ${vnpTxnNo} đã thuộc về đơn vé ${existingRow.booking_id}, không thể ghi đè cho đơn vé ${bookingId}`);
                err.code = 'TRANSACTION_OWNERSHIP_MISMATCH';
                throw err;
            }

            if (Math.round(Number(existingRow.amount)) !== Math.round(Number(amount))) {
                const err = new Error(`Số tiền giao dịch ${amount} không khớp với số tiền đã ghi nhận ${existingRow.amount} của mã giao dịch ${vnpTxnNo}`);
                err.code = 'TRANSACTION_AMOUNT_MISMATCH';
                throw err;
            }

            // Xu ly truong hop trung ma giao dich nhung khac attempt trong cung booking
            if (attemptId && existingRow.id !== attemptId) {
                const manualDup = await findBoundAttemptManualDuplicate(existingRow, {
                    attemptId,
                    bookingId,
                    amount,
                    vnpTxnNo,
                });
                if (manualDup) {
                    return await syncBoundAttemptManualDuplicate(manualDup, {
                        bookingId,
                        vnpTxnNo,
                        status,
                        queryParams,
                    });
                }
                const err = new Error(`Mã giao dịch VNPay ${vnpTxnNo} đã được gán cho attempt ${existingRow.id}, không thể gán cho attempt ${attemptId}`);
                err.code = 'ATTEMPT_TRANSACTION_MISMATCH';
                throw err;
            }

            // Cap nhat co dieu kien de khong ghi de trang thai SUCCESS, dat cot status o cuoi
            await pool.query(
                `UPDATE payment_transactions
                 SET response_code = CASE WHEN status = 'SUCCESS' THEN response_code ELSE ? END,
                     transaction_status = CASE WHEN status = 'SUCCESS' THEN transaction_status ELSE ? END,
                     raw_vnpay_params = CASE WHEN status = 'SUCCESS' THEN raw_vnpay_params ELSE ? END,
                     ticket_synced = CASE WHEN ticket_synced = 1 THEN 1 ELSE ? END,
                     sync_retry_count = CASE WHEN status = 'SUCCESS' AND ? = 'FAILED' THEN sync_retry_count ELSE COALESCE(?, sync_retry_count) END,
                     last_sync_error = CASE WHEN status = 'SUCCESS' AND ? = 'FAILED' THEN last_sync_error ELSE COALESCE(?, last_sync_error) END,
                     status = CASE WHEN status = 'SUCCESS' THEN 'SUCCESS' ELSE ? END,
                     updated_at = NOW()
                 WHERE id = ?`,
                [
                    queryParams.vnp_ResponseCode || null,
                    queryParams.vnp_TransactionStatus || null,
                    JSON.stringify(queryParams),
                    ticketSynced ? 1 : 0,
                    status,
                    syncRetryCount !== undefined ? syncRetryCount : null,
                    status,
                    lastSyncError !== undefined ? lastSyncError : null,
                    status,
                    existingRow.id,
                ]
            );

            const [finalRows] = await pool.query(
                'SELECT id, status, ticket_synced FROM payment_transactions WHERE id = ?',
                [existingRow.id]
            );

            const finalRow = finalRows[0] || existingRow;
            return {
                id: finalRow.id,
                status: finalRow.status,
                isTerminalSuccess: finalRow.status === 'SUCCESS',
                ticketSynced: finalRow.ticket_synced === 1,
            };
        }
    }

    // Cap nhat ban ghi attempt neu co; callback cu khong co attemptId se chen ban ghi moi
    let targetAttemptId = attemptId;

    if (targetAttemptId) {
        const [targetRows] = await pool.query(
            `SELECT id, booking_id, amount, status, ticket_synced, payment_transaction_no
             FROM payment_transactions
             WHERE id = ?
             LIMIT 1`,
            [targetAttemptId]
        );

        if (targetRows.length > 0) {
            const targetRow = targetRows[0];
            if (targetRow.booking_id !== bookingId) {
                const err = new Error(`Lượt thanh toán ${targetAttemptId} đã thuộc về đơn vé ${targetRow.booking_id}, không thể ghi đè cho đơn vé ${bookingId}`);
                err.code = 'TRANSACTION_OWNERSHIP_MISMATCH';
                throw err;
            }

            if (Math.round(Number(targetRow.amount)) !== Math.round(Number(amount))) {
                const err = new Error(`Số tiền giao dịch ${amount} không khớp với số tiền đã ghi nhận ${targetRow.amount} của lượt thanh toán ${targetAttemptId}`);
                err.code = 'TRANSACTION_AMOUNT_MISMATCH';
                throw err;
            }

            // Chi cap nhat neu attempt chua gan ma giao dich khac
            try {
                const [updateResult] = await pool.query(
                    `UPDATE payment_transactions
                     SET payment_transaction_no = COALESCE(payment_transaction_no, ?),
                         payment_bank_code = COALESCE(?, payment_bank_code),
                         pay_date = COALESCE(?, pay_date),
                         order_info = COALESCE(?, order_info),
                         response_code = CASE WHEN status = 'SUCCESS' THEN response_code ELSE ? END,
                         transaction_status = CASE WHEN status = 'SUCCESS' THEN transaction_status ELSE ? END,
                         raw_vnpay_params = CASE WHEN status = 'SUCCESS' THEN raw_vnpay_params ELSE ? END,
                         ticket_synced = CASE WHEN ticket_synced = 1 THEN 1 ELSE ? END,
                         sync_retry_count = CASE WHEN status = 'SUCCESS' AND ? = 'FAILED' THEN sync_retry_count ELSE COALESCE(?, sync_retry_count) END,
                         last_sync_error = CASE WHEN status = 'SUCCESS' AND ? = 'FAILED' THEN last_sync_error ELSE COALESCE(?, last_sync_error) END,
                         status = CASE WHEN status = 'SUCCESS' THEN 'SUCCESS' ELSE ? END,
                         updated_at = NOW()
                     WHERE id = ?
                       AND booking_id = ?
                       AND (payment_transaction_no IS NULL OR payment_transaction_no = ?)`,
                    [
                        vnpTxnNo,
                        queryParams.vnp_BankCode || null,
                        queryParams.vnp_PayDate || null,
                        queryParams.vnp_OrderInfo || null,
                        queryParams.vnp_ResponseCode || null,
                        queryParams.vnp_TransactionStatus || null,
                        JSON.stringify(queryParams),
                        ticketSynced ? 1 : 0,
                        status,
                        syncRetryCount !== undefined && syncRetryCount !== null ? syncRetryCount : null,
                        status,
                        lastSyncError !== undefined && lastSyncError !== null ? lastSyncError : null,
                        status,
                        targetAttemptId,
                        bookingId,
                        vnpTxnNo,
                    ]
                );

                if (updateResult.affectedRows === 0) {
                    const [freshRows] = await pool.query(
                        `SELECT id, booking_id, amount, status, ticket_synced, payment_transaction_no
                         FROM payment_transactions
                         WHERE id = ?
                         LIMIT 1`,
                        [targetAttemptId]
                    );

                    if (freshRows.length > 0) {
                        const freshRow = freshRows[0];
                        if (freshRow.payment_transaction_no && freshRow.payment_transaction_no !== vnpTxnNo) {
                            // Attempt da gan giao dich khac, luu rieng ban ghi moi de doi soat thu cong
                            const extraTxnId = generateTransactionId();
                            await pool.query(
                                `INSERT INTO payment_transactions
                                 (id, booking_id, user_id, amount, payment_method, payment_transaction_no, payment_bank_code,
                                  pay_date, order_info, status, response_code, transaction_status, raw_vnpay_params, ticket_synced, sync_retry_count, last_sync_error, created_at)
                                 VALUES (?, ?, ?, ?, 'VNPAY', ?, ?, ?, ?, ?, ?, ?, ?, 0, 999, 'ATTEMPT_ALREADY_BOUND_TO_DIFFERENT_TRANSACTION_MANUAL_REFUND', NOW())`,
                                [
                                    extraTxnId,
                                    bookingId,
                                    userId,
                                    amount,
                                    vnpTxnNo,
                                    queryParams.vnp_BankCode || null,
                                    queryParams.vnp_PayDate || null,
                                    queryParams.vnp_OrderInfo || null,
                                    status,
                                    queryParams.vnp_ResponseCode || null,
                                    queryParams.vnp_TransactionStatus || null,
                                    JSON.stringify(queryParams),
                                ]
                            );

                            return {
                                id: extraTxnId,
                                status,
                                isTerminalSuccess: status === 'SUCCESS',
                                ticketSynced: false,
                                isDifferentTransactionOnBoundAttempt: true,
                            };
                        }
                    }
                }

                const [finalRows] = await pool.query(
                    'SELECT id, status, ticket_synced FROM payment_transactions WHERE id = ?',
                    [targetAttemptId]
                );
                const finalRow = finalRows[0] || targetRow;
                return {
                    id: finalRow.id,
                    status: finalRow.status,
                    isTerminalSuccess: finalRow.status === 'SUCCESS',
                    ticketSynced: finalRow.ticket_synced === 1,
                };
            } catch (updateErr) {
                if (updateErr.code === 'ER_DUP_ENTRY' && vnpTxnNo) {
                    const [dupRows] = await pool.query(
                        `SELECT id, booking_id, amount, status, ticket_synced, raw_vnpay_params, sync_retry_count, last_sync_error FROM payment_transactions WHERE payment_transaction_no = ? LIMIT 1`,
                        [vnpTxnNo]
                    );
                    if (dupRows.length > 0) {
                        const dupRow = dupRows[0];
                        if (dupRow.booking_id !== bookingId) {
                            const mismatchErr = new Error(`Mã giao dịch VNPay ${vnpTxnNo} đã thuộc về đơn vé ${dupRow.booking_id}, không thể ghi đè cho đơn vé ${bookingId}`);
                            mismatchErr.code = 'TRANSACTION_OWNERSHIP_MISMATCH';
                            throw mismatchErr;
                        }
                        if (Math.round(Number(dupRow.amount)) !== Math.round(Number(amount))) {
                            const mismatchErr = new Error(`Số tiền giao dịch ${amount} không khớp với số tiền đã ghi nhận ${dupRow.amount}`);
                            mismatchErr.code = 'TRANSACTION_AMOUNT_MISMATCH';
                            throw mismatchErr;
                        }
                        if (targetAttemptId && dupRow.id !== targetAttemptId) {
                            const manualDup = await findBoundAttemptManualDuplicate(dupRow, {
                                attemptId: targetAttemptId,
                                bookingId,
                                amount,
                                vnpTxnNo,
                            });
                            if (manualDup) {
                                return await syncBoundAttemptManualDuplicate(manualDup, {
                                    bookingId,
                                    vnpTxnNo,
                                    status,
                                    queryParams,
                                });
                            }
                            const mismatchErr = new Error(`Mã giao dịch VNPay ${vnpTxnNo} đã được gán cho attempt ${dupRow.id}, không thể gán cho attempt ${targetAttemptId}`);
                            mismatchErr.code = 'ATTEMPT_TRANSACTION_MISMATCH';
                            throw mismatchErr;
                        }
                        return {
                            id: dupRow.id,
                            status: dupRow.status,
                            isTerminalSuccess: dupRow.status === 'SUCCESS',
                            ticketSynced: dupRow.ticket_synced === 1,
                        };
                    }
                }
                throw updateErr;
            }
        }
    }

    // Chen ban ghi giao dich moi
    const txnId = generateTransactionId();
    try {
        await pool.query(
            `INSERT INTO payment_transactions
             (id, booking_id, user_id, amount, payment_method, payment_transaction_no, payment_bank_code,
              pay_date, order_info, status, response_code, transaction_status, raw_vnpay_params, ticket_synced, sync_retry_count, last_sync_error, created_at)
             VALUES (?, ?, ?, ?, 'VNPAY', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
            [
                txnId,
                bookingId,
                userId,
                amount,
                vnpTxnNo,
                queryParams.vnp_BankCode || null,
                queryParams.vnp_PayDate || null,
                queryParams.vnp_OrderInfo || null,
                status,
                queryParams.vnp_ResponseCode || null,
                queryParams.vnp_TransactionStatus || null,
                JSON.stringify(queryParams),
                ticketSynced ? 1 : 0,
                syncRetryCount !== undefined && syncRetryCount !== null ? syncRetryCount : 0,
                lastSyncError || null,
            ]
        );

        return {
            id: txnId,
            status,
            isTerminalSuccess: status === 'SUCCESS',
            ticketSynced: !!ticketSynced,
        };
    } catch (insertErr) {
        if (insertErr.code === 'ER_DUP_ENTRY' && vnpTxnNo) {
            const [concurrentRows] = await pool.query(
                `SELECT id, booking_id, amount, ticket_synced, status, response_code, transaction_status, raw_vnpay_params, sync_retry_count, last_sync_error
                 FROM payment_transactions
                 WHERE payment_transaction_no = ?
                 LIMIT 1`,
                [vnpTxnNo]
            );

            if (concurrentRows.length > 0) {
                const row = concurrentRows[0];
                if (row.booking_id !== bookingId) {
                    const mismatchErr = new Error(`Mã giao dịch VNPay ${vnpTxnNo} đã thuộc về đơn khác: ${row.booking_id}`);
                    mismatchErr.code = 'TRANSACTION_OWNERSHIP_MISMATCH';
                    throw mismatchErr;
                }
                if (Math.round(Number(row.amount)) !== Math.round(Number(amount))) {
                    const mismatchErr = new Error(`Số tiền giao dịch ${amount} không khớp với số tiền đã ghi nhận ${row.amount}`);
                    mismatchErr.code = 'TRANSACTION_AMOUNT_MISMATCH';
                    throw mismatchErr;
                }
                if (attemptId && row.id !== attemptId) {
                    const manualDup = await findBoundAttemptManualDuplicate(row, {
                        attemptId,
                        bookingId,
                        amount,
                        vnpTxnNo,
                    });
                    if (manualDup) {
                        return await syncBoundAttemptManualDuplicate(manualDup, {
                            bookingId,
                            vnpTxnNo,
                            status,
                            queryParams,
                        });
                    }
                    const mismatchErr = new Error(`Mã giao dịch VNPay ${vnpTxnNo} đã được gán cho attempt ${row.id}, không thể gán cho attempt ${attemptId}`);
                    mismatchErr.code = 'ATTEMPT_TRANSACTION_MISMATCH';
                    throw mismatchErr;
                }

                await pool.query(
                    `UPDATE payment_transactions
                     SET response_code = CASE WHEN status = 'SUCCESS' THEN response_code ELSE ? END,
                         transaction_status = CASE WHEN status = 'SUCCESS' THEN transaction_status ELSE ? END,
                         raw_vnpay_params = CASE WHEN status = 'SUCCESS' THEN raw_vnpay_params ELSE ? END,
                         ticket_synced = CASE WHEN ticket_synced = 1 THEN 1 ELSE ? END,
                         sync_retry_count = CASE WHEN status = 'SUCCESS' AND ? = 'FAILED' THEN sync_retry_count ELSE COALESCE(?, sync_retry_count) END,
                         last_sync_error = CASE WHEN status = 'SUCCESS' AND ? = 'FAILED' THEN last_sync_error ELSE COALESCE(?, last_sync_error) END,
                         status = CASE WHEN status = 'SUCCESS' THEN 'SUCCESS' ELSE ? END,
                         updated_at = NOW()
                     WHERE id = ?`,
                    [
                        queryParams.vnp_ResponseCode || null,
                        queryParams.vnp_TransactionStatus || null,
                        JSON.stringify(queryParams),
                        ticketSynced ? 1 : 0,
                        status,
                        syncRetryCount !== undefined ? syncRetryCount : null,
                        status,
                        lastSyncError !== undefined ? lastSyncError : null,
                        status,
                        row.id,
                    ]
                );

                const [finalRows] = await pool.query(
                    'SELECT id, status, ticket_synced FROM payment_transactions WHERE id = ?',
                    [row.id]
                );

                const finalRow = finalRows[0] || row;
                return {
                    id: finalRow.id,
                    status: finalRow.status,
                    isTerminalSuccess: finalRow.status === 'SUCCESS',
                    ticketSynced: finalRow.ticket_synced === 1,
                };
            }
        }

        throw insertErr;
    }
}

// Ghi nhan giao dich SUCCESS bo sung cho don ve da PAID de doi soat hoan tien
async function persistSuccessForPaidBooking(booking, queryParams, attemptId = null) {
    const txnNo = normalizeVnpTransactionNo(queryParams.vnp_TransactionNo) || '';

    if (!txnNo) {
        const err = new Error('Thiếu vnp_TransactionNo của giao dịch SUCCESS');
        err.code = 'MISSING_VNP_TRANSACTION_NO';
        throw err;
    }

    const paidTxnNo = String(booking.paymentTransactionNo || '').trim();

    const [existingRows] = await pool.query(
        `SELECT id, booking_id, amount, status, ticket_synced, raw_vnpay_params, sync_retry_count, last_sync_error
         FROM payment_transactions
         WHERE payment_transaction_no = ?
         LIMIT 1`,
        [txnNo]
    );

    const existing = existingRows[0] || null;

    if (existing !== null) {
        if (String(existing.booking_id) !== String(booking.id)) {
            const err = new Error(`Mã giao dịch VNPay ${txnNo} đã thuộc về đơn vé khác: ${existing.booking_id}`);
            err.code = 'TRANSACTION_OWNERSHIP_MISMATCH';
            throw err;
        }
        if (attemptId && existing.id !== attemptId) {
            const manualDup = await findBoundAttemptManualDuplicate(existing, {
                attemptId,
                bookingId: booking.id,
                amount: booking.totalAmount,
                vnpTxnNo: txnNo,
            });
            if (!manualDup) {
                const err = new Error(`Mã giao dịch VNPay ${txnNo} đã được gán cho attempt ${existing.id}`);
                err.code = 'ATTEMPT_TRANSACTION_MISMATCH';
                throw err;
            }
        }
    }

    // Xac dinh callback trung cua giao dich chinh hay khoan thanh toan thu hai
    const isKnownPrimary =
        (paidTxnNo !== '' && paidTxnNo === txnNo) ||
        (
            paidTxnNo === '' &&
            existing !== null &&
            String(existing.booking_id) === String(booking.id) &&
            existing.status === 'SUCCESS' &&
            Number(existing.ticket_synced) === 1
        );

    const needsManualReview = !isKnownPrimary;

    const record = await recordPaymentTransaction({
        attemptId,
        bookingId: booking.id,
        userId: booking.userId,
        amount: booking.totalAmount,
        queryParams,
        status: 'SUCCESS',
        ticketSynced: isKnownPrimary,
        syncRetryCount: needsManualReview ? 999 : null,
        lastSyncError: needsManualReview
            ? 'ADDITIONAL_SUCCESS_AFTER_PAID_REQUIRES_MANUAL_REFUND'
            : null,
    });

    return {
        transactionId: record.id,
        needsManualReview,
        isKnownPrimary,
    };
}

async function markTicketSynced(txnId, synced = true) {
    try {
        await pool.query(
            'UPDATE payment_transactions SET ticket_synced = ?, updated_at = NOW() WHERE id = ?',
            [synced ? 1 : 0, txnId]
        );
    } catch (e) {
        console.warn('[MARK SYNC WARNING]', e.message);
    }
}

// Thu dong bo lai va doi soat giao dich

function triggerAsyncRetry(txnId, bookingId, queryParams, currentBooking) {
    const backoffMs = [1000, 2000, 4000];
    let attempt = 0;

    const retry = async () => {
        attempt++;
        try {
            const bookingRes = await ticketClient.getBooking(bookingId);
            if (bookingRes.success && bookingRes.booking.status === 'CANCELLED') {
                console.warn(`[ASYNC RETRY CANCELLED] Booking ${bookingId} already cancelled. Marking for manual refund.`);
                if (txnId) {
                    await pool.query(
                        'UPDATE payment_transactions SET sync_retry_count = 999, last_sync_error = ? WHERE id = ?',
                        ['BOOKING_ALREADY_CANCELLED_REQUIRES_MANUAL_REFUND', txnId]
                    );
                }
                return;
            }

            const confirmRes = await ticketClient.confirmPayment(bookingId, {
                bookingId,
                paymentTransactionNo: queryParams.vnp_TransactionNo,
                paymentBankCode: queryParams.vnp_BankCode,
                totalAmount: Number(currentBooking.totalAmount),
                paymentTime: new Date().toISOString(),
                paymentStatus: 'PAID',
                bookingStatus: 'CONFIRMED',
                idempotencyKey: `IDEMP_RETRY_${bookingId}_${queryParams.vnp_TransactionNo}`,
            });

            if (confirmRes.success && txnId) {
                await markTicketSynced(txnId, true);
                console.log(`[ASYNC RETRY SUCCESS] Booking ${bookingId} synced to Ticket Service on attempt ${attempt}`);
                return;
            }
        } catch (e) {
            console.warn(`[ASYNC RETRY FAILED] Attempt ${attempt} for booking ${bookingId}: ${e.message}`);
        }

        if (attempt < backoffMs.length) {
            setTimeout(retry, backoffMs[attempt]);
        } else if (txnId) {
            try {
                await pool.query(
                    'UPDATE payment_transactions SET sync_retry_count = ?, last_sync_error = ? WHERE id = ?',
                    [attempt, 'Exceeded max immediate retries', txnId]
                );
            } catch (ignored) {}
        }
    };

    setTimeout(retry, backoffMs[0]);
}

// Quet va dong bo lai cac giao dich chua cap nhat sang Ticket Service
async function reconcilePendingTransactions() {
    try {
        const [rows] = await pool.query(
            `SELECT * FROM payment_transactions
             WHERE status IN ('SUCCESS', 'FAILED') AND ticket_synced = FALSE AND sync_retry_count < 10
             ORDER BY created_at ASC LIMIT 20`
        );

        for (const row of rows) {
            if (row.status === 'SUCCESS') {
                // Khong xac nhan ve neu don da bi huy
                const bookingRes = await ticketClient.getBooking(row.booking_id);
                if (bookingRes.success && bookingRes.booking.status === 'CANCELLED') {
                    console.warn(`[RECONCILIATION SAFEGUARD] Booking ${row.booking_id} is CANCELLED. Marking SUCCESS txn ${row.id} for manual refund.`);
                    await pool.query(
                        'UPDATE payment_transactions SET sync_retry_count = 999, last_sync_error = ? WHERE id = ?',
                        ['BOOKING_ALREADY_CANCELLED_REQUIRES_MANUAL_REFUND', row.id]
                    );
                    continue;
                }

                const normalizedRowTxnNo = normalizeVnpTransactionNo(row.payment_transaction_no);
                const confirmRes = await ticketClient.confirmPayment(row.booking_id, {
                    bookingId: row.booking_id,
                    paymentTransactionNo: normalizedRowTxnNo,
                    paymentBankCode: row.payment_bank_code,
                    totalAmount: Number(row.amount),
                    paymentTime: row.pay_date || new Date().toISOString(),
                    paymentStatus: 'PAID',
                    bookingStatus: 'CONFIRMED',
                    idempotencyKey: `RECON_${row.id}_${normalizedRowTxnNo || 'NO_TXN'}`,
                });

                if (confirmRes.success) {
                    await pool.query('UPDATE payment_transactions SET ticket_synced = TRUE WHERE id = ?', [row.id]);
                    console.log(`[RECONCILIATION SUCCESS] Reconciled SUCCESS transaction ${row.id} for booking ${row.booking_id}`);
                } else {
                    if (confirmRes.isCancelled) {
                        await pool.query(
                            'UPDATE payment_transactions SET sync_retry_count = 999, last_sync_error = ? WHERE id = ?',
                            ['BOOKING_ALREADY_CANCELLED_REQUIRES_MANUAL_REFUND', row.id]
                        );
                    } else {
                        await pool.query(
                            'UPDATE payment_transactions SET sync_retry_count = sync_retry_count + 1, last_sync_error = ? WHERE id = ?',
                            [confirmRes.error || 'Reconciliation failed', row.id]
                        );
                    }
                }
            } else if (row.status === 'FAILED') {
                // Kiem tra don ve co giao dich SUCCESS hoac luot khac dang hoat dong khong
                const [otherAttempts] = await pool.query(
                    `SELECT id, status, created_at FROM payment_transactions WHERE booking_id = ? AND id != ?`,
                    [row.booking_id, row.id]
                );
                const { hasRecordedSuccess, hasOtherActiveAttempt } = classifyOtherAttempts(otherAttempts);

                if (hasRecordedSuccess) {
                    console.warn(`[RECONCILIATION SAFEGUARD] Booking ${row.booking_id} has successful attempt. Marking FAILED txn ${row.id} as synced without cancelling.`);
                    await pool.query('UPDATE payment_transactions SET ticket_synced = TRUE WHERE id = ?', [row.id]);
                    continue;
                }

                if (hasOtherActiveAttempt) {
                    console.log(`[RECONCILIATION DEFERRED] Booking ${row.booking_id} has another active payment attempt`);
                    continue;
                }

                const bookingRes = await ticketClient.getBooking(row.booking_id);
                if (!bookingRes.success) {
                    await pool.query(
                        'UPDATE payment_transactions SET sync_retry_count = sync_retry_count + 1, last_sync_error = ? WHERE id = ?',
                        [bookingRes.error || 'Cannot fetch booking for reconciliation', row.id]
                    );
                    continue;
                }

                const currentBooking = bookingRes.booking;
                // Khong huy booking neu da CONFIRMED hoac PAID
                if (currentBooking.paymentStatus === 'PAID' || currentBooking.status === 'CONFIRMED') {
                    console.warn(`[RECONCILIATION SAFEGUARD] Booking ${row.booking_id} is already CONFIRMED/PAID. Marking FAILED txn ${row.id} as synced without cancelling.`);
                    await pool.query('UPDATE payment_transactions SET ticket_synced = TRUE WHERE id = ?', [row.id]);
                    continue;
                }

                // Danh dau da dong bo neu booking da CANCELLED
                if (currentBooking.status === 'CANCELLED') {
                    await pool.query('UPDATE payment_transactions SET ticket_synced = TRUE WHERE id = ?', [row.id]);
                    console.log(`[RECONCILIATION FAILED] Booking ${row.booking_id} already CANCELLED. Marking transaction ${row.id} as synced.`);
                    continue;
                }

                // Gui yeu cau huy don va giai phong ghe neu dang PENDING_PAYMENT
                const cancelRes = await ticketClient.confirmPayment(row.booking_id, {
                    bookingId: row.booking_id,
                    paymentStatus: 'FAILED',
                    bookingStatus: 'CANCELLED',
                    paymentTime: row.pay_date || new Date().toISOString(),
                });

                if (cancelRes.success) {
                    await pool.query('UPDATE payment_transactions SET ticket_synced = TRUE WHERE id = ?', [row.id]);
                    console.log(`[RECONCILIATION FAILED SUCCESS] Cancelled booking ${row.booking_id} and freed seats for txn ${row.id}`);
                } else {
                    await pool.query(
                        'UPDATE payment_transactions SET sync_retry_count = sync_retry_count + 1, last_sync_error = ? WHERE id = ?',
                        [cancelRes.error || 'Reconciliation cancel failed', row.id]
                    );
                }
            }
        }
    } catch (e) {
        console.error('[RECONCILIATION ERROR]', e.message);
    }
}

module.exports = {
    createPaymentUrl,
    processPaymentReturn,
    processPaymentIpn,
    reconcilePendingTransactions,
    generateTransactionId,
    resolveAttemptAndBooking,
};
