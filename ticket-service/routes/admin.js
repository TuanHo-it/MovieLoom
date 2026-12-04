/**
 * routes/admin.js - Router Quan ly Dat ve & Doanh thu danh cho Admin
 * Port: 8002 /admin
 */

const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { mapBookingRow } = require('./bookings');
const { requireAdmin } = require('../middleware/auth');

// Bat buoc quyen ADMIN cho toan bo router
router.use(requireAdmin);

/**
 * GET /admin/bookings
 * Danh sach ve xem phim co phan trang, tim kiem va bo loc nang cao
 */
router.get('/bookings', async (req, res) => {
    try {
        const page = Math.max(1, parseInt(req.query.page || '1', 10));
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || '10', 10)));
        const offset = (page - 1) * limit;

        const { search, status, paymentStatus, cinemaId } = req.query;

        const whereClauses = [];
        const params = [];

        if (search && search.trim()) {
            const term = `%${search.trim()}%`;
            whereClauses.push(`(
                id LIKE ? OR 
                movie_title LIKE ? OR 
                cinema_name LIKE ? OR 
                user_id LIKE ? OR 
                payment_transaction_no LIKE ?
            )`);
            params.push(term, term, term, term, term);
        }

        if (status && status !== 'ALL') {
            whereClauses.push('status = ?');
            params.push(status);
        }

        if (paymentStatus && paymentStatus !== 'ALL') {
            whereClauses.push('payment_status = ?');
            params.push(paymentStatus);
        }

        if (cinemaId && cinemaId !== 'ALL') {
            whereClauses.push('cinema_id = ?');
            params.push(cinemaId);
        }

        const whereSQL = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

        // 1. Dem tong so ban ghi khop bo loc
        const [countResult] = await pool.query(
            `SELECT COUNT(*) as total FROM bookings ${whereSQL}`,
            params
        );
        const total = countResult[0]?.total || 0;
        const totalPages = Math.ceil(total / limit);

        // 2. Lay du lieu trang hien tai tu bang bookings doc lap (khong cross-service JOIN voi movies)
        const dataQuery = `
            SELECT 
                b.*
            FROM bookings b
            ${whereSQL} 
            ORDER BY b.booked_at DESC 
            LIMIT ? OFFSET ?
        `;
        const [rows] = await pool.query(dataQuery, [...params, limit, offset]);

        const bookings = rows.map(mapBookingRow);

        return res.json({
            success: true,
            page,
            limit,
            total,
            totalPages,
            bookings,
        });
    } catch (err) {
        console.error('[ADMIN GET BOOKINGS ERROR]', err.message);
        return res.status(500).json({ error: 'Lỗi server khi truy vấn danh sách vé' });
    }
});

/**
 * GET /admin/stats
 * Thong ke doanh thu, so ve, bieu do theo ngay, cum rap va top phim
 * Doanh thu tinh CHINH XAC tu cac don da thanh toan thanh cong (payment_status = 'PAID' AND status = 'CONFIRMED')
 */
