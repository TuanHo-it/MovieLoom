/**
 * bookingService.js — Frontend service layer cho tính năng đặt vé
 *
 * Tất cả call đều đi qua Spring Boot (:8080), không gọi thẳng ticket service.
 * Kiến trúc: Frontend → Spring Boot → Ticket Service (Express.js)
 *
 * Để swap sang API thật sau này: chỉ cần sửa các hàm ở đây, không cần đụng UI.
 */

import { apiUrl } from '../config/api';
import { getValidToken } from '../utils/authHelper';

const getAuthHeaders = () => {
    const token = getValidToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
};

// ─── Cinemas ──────────────────────────────────────────────────────────────────

/**
 * Lấy danh sách rạp đang chiếu phim (lọc theo movieId và/hoặc city)
 */
export const getCinemas = async ({ movieId, city } = {}) => {
    const params = new URLSearchParams();
    if (movieId) params.set('movieId', movieId);
    if (city) params.set('city', city);

    const res = await fetch(apiUrl(`/api/v1/booking/cinemas?${params}`));
    if (!res.ok) throw new Error('Không thể tải danh sách rạp');
    return res.json();
};

// ─── Showtimes ────────────────────────────────────────────────────────────────

/**
 * Lấy suất chiếu của 1 rạp cho 1 phim, theo ngày
 * @param {string} cinemaId
 * @param {string|number} movieId
 * @param {string} date — "YYYY-MM-DD"
 */
export const getShowtimes = async (cinemaId, movieId, date) => {
    const params = new URLSearchParams({ cinemaId, movieId });
    if (date) params.set('date', date);

    const res = await fetch(apiUrl(`/api/v1/booking/showtimes?${params}`));
    if (!res.ok) throw new Error('Không thể tải lịch chiếu');
    return res.json();
};

/**
 * Lấy sơ đồ ghế của 1 suất chiếu
 * @param {string} showtimeId
 */
export const getSeats = async (showtimeId) => {
    const res = await fetch(apiUrl(`/api/v1/booking/showtimes/${showtimeId}/seats`));
    if (!res.ok) throw new Error('Không thể tải sơ đồ ghế');
    return res.json();
};

// ─── Bookings ─────────────────────────────────────────────────────────────────

/**
 * Đặt vé — yêu cầu đăng nhập
 * @param {Object} payload — thông tin đặt vé
 */
export const bookTicket = async (payload) => {
    const token = localStorage.getItem('authToken');
    if (!token) throw new Error('Bạn cần đăng nhập để đặt vé');

    const res = await fetch(apiUrl('/api/v1/booking/bookings'), {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
    });

    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Đặt vé thất bại');
    }
    return res.json();
};

/**
 * Lấy lịch sử vé của user đang đăng nhập
 */
export const getMyTickets = async () => {
    const token = localStorage.getItem('authToken');
    if (!token) throw new Error('Bạn cần đăng nhập');

    const res = await fetch(apiUrl('/api/v1/booking/bookings/my'), {
        headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error('Không thể tải lịch sử vé');
    return res.json();
};

/**
 * Hủy vé
 * @param {string} bookingId
 */
export const cancelTicket = async (bookingId) => {
    const token = localStorage.getItem('authToken');
    if (!token) throw new Error('Bạn cần đăng nhập');

    const res = await fetch(apiUrl(`/api/v1/booking/bookings/${bookingId}`), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Không thể hủy vé');
    }
    return res.json();
};

// ─── Payments (VNPay Sandbox) ─────────────────────────────────────────────────

/**
 * Xác thực kết quả thanh toán từ VNPay Sandbox callback
 * @param {string} searchParams — window.location.search (chuỗi query param từ VNPay)
 */
export const verifyVNPayReturn = async (searchParams) => {
    const res = await fetch(apiUrl(`/api/v1/booking/payments/vnpay-return${searchParams}`));
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Xác thực thanh toán thất bại');
    }
    return res.json();
};

/**
 * Tạo URL thanh toán VNPay Sandbox cho một đơn vé
 * @param {string} bookingId
 */
export const createVNPayUrl = async (bookingId) => {
    const token = localStorage.getItem('authToken');
    if (!token) throw new Error('Bạn cần đăng nhập');

    const res = await fetch(apiUrl('/api/v1/booking/payments/create-url'), {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
            bookingId,
            returnUrl: `${window.location.origin}/payment-return`,
        }),
    });

    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Không thể tạo liên kết thanh toán VNPay');
    }
    return res.json();
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Lấy 7 ngày từ hôm nay theo múi giờ Việt Nam GMT+7 (format YYYY-MM-DD)
 */
export const getNext7Days = () => {
    const days = [];
    const nowMs = Date.now();
    for (let i = 0; i < 7; i++) {
        const vnMs = nowMs + i * 86400000 + 7 * 60 * 60 * 1000;
        days.push(new Date(vnMs).toISOString().slice(0, 10));
    }
    return days;
};

/**
 * Format ngày VN: "2026-09-15" → "T3, 15/09"
 */
export const formatDateVN = (dateStr) => {
    const d = /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))
        ? new Date(`${dateStr}T00:00:00+07:00`)
        : new Date(dateStr);
    const days = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
    const dayName = days[d.getDay()];
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    return `${dayName}, ${dd}/${mm}`;
};

/**
 * Format giá tiền VN
 */
export const formatPrice = (amount) =>
    new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);

/**
 * Màu sắc và label cho loại ghế
 */
export const SEAT_TYPE_CONFIG = {
    STANDARD: { label: 'Thường', color: '#4ade80', price: 85000 },
    VIP: { label: 'VIP', color: '#facc15', price: 120000 },
    IMAX: { label: 'IMAX', color: '#60a5fa', price: 150000 },
    '4DX': { label: '4DX', color: '#f97316', price: 130000 },
    SWEETBOX: { label: 'Sweetbox', color: '#f472b6', price: 150000 },
    PREMIUM: { label: 'Premium', color: '#a78bfa', price: 110000 },
};
