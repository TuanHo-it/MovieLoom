/**
 * routes/admin.js — Router Quản lý Đặt vé & Doanh thu dành cho Admin
 * Port: 8002 /admin
 */

const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { mapBookingRow } = require('./bookings');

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
                external_booking_id LIKE ? OR 
                movie_title LIKE ? OR 
                cinema_name LIKE ? OR 
                user_id LIKE ? OR 
                payment_transaction_no LIKE ?
            )`);
            params.push(term, term, term, term, term, term);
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

        // 2. Lấy dữ liệu trang hiện tại (JOIN movies để luôn có tên và poster chuẩn xác nhất)
        const dataQuery = `
            SELECT 
                b.*,
                COALESCE(m.title, b.movie_title) AS movie_title,
                COALESCE(m.poster_path, b.movie_poster) AS movie_poster
            FROM bookings b
            LEFT JOIN movies m ON b.movie_id = m.id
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
        console.error('[ADMIN GET BOOKINGS ERROR]', err);
        return res.status(500).json({ error: 'Lỗi server khi truy vấn danh sách vé', message: err.message });
    }
});

/**
 * GET /admin/stats
 * Thống kê doanh thu, số vé, biểu đồ theo ngày, cụm rạp và top phim
 */
router.get('/stats', async (req, res) => {
    try {
        // 1. Tổng quan KPI
        const [kpiRows] = await pool.query(`
            SELECT 
                COUNT(*) as totalBookings,
                COALESCE(SUM(CASE WHEN (payment_status = 'PAID' OR status = 'CONFIRMED') AND status != 'CANCELLED' THEN total_amount ELSE 0 END), 0) as totalRevenue,
                COUNT(CASE WHEN payment_status = 'PAID' THEN 1 END) as paidCount,
                COUNT(CASE WHEN status = 'CONFIRMED' THEN 1 END) as confirmedCount,
                COUNT(CASE WHEN status = 'PENDING_PAYMENT' OR payment_status = 'UNPAID' THEN 1 END) as pendingCount,
                COUNT(CASE WHEN status = 'CANCELLED' THEN 1 END) as cancelledCount
            FROM bookings
        `);
        const kpi = kpiRows[0] || {};

        // 2. Thống kê theo ngày (14 mốc ngày gần nhất có doanh thu)
        const [dateRows] = await pool.query(`
            SELECT 
                DATE(booked_at) as rawDate,
                DATE_FORMAT(booked_at, '%d/%m') as dateLabel,
                COALESCE(SUM(CASE WHEN status != 'CANCELLED' THEN total_amount ELSE 0 END), 0) as revenue,
                COUNT(*) as bookings,
                COUNT(CASE WHEN status = 'CONFIRMED' THEN 1 END) as confirmedBookings
            FROM bookings
            GROUP BY DATE(booked_at), DATE_FORMAT(booked_at, '%d/%m')
            ORDER BY rawDate DESC
            LIMIT 14
        `);
        // Đảo lại thứ tự thời gian tăng dần để vẽ biểu đồ từ trái sang phải
        const revenueByDate = dateRows.reverse().map(r => ({
            date: r.dateLabel,
            fullDate: r.rawDate,
            revenue: Number(r.revenue),
            bookings: Number(r.bookings),
            confirmed: Number(r.confirmedBookings),
        }));

        // 3. Thống kê theo cụm rạp
        const [cinemaRows] = await pool.query(`
            SELECT 
                cinema_name as cinemaName,
                COALESCE(SUM(CASE WHEN status != 'CANCELLED' THEN total_amount ELSE 0 END), 0) as revenue,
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

        // 4. Top phim có doanh thu cao nhất (luôn lấy title và poster thật từ bảng movies)
        const [movieRows] = await pool.query(`
            SELECT 
                b.movie_id as movieId,
                COALESCE(m.title, b.movie_title) as movieTitle,
                COALESCE(m.poster_path, b.movie_poster) as moviePoster,
                COALESCE(SUM(CASE WHEN b.status != 'CANCELLED' THEN b.total_amount ELSE 0 END), 0) as revenue,
                COUNT(*) as bookings
            FROM bookings b
            LEFT JOIN movies m ON b.movie_id = m.id
            GROUP BY b.movie_id, COALESCE(m.title, b.movie_title), COALESCE(m.poster_path, b.movie_poster)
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
        console.error('[ADMIN STATS ERROR]', err);
        return res.status(500).json({ error: 'Lỗi server khi thống kê doanh thu', message: err.message });
    }
});

/**
 * PUT /admin/bookings/:id/status
 * Cập nhật trạng thái đơn vé (ví dụ: Hủy vé, Xác nhận thanh toán)
 */
router.put('/bookings/:id/status', async (req, res) => {
    const { id } = req.params;
    const { status, paymentStatus } = req.body;

    if (!status && !paymentStatus) {
        return res.status(400).json({ error: 'Cần cung cấp status hoặc paymentStatus cần cập nhật' });
    }

    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();

        const [rows] = await conn.query('SELECT * FROM bookings WHERE id = ? FOR UPDATE', [id]);
        if (rows.length === 0) {
            await conn.rollback();
            return res.status(404).json({ error: 'Không tìm thấy đơn vé với ID: ' + id });
        }

        const currentBooking = rows[0];
        const newStatus = status || currentBooking.status;
        const newPaymentStatus = paymentStatus || currentBooking.payment_status;
        const cancelledAt = newStatus === 'CANCELLED' ? (currentBooking.cancelled_at || new Date()) : null;
        const paymentTime = (newPaymentStatus === 'PAID' && !currentBooking.payment_time) ? new Date() : currentBooking.payment_time;

        await conn.query(`
            UPDATE bookings 
            SET status = ?, 
                payment_status = ?, 
                cancelled_at = ?,
                payment_time = ?
            WHERE id = ?
        `, [newStatus, newPaymentStatus, cancelledAt, paymentTime, id]);

        // Cập nhật trạng thái ghế trong bảng booking_seats
        if (newStatus === 'CANCELLED') {
            await conn.query(`UPDATE booking_seats SET status = 'CANCELLED' WHERE booking_id = ?`, [id]);
        } else if (newStatus === 'CONFIRMED') {
            await conn.query(`UPDATE booking_seats SET status = 'CONFIRMED' WHERE booking_id = ?`, [id]);
        }

        await conn.commit();

        const [updatedRows] = await pool.query('SELECT * FROM bookings WHERE id = ?', [id]);
        return res.json({
            success: true,
            booking: mapBookingRow(updatedRows[0]),
            message: `Cập nhật đơn vé ${id} thành công!`,
        });
    } catch (err) {
        await conn.rollback();
        console.error('[ADMIN UPDATE BOOKING STATUS ERROR]', err);
        return res.status(500).json({ error: 'Lỗi server khi cập nhật trạng thái vé: ' + err.message });
    } finally {
        conn.release();
    }
});

module.exports = router;