router.get('/stats', async (req, res) => {
    try {
        // 1. Tong quan KPI - Doanh thu thuc nhan strictly PAID + CONFIRMED
        const [kpiRows] = await pool.query(`
            SELECT 
                COUNT(*) as totalBookings,
                COALESCE(SUM(CASE WHEN payment_status = 'PAID' AND status = 'CONFIRMED' THEN total_amount ELSE 0 END), 0) as totalRevenue,
                COUNT(CASE WHEN payment_status = 'PAID' THEN 1 END) as paidCount,
                COUNT(CASE WHEN status = 'CONFIRMED' THEN 1 END) as confirmedCount,
                COUNT(CASE WHEN status = 'PENDING_PAYMENT' OR payment_status = 'UNPAID' THEN 1 END) as pendingCount,
                COUNT(CASE WHEN status = 'CANCELLED' THEN 1 END) as cancelledCount
            FROM bookings
        `);
        const kpi = kpiRows[0] || {};

        // 2. Thong ke theo ngay (14 moc ngay gan nhat co doanh thu thuc nhan)
        const [dateRows] = await pool.query(`
            SELECT 
                DATE(booked_at) as rawDate,
                DATE_FORMAT(booked_at, '%d/%m') as dateLabel,
                COALESCE(SUM(CASE WHEN payment_status = 'PAID' AND status = 'CONFIRMED' THEN total_amount ELSE 0 END), 0) as revenue,
                COUNT(*) as bookings,
                COUNT(CASE WHEN status = 'CONFIRMED' THEN 1 END) as confirmedBookings
            FROM bookings
            GROUP BY DATE(booked_at), DATE_FORMAT(booked_at, '%d/%m')
            ORDER BY rawDate DESC
            LIMIT 14
        `);
        const revenueByDate = dateRows.reverse().map(r => ({
            date: r.dateLabel,
            fullDate: r.rawDate,
            revenue: Number(r.revenue),
            bookings: Number(r.bookings),
            confirmed: Number(r.confirmedBookings),
        }));

        // 3. Thong ke theo cum rap (chi tinh doanh thu thuc nhan)
        const [cinemaRows] = await pool.query(`
            SELECT 
                cinema_name as cinemaName,
                COALESCE(SUM(CASE WHEN payment_status = 'PAID' AND status = 'CONFIRMED' THEN total_amount ELSE 0 END), 0) as revenue,
                COUNT(*) as bookings,
                COUNT(CASE WHEN status = 'CONFIRMED' THEN 1 END) as confirmedBookings
            FROM bookings
            GROUP BY cinema_name
            ORDER BY revenue DESC
            LIMIT 8
        `);
        const revenueByCinema = cinemaRows.map(r => ({
            cinemaName: r.cinemaName,
            revenue: Number(r.revenue),
            bookings: Number(r.bookings),
        }));

        // 4. Top phim co doanh thu cao nhat (dung du lieu b.movie_title va b.movie_poster luu san, khong cross-service JOIN)
        const [movieRows] = await pool.query(`
            SELECT 
                b.movie_id as movieId,
                b.movie_title as movieTitle,
                b.movie_poster as moviePoster,
                COALESCE(SUM(CASE WHEN b.payment_status = 'PAID' AND b.status = 'CONFIRMED' THEN b.total_amount ELSE 0 END), 0) as revenue,
                COUNT(*) as bookings
            FROM bookings b
            GROUP BY b.movie_id, b.movie_title, b.movie_poster
            ORDER BY revenue DESC
            LIMIT 6
        `);
        const topMovies = movieRows.map(r => ({
            movieId: r.movieId,
            movieTitle: r.movieTitle,
            moviePoster: r.moviePoster,
            revenue: Number(r.revenue),
            bookings: Number(r.bookings),
        }));

        // 5. Thong ke trang thai thanh toan
        const [paymentBreakdownRows] = await pool.query(`
            SELECT 
                COALESCE(payment_status, 'UNPAID') as status,
                COUNT(*) as count,
                COALESCE(SUM(total_amount), 0) as totalAmount
            FROM bookings
            GROUP BY payment_status
        `);

        return res.json({
            success: true,
            totalBookings: Number(kpi.totalBookings || 0),
            totalRevenue: Number(kpi.totalRevenue || 0),
            paidCount: Number(kpi.paidCount || 0),
            confirmedCount: Number(kpi.confirmedCount || 0),
            pendingCount: Number(kpi.pendingCount || 0),
            cancelledCount: Number(kpi.cancelledCount || 0),
            revenueByDate,
            revenueByCinema,
            topMovies,
            paymentBreakdown: paymentBreakdownRows.map(r => ({
                status: r.status,
                count: Number(r.count),
                amount: Number(r.totalAmount),
            })),
        });
    } catch (err) {
        console.error('[ADMIN STATS ERROR]', err.message);
        return res.status(500).json({ error: 'Lỗi server khi thống kê doanh thu' });
    }
});

