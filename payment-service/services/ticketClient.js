/**
 * services/ticketClient.js - HTTP Client for Ticket Service Inter-Service Communication
 *
 * Connects to Ticket Service (default: http://localhost:8002) using X-Internal-Secret authentication.
 */

const { TICKET_SERVICE_URL, INTERNAL_SECRET } = require('../config/env');

class TicketClient {
    constructor(baseUrl = TICKET_SERVICE_URL, secret = INTERNAL_SECRET) {
        this.baseUrl = baseUrl.replace(/\/+$/, '');
        this.secret = secret;
    }

    /**
     * Tra cuu thong tin don ve chinh xac tu Ticket Service
     */
    async getBooking(bookingId) {
        const url = `${this.baseUrl}/internal/bookings/${encodeURIComponent(bookingId)}`;
        try {
            const res = await fetch(url, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Internal-Secret': this.secret,
                },
                signal: AbortSignal.timeout(5000),
            });

            if (res.status === 404) {
                return { error: 'Không tìm thấy vé trong hệ thống Ticket Service', status: 404 };
            }
            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                return { error: errData.error || `Ticket Service trả về mã lỗi ${res.status}`, status: res.status };
            }

            const data = await res.json();
            return { success: true, booking: data.booking };
        } catch (err) {
            console.error('[TICKET CLIENT GET BOOKING ERROR]', err.message);
            return {
                error: 'Không thể kết nối đến Ticket Service: ' + err.message,
                status: 503,
                isNetworkError: true,
            };
        }
    }

    /**
     * Thong bao ket qua thanh toan cho Ticket Service de cap nhat don ve va ghe
     */
    async confirmPayment(bookingId, paymentData) {
        const url = `${this.baseUrl}/internal/bookings/${encodeURIComponent(bookingId)}/confirm-payment`;
        try {
            const res = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Internal-Secret': this.secret,
                },
                body: JSON.stringify(paymentData),
                signal: AbortSignal.timeout(6000),
            });

            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                return {
                    success: false,
                    status: res.status,
                    error: data.error || `Ticket Service từ chối xác nhận (HTTP ${res.status})`,
                    isCancelled: data.isCancelled || false,
                };
            }

            return {
                success: true,
                status: 200,
                isAlreadyConfirmed: data.isAlreadyConfirmed || false,
                booking: data.booking,
                message: data.message,
            };
        } catch (err) {
            console.error('[TICKET CLIENT CONFIRM PAYMENT ERROR]', err.message);
            return {
                success: false,
                status: 503,
                error: 'Không thể kết nối đến Ticket Service: ' + err.message,
                isNetworkError: true,
            };
        }
    }
}

const defaultTicketClient = new TicketClient();

module.exports = {
    TicketClient,
    ticketClient: defaultTicketClient,
};
