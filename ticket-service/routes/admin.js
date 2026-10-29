/**
 * routes/admin.js — Router Quản lý Đặt vé & Doanh thu dành cho Admin
 * Port: 8002 /admin
 */

const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { mapBookingRow } = require('./bookings');
const { requireAdmin } = require('../middleware/auth');

// Bắt buộc quyền ADMIN cho toàn bộ router
router.use(requireAdmin);

/**
 * GET /admin/bookings
 * Danh sách vé xem phim có phân trang, tìm kiếm và bộ lọc nâng cao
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

        // 1. Đếm tổng số bản ghi khớp bộ lọc
        const [countResult] = await pool.query(
            `SELECT COUNT(*) as total FROM bookings ${whereSQL}`,
            params
        );
        const total = countResult[0]?.total || 0;
        const totalPages = Math.ceil(total / limit);

        // 2. Lấy dữ liệu trang hiện tại từ bảng bookings độc lập (không cross-service JOIN với movies)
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
 * Thống kê doanh thu, số vé, biểu đồ theo ngày, cụm rạp và top phim
 * Doanh thu tính CHÍNH XÁC từ các đơn đã thanh toán thành công (payment_status = 'PAID' AND status = 'CONFIRMED')
 */
router.get('/stats', async (req, res) => {
    try {
        // 1. Tổng quan KPI — Doanh thu thực nhận strictly PAID + CONFIRMED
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

        // 2. Thống kê theo ngày (14 mốc ngày gần nhất có doanh thu thực nhận)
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

        // 3. Thống kê theo cụm rạp (chỉ tính doanh thu thực nhận)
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

        // 4. Top phim có doanh thu cao nhất (dùng dữ liệu b.movie_title và b.movie_poster lưu sẵn, không cross-service JOIN)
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

        // 5. Thống kê trạng thái thanh toán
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
 * Kiểm tra tính hợp lệ của việc chuyển đổi trạng thái đơn vé (Booking State Machine)
 * Đảm bảo tính nhất quán tuyệt đối giữa status và paymentStatus trong mô hình mô phỏng
 */
function validateBookingTransition(current, status, paymentStatus) {
    const targetStatus = status || current.status;
    const targetPaymentStatus = paymentStatus || current.payment_status;

    // Không cho phép kích hoạt lại đơn vé đã CANCELLED
    if (current.status === 'CANCELLED') {
        if (targetStatus !== 'CANCELLED' || targetPaymentStatus !== 'FAILED') {
            return {
                valid: false,
                status: 400,
                error: 'Đơn vé đã bị hủy trước đó. Không thể kích hoạt lại trạng thái CONFIRMED hoặc PAID.',
            };
        }
    }

    // Chặn mọi thay đổi hạ cấp hoặc hủy đối với đơn vé đã thanh toán thành công (PAID)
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

    // Chặn Admin tự ý đánh dấu thanh toán VNPay thành công (bắt buộc qua IPN/Return có chữ ký số)
    if (targetPaymentStatus === 'PAID' && current.payment_status !== 'PAID') {
        if (current.payment_method === 'VNPAY') {
            return {
                valid: false,
                status: 400,
                error: 'Không thể xác nhận thanh toán thủ công cho đơn vé VNPay. Thanh toán VNPay bắt buộc phải được xác thực qua luồng đối soát IPN/Return có chữ ký số.',
            };
        }
    }

    // Kiểm tra tính hợp lệ của cặp trạng thái đích (Target Pair Consistency)
    // Các cặp trạng thái chuẩn trong mô hình mô phỏng:
    // - PENDING_PAYMENT / UNPAID (Đang chờ thanh toán)
    // - CONFIRMED / PAID (Đã thanh toán và xác nhận)
    // - CANCELLED / FAILED (Đã hủy hoặc thanh toán thất bại)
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
 * Cập nhật trạng thái đơn vé có kiểm soát máy trạng thái nghiêm ngặt (Critical Fix B & Phase 2A.3 Consistency)
 * Chặn hoàn toàn việc tự ý đánh dấu thanh toán thành công cho đơn vé VNPay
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

        // Xác thực State Machine Transition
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

        // Cập nhật trạng thái ghế trong bảng booking_seats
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