/**
 * Kiem tra tinh hop le cua viec chuyen doi trang thai don ve (Booking State Machine)
 * Dam bao tinh nhat quan tuyet doi giua status va paymentStatus trong mo hinh mo phong
 */
function validateBookingTransition(current, status, paymentStatus) {
    const targetStatus = status || current.status;
    const targetPaymentStatus = paymentStatus || current.payment_status;

    // Khong cho phep kich hoat lai don ve da CANCELLED
    if (current.status === 'CANCELLED') {
        if (targetStatus !== 'CANCELLED' || targetPaymentStatus !== 'FAILED') {
            return {
                valid: false,
                status: 400,
                error: 'Đơn vé đã bị hủy trước đó. Không thể kích hoạt lại trạng thái CONFIRMED hoặc PAID.',
            };
        }
    }

    // Chan moi thay doi ha cap hoac huy doi voi don ve da thanh toan thanh cong (PAID)
    if (current.payment_status === 'PAID') {
        if (targetStatus === 'PENDING_PAYMENT') {
            return {
                valid: false,
                status: 400,
                error: 'Đơn vé đã thanh toán thành công (PAID), không thể chuyển về trạng thái chờ thanh toán (PENDING_PAYMENT).',
            };
        }
        if (targetStatus === 'CANCELLED') {
            return {
                valid: false,
                status: 400,
                error: 'Hệ thống mô phỏng chưa có nghiệp vụ hoàn tiền (Refund), không thể hủy đơn vé đã thanh toán thành công (PAID) qua API cập nhật trạng thái thông thường.',
            };
        }
        if (targetPaymentStatus === 'UNPAID' || targetPaymentStatus === 'FAILED') {
            return {
                valid: false,
                status: 400,
                error: `Đơn vé đã thanh toán thành công (PAID), không thể chuyển ngược trạng thái thanh toán sang ${targetPaymentStatus}.`,
            };
        }
    }

    // Chan Admin tu y danh dau thanh toan VNPay thanh cong (bat buoc qua IPN/Return co chu ky so)
    if (targetPaymentStatus === 'PAID' && current.payment_status !== 'PAID') {
        if (current.payment_method === 'VNPAY') {
            return {
                valid: false,
                status: 400,
                error: 'Không thể xác nhận thanh toán thủ công cho đơn vé VNPay. Thanh toán VNPay bắt buộc phải được xác thực qua luồng đối soát IPN/Return có chữ ký số.',
            };
        }
    }

    // Kiem tra tinh hop le cua cap trang thai dich (Target Pair Consistency)
    // Cac cap trang thai chuan trong mo hinh mo phong:
    // - PENDING_PAYMENT / UNPAID (Dang cho thanh toan)
    // - CONFIRMED / PAID (Da thanh toan va xac nhan)
    // - CANCELLED / FAILED (Da huy hoac thanh toan that bai)
    const VALID_PAIRS = [
        ['PENDING_PAYMENT', 'UNPAID'],
        ['CONFIRMED', 'PAID'],
        ['CANCELLED', 'FAILED'],
    ];

    const isPairValid = VALID_PAIRS.some(
        ([s, ps]) => s === targetStatus && ps === targetPaymentStatus
    );

    if (!isPairValid) {
        if (targetStatus === 'CONFIRMED' && targetPaymentStatus === 'UNPAID') {
            return {
                valid: false,
                status: 400,
                error: 'Không thể xác nhận đơn vé (CONFIRMED) khi trạng thái thanh toán vẫn là UNPAID.',
            };
        }
        if (targetStatus === 'PENDING_PAYMENT' && targetPaymentStatus === 'FAILED') {
            return {
                valid: false,
                status: 400,
                error: 'Không thể đặt trạng thái thanh toán FAILED khi đơn vé vẫn ở trạng thái PENDING_PAYMENT. Vui lòng chuyển đồng thời trạng thái vé sang CANCELLED.',
            };
        }
        return {
            valid: false,
            status: 400,
            error: `Tổ hợp trạng thái đích không hợp lệ: status=${targetStatus}, paymentStatus=${targetPaymentStatus}.`,
        };
    }

    return {
        valid: true,
        targetStatus,
        targetPaymentStatus,
    };
}

