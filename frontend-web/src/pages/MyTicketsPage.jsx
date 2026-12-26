import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Ticket, ArrowLeft, Clock, MapPin, Calendar,
    CheckCircle, XCircle, Loader2, AlertCircle, RefreshCw, CreditCard
} from 'lucide-react';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import { getMyTickets, cancelTicket, createVNPayUrl, formatPrice } from '../services/bookingService';
import { getPosterUrl } from '../utils/movieHelper';
import { getValidToken } from '../utils/authHelper';

export default function MyTicketsPage() {
    const navigate = useNavigate();
    const [tickets, setTickets] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [cancellingId, setCancellingId] = useState(null);
    const [payingId, setPayingId] = useState(null);
    const [filter, setFilter] = useState('all'); // Gia tri: all, CONFIRMED, PENDING_PAYMENT, CANCELLED

    const loadTickets = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const authToken = getValidToken();
            if (!authToken) {
                navigate('/login', { replace: true });
                return;
            }
            const data = await getMyTickets();
            setTickets(data.bookings || []);
        } catch (e) {
            setError(e.message);
        } finally {
            setLoading(false);
        }
    }, [navigate]);

    useEffect(() => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        loadTickets();
        const ensureAuth = () => {
            if (!getValidToken()) {
                navigate('/login', { replace: true });
            }
        };
        window.addEventListener('auth-change', ensureAuth);
        return () => window.removeEventListener('auth-change', ensureAuth);
    }, [navigate, loadTickets]);

    const handleCancel = async (ticketId) => {
        if (!window.confirm('Bạn có chắc muốn hủy đơn đặt vé này không?')) return;
        setCancellingId(ticketId);
        try {
            await cancelTicket(ticketId);
            // Cap nhat trang thai tren giao dien thay vi goi lai API
            setTickets(prev => prev.map(t =>
                t.id === ticketId
                    ? { ...t, status: 'CANCELLED', paymentStatus: t.paymentStatus === 'PAID' ? 'PAID' : 'FAILED' }
                    : t
            ));
        } catch (e) {
            alert('Không thể hủy vé: ' + e.message);
        } finally {
            setCancellingId(null);
        }
    };

    const handlePayNow = async (ticket) => {
        setPayingId(ticket.id);
        try {
            if (ticket.movieId) {
                sessionStorage.setItem('lastBookingMovieId', String(ticket.movieId));
            }
            const res = await createVNPayUrl(ticket.id);
            if (res?.paymentUrl) {
                window.location.href = res.paymentUrl;
                return;
            }
            throw new Error('Không nhận được liên kết thanh toán VNPay');
        } catch (e) {
            alert('Không thể thanh toán: ' + e.message);
        } finally {
            setPayingId(null);
        }
    };

    const filteredTickets = filter === 'all'
        ? tickets
        : tickets.filter(t => t.status === filter);

    const confirmedCount = tickets.filter(t => t.status === 'CONFIRMED').length;
    const pendingCount = tickets.filter(t => t.status === 'PENDING_PAYMENT').length;
    const cancelledCount = tickets.filter(t => t.status === 'CANCELLED').length;

    const vnNowIso = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString();
    const todayVN = vnNowIso.slice(0, 10);
    const currentTimeVN = vnNowIso.slice(11, 16);

    return (
        <div className="min-h-screen flex flex-col bg-surface-base text-ink-primary font-sans transition-colors duration-200">
            <Navbar />

            <main className="w-full flex-1 max-w-5xl mx-auto px-4 sm:px-8 lg:px-12 pt-6 pb-16">
                <button
                    onClick={() => navigate(-1)}
                    className="flex items-center gap-2 text-xs font-mono text-ink-secondary hover:text-brand-text transition mb-5 cursor-pointer"
                >
                    <ArrowLeft size={16} /> Quay lại
                </button>

                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8 pb-5 border-b border-line-subtle">
                    <div>
                        <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-ink-primary flex items-center gap-3">
                            <Ticket size={28} className="text-[#ffb800]" />
                            Vé của tôi
                        </h1>
                        <p className="text-ink-secondary text-sm mt-1 font-mono">Lịch sử đặt vé xem phim</p>
                    </div>

                    <button
                        onClick={loadTickets}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-subtle border border-line-subtle text-xs text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle-hover transition cursor-pointer font-mono"
                    >
                        <RefreshCw size={13} /> Làm mới
                    </button>
                </div>

                {/* Thong ke so luong ve */}
                {!loading && tickets.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
                        {[
                            { label: 'Tổng vé', value: tickets.length, color: 'text-ink-primary' },
                            { label: 'Đã xác nhận', value: confirmedCount, color: 'text-green-600 dark:text-green-400' },
                            { label: 'Chờ thanh toán', value: pendingCount, color: 'text-amber-600 dark:text-amber-400' },
                            { label: 'Đã hủy', value: cancelledCount, color: 'text-red-600 dark:text-red-400' },
                        ].map(stat => (
                            <div key={stat.label} className="p-3 rounded-xl bg-surface-elevated border border-line-subtle text-center">
                                <p className={`text-2xl font-black font-mono ${stat.color}`}>{stat.value}</p>
                                <p className="text-xs text-ink-muted mt-0.5">{stat.label}</p>
                            </div>
                        ))}
                    </div>
                )}

                {/* Bo loc trang thai ve */}
                {!loading && tickets.length > 0 && (
                    <div className="flex flex-wrap gap-2 mb-5">
                        {[
                            { key: 'all', label: 'Tất cả' },
                            { key: 'CONFIRMED', label: 'Đã xác nhận' },
                            { key: 'PENDING_PAYMENT', label: 'Chờ thanh toán' },
                            { key: 'CANCELLED', label: 'Đã hủy' },
                        ].map(tab => (
                            <button key={tab.key}
                                onClick={() => setFilter(tab.key)}
                                className={`px-4 py-1.5 rounded-lg text-xs font-mono transition cursor-pointer ${filter === tab.key
                                    ? 'bg-[#ffb800] text-[#09090A] font-bold'
                                    : 'bg-surface-subtle text-ink-secondary hover:bg-surface-subtle-hover border border-line-subtle'}`}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                )}

                {loading && (
                    <div className="flex flex-col items-center justify-center py-24 gap-3">
                        <Loader2 size={36} className="animate-spin text-[#ffb800]" />
                        <p className="text-ink-muted text-sm font-mono">Đang tải lịch sử vé...</p>
                    </div>
                )}

                {!loading && error && (
                    <div className="flex flex-col items-center gap-4 py-16">
                        <div className="flex items-center gap-3 p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-sm">
                            <AlertCircle size={18} /> {error}
                        </div>
                        <button
                            onClick={loadTickets}
                            className="px-4 py-2 rounded-xl bg-[#ffb800] hover:bg-[#ffc72c] text-[#09090A] font-bold text-sm cursor-pointer transition-colors"
                        >
                            Thử lại
                        </button>
                    </div>
                )}

                {!loading && !error && tickets.length === 0 && (
                    <div className="flex flex-col items-center justify-center py-24 gap-5 text-center">
                        <div className="w-20 h-20 rounded-full bg-surface-subtle border border-line-subtle flex items-center justify-center">
                            <Ticket size={36} className="text-ink-muted" />
                        </div>
                        <div>
                            <p className="text-ink-primary font-bold text-lg">Bạn chưa có vé nào</p>
                            <p className="text-ink-muted text-sm mt-1">Hãy đặt vé để xem các bộ phim đang chiếu!</p>
                        </div>
                        <button
                            onClick={() => navigate('/movies?status=released')}
                            className="px-6 py-2.5 rounded-xl bg-[#ffb800] hover:bg-[#ffc72c] text-[#09090A] font-bold text-sm transition-colors cursor-pointer"
                        >
                            Khám phá phim đã phát hành
                        </button>
                    </div>
                )}

                {/* Danh sach ve */}
                {!loading && !error && filteredTickets.length > 0 && (
                    <div className="space-y-4">
                        {filteredTickets.map(ticket => {
                            const isConfirmed = ticket.status === 'CONFIRMED';
                            const isPending = ticket.status === 'PENDING_PAYMENT';
                            const isShowtimePast = ticket.date
                                ? (ticket.date < todayVN || (ticket.date === todayVN && (ticket.startTime || '23:59') <= currentTimeVN))
                                : false;

                            return (
                                <div key={ticket.id}
                                    className={`rounded-2xl border overflow-hidden transition-all ${isConfirmed && !isShowtimePast
                                        ? 'border-green-500/30 bg-green-500/[0.04] dark:bg-green-500/[0.03]'
                                        : isPending
                                            ? 'border-amber-500/35 bg-amber-500/[0.05] dark:bg-amber-500/[0.03]'
                                            : 'border-line-subtle bg-surface-elevated'}`}
                                >
                                    <div className="flex flex-col sm:flex-row gap-4 p-4">
                                        {ticket.moviePoster && (
                                            <div className="shrink-0">
                                                <img
                                                    src={getPosterUrl(ticket.moviePoster, 'w154')}
                                                    alt={ticket.movieTitle}
                                                    className="w-16 h-24 sm:w-20 sm:h-28 object-cover rounded-xl shadow-lg"
                                                />
                                            </div>
                                        )}

                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-start justify-between gap-2 flex-wrap">
                                                <div>
                                                    <h3 className="text-ink-primary font-bold text-base leading-snug">
                                                        {ticket.movieTitle}
                                                    </h3>
                                                    <p className="text-[10px] font-mono text-ink-muted mt-0.5">
                                                        Mã vé: <span className="text-brand-text font-semibold">{ticket.qrCode}</span>
                                                        {ticket.paymentMethod && (
                                                            <span className="ml-2 px-1.5 py-0.5 rounded bg-blue-500/10 dark:bg-blue-500/15 border border-blue-500/30 text-blue-600 dark:text-blue-400 text-[10px] font-mono">
                                                                💳 {ticket.paymentMethod}{' '}
                                                                {ticket.paymentStatus === 'PAID'
                                                                    ? '• Đã thanh toán'
                                                                    : ticket.paymentStatus === 'FAILED'
                                                                        ? '• Thất bại'
                                                                        : '• Chưa thanh toán'}
                                                            </span>
                                                        )}
                                                    </p>
                                                </div>
                                                <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold font-mono shrink-0 ${isConfirmed
                                                        ? 'bg-green-500/15 text-green-700 dark:text-green-400 border border-green-500/30'
                                                        : isPending
                                                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30'
                                                            : 'bg-red-500/15 text-red-700 dark:text-red-400 border border-red-500/30'
                                                    }`}>
                                                    {isConfirmed ? <CheckCircle size={12} /> : isPending ? <Clock size={12} /> : <XCircle size={12} />}
                                                    {isConfirmed ? 'Đã xác nhận' : isPending ? 'Chờ thanh toán' : 'Đã hủy'}
                                                </div>
                                            </div>

                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-3 text-xs font-mono text-ink-secondary">
                                                <div className="flex items-center gap-1.5">
                                                    <MapPin size={12} className="text-[#ffb800] shrink-0" />
                                                    <span className="truncate">{ticket.cinemaName}</span>
                                                </div>
                                                <div className="flex items-center gap-1.5">
                                                    <Calendar size={12} className="text-[#ffb800] shrink-0" />
                                                    <span>{ticket.date} — {ticket.startTime}</span>
                                                </div>
                                                <div className="flex items-center gap-1.5">
                                                    <Clock size={12} className="text-[#ffb800] shrink-0" />
                                                    <span>{ticket.hallName}</span>
                                                </div>
                                                <div className="flex items-center gap-1.5 text-ink-primary">
                                                    <Ticket size={12} className="text-[#ffb800] shrink-0" />
                                                    <span className="text-ink-primary font-medium">Ghế: {ticket.seats?.map(s => s.code).join(', ')}</span>
                                                </div>
                                            </div>

                                            <div className="flex items-center justify-between gap-2 flex-wrap mt-3 pt-3 border-t border-line-subtle">
                                                <span className="text-brand-text font-black text-base font-mono">
                                                    {formatPrice(ticket.totalAmount)}
                                                </span>

                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span className="text-[10px] text-ink-muted font-mono">
                                                        {new Date(ticket.bookedAt).toLocaleString('vi-VN')}
                                                    </span>

                                                    {isPending && !isShowtimePast && (
                                                        <button
                                                            onClick={() => handlePayNow(ticket)}
                                                            disabled={payingId === ticket.id || cancellingId === ticket.id}
                                                            className="flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-mono font-bold bg-[#ffb800] hover:bg-[#ffc72c] text-[#09090A] transition-colors disabled:opacity-50 cursor-pointer"
                                                        >
                                                            {payingId === ticket.id ? (
                                                                <Loader2 size={12} className="animate-spin" />
                                                            ) : (
                                                                <><CreditCard size={12} /> Thanh toán ngay</>
                                                            )}
                                                        </button>
                                                    )}

                                                    {isPending && (
                                                        <button
                                                            onClick={() => handleCancel(ticket.id)}
                                                            disabled={cancellingId === ticket.id || payingId === ticket.id}
                                                            className="px-3 py-1 rounded-lg text-xs font-mono bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/20 transition disabled:opacity-50 cursor-pointer"
                                                        >
                                                            {cancellingId === ticket.id ? (
                                                                <Loader2 size={12} className="animate-spin" />
                                                            ) : 'Hủy vé'}
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Thanh ma ve trang tri */}
                                    {isConfirmed && (
                                        <div className="flex items-center gap-3 px-4 py-2 bg-surface-subtle border-t border-line-subtle">
                                            <div className="flex gap-0.5">
                                                {Array.from({ length: 20 }, (_, i) => (
                                                    <div key={i} className="rounded-full" style={{
                                                        width: i % 2 === 0 ? '3px' : '2px',
                                                        height: '20px',
                                                        background: i % 3 === 0 ? '#ffb800' : 'var(--border-strong)',
                                                    }} />
                                                ))}
                                            </div>
                                            <span className="text-[10px] font-mono text-ink-muted">{ticket.qrCode}</span>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </main>

            <Footer />
        </div>
    );
}