/**
 * PUT /admin/bookings/:id/status
 * Cap nhat trang thai don ve co kiem soat may trang thai nghiem ngat (Critical Fix B & Phase 2A.3 Consistency)
 * Chan hoan toan viec tu y danh dau thanh toan thanh cong cho don ve VNPay
 */
router.put('/bookings/:id/status', async (req, res) => {
    const { id } = req.params;
    const { status, paymentStatus } = req.body;

    if (!status && !paymentStatus) {
        return res.status(400).json({ error: 'Cần cung cấp status hoặc paymentStatus cần cập nhật' });
    }

    const ALLOWED_STATUSES = ['PENDING_PAYMENT', 'CONFIRMED', 'CANCELLED'];
    const ALLOWED_PAYMENT_STATUSES = ['UNPAID', 'PAID', 'FAILED'];

    if (status && !ALLOWED_STATUSES.includes(status)) {
        return res.status(400).json({ error: `Giá trị status không hợp lệ: ${status}` });
    }
    if (paymentStatus && !ALLOWED_PAYMENT_STATUSES.includes(paymentStatus)) {
        return res.status(400).json({ error: `Giá trị paymentStatus không hợp lệ: ${paymentStatus}` });
    }

    const conn = await pool.getConnection();
    let inTransaction = false;

    try {
        await conn.beginTransaction();
        inTransaction = true;

        const [rows] = await conn.query('SELECT * FROM bookings WHERE id = ? FOR UPDATE', [id]);
        if (rows.length === 0) {
            await conn.rollback();
            inTransaction = false;
            return res.status(404).json({ error: 'Không tìm thấy đơn vé với ID: ' + id });
        }

        const currentBooking = rows[0];

        // Xac thuc State Machine Transition
        const validation = validateBookingTransition(currentBooking, status, paymentStatus);
        if (!validation.valid) {
            await conn.rollback();
            inTransaction = false;
            return res.status(validation.status || 400).json({ error: validation.error });
        }

        const { targetStatus, targetPaymentStatus } = validation;

        const cancelledAt = targetStatus === 'CANCELLED' ? (currentBooking.cancelled_at || new Date()) : null;
        const paymentTime = (targetPaymentStatus === 'PAID' && !currentBooking.payment_time) ? new Date() : currentBooking.payment_time;

        await conn.query(`
            UPDATE bookings 
            SET status = ?, 
                payment_status = ?, 
                cancelled_at = ?,
                payment_time = ?
            WHERE id = ?
        `, [targetStatus, targetPaymentStatus, cancelledAt, paymentTime, id]);

        // Cap nhat trang thai ghe trong bang booking_seats
        if (targetStatus === 'CANCELLED') {
            await conn.query(`UPDATE booking_seats SET status = 'CANCELLED' WHERE booking_id = ?`, [id]);
        } else if (targetStatus === 'CONFIRMED') {
            await conn.query(`UPDATE booking_seats SET status = 'CONFIRMED' WHERE booking_id = ?`, [id]);
        }

        await conn.commit();
        inTransaction = false;

        const [updatedRows] = await pool.query('SELECT * FROM bookings WHERE id = ?', [id]);
        return res.json({
            success: true,
            booking: mapBookingRow(updatedRows[0]),
            message: `Cập nhật trạng thái đơn vé ${id} thành công!`,
        });
    } catch (err) {
        if (inTransaction) {
            try { await conn.rollback(); } catch (ignored) {}
        }
        console.error('[ADMIN UPDATE BOOKING STATUS ERROR]', err.message);
        return res.status(500).json({ error: 'Lỗi server khi cập nhật trạng thái vé' });
    } finally {
        conn.release();
    }
});

router.validateBookingTransition = validateBookingTransition;
module.exports = router;
