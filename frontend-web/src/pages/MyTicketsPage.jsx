import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Ticket, ArrowLeft, Clock, MapPin, Calendar,
    CheckCircle, XCircle, Loader2, AlertCircle, RefreshCw, CreditCard
} from 'lucide-react';
import Navbar from '../components/Navbar';
import { getMyTickets, cancelTicket, createVNPayUrl, formatPrice } from '../services/bookingService';
import { getPosterUrl } from '../utils/movieHelper';

export default function MyTicketsPage() {
    const navigate = useNavigate();
    const [tickets, setTickets] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [cancellingId, setCancellingId] = useState(null);
    const [payingId, setPayingId] = useState(null);
    const [filter, setFilter] = useState('all'); // all | CONFIRMED | PENDING_PAYMENT | CANCELLED

    const loadTickets = async () => {
        setLoading(true);
        setError(null);
        try {
            const authToken = localStorage.getItem('authToken');
            if (!authToken) {
                navigate('/login');
                return;
            }
            const data = await getMyTickets();
            setTickets(data.bookings || []);
        } catch (e) {
            setError(e.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        loadTickets();
    }, []);

    const handleCancel = async (ticketId) => {
        if (!window.confirm('Bạn có chắc muốn hủy đơn đặt vé này không?')) return;
        setCancellingId(ticketId);
        try {
            await cancelTicket(ticketId);
            // Cập nhật local state thay vì gọi lại API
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
        <div className="min-h-screen bg-[#09090A] text-white font-sans">
            <Navbar />

            <div className="max-w-5xl mx-auto px-4 sm:px-8 lg:px-12 pt-6 pb-16">
                {/* Header */}
                <button
                    onClick={() => navigate(-1)}
                    className="flex items-center gap-2 text-xs font-mono text-gray-400 hover:text-[#ffb800] transition mb-5 cursor-pointer"
                >
                    <ArrowLeft size={16} /> Quay lại
                </button>

                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8 pb-5 border-b border-white/10">
                    <div>
                        <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center gap-3">
                            <Ticket size={28} className="text-[#ffb800]" />
                            Vé của tôi
                        </h1>
                        <p className="text-gray-400 text-sm mt-1 font-mono">Lịch sử đặt vé xem phim</p>
                    </div>

                    <button
                        onClick={loadTickets}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs text-gray-400 hover:text-white hover:bg-white/10 transition cursor-pointer font-mono"
                    >
                        <RefreshCw size={13} /> Làm mới
                    </button>
                </div>

                {/* Stats */}
                {!loading && tickets.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
                        {[
                            { label: 'Tổng vé', value: tickets.length, color: 'text-white' },
                            { label: 'Đã xác nhận', value: confirmedCount, color: 'text-green-400' },
                            { label: 'Chờ thanh toán', value: pendingCount, color: 'text-amber-400' },
                            { label: 'Đã hủy', value: cancelledCount, color: 'text-red-400' },
                        ].map(stat => (
                            <div key={stat.label} className="p-3 rounded-xl bg-white/[0.03] border border-white/10 text-center">
                                <p className={`text-2xl font-black font-mono ${stat.color}`}>{stat.value}</p>
                                <p className="text-xs text-gray-500 mt-0.5">{stat.label}</p>
                            </div>
                        ))}
                    </div>
                )}

                {/* Filter tabs */}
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
                                    ? 'bg-[#ffb800] text-black font-bold'
                                    : 'bg-white/5 text-gray-400 hover:bg-white/10 border border-white/10'}`}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                )}

                {/* Loading */}
                {loading && (
                    <div className="flex flex-col items-center justify-center py-24 gap-3">
                        <Loader2 size={36} className="animate-spin text-[#ffb800]" />
                        <p className="text-gray-500 text-sm font-mono">Đang tải lịch sử vé...</p>
                    </div>
                )}

                {/* Error */}
                {!loading && error && (
                    <div className="flex flex-col items-center gap-4 py-16">
                        <div className="flex items-center gap-3 p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm">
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

                {/* Empty state */}
                {!loading && !error && tickets.length === 0 && (
                    <div className="flex flex-col items-center justify-center py-24 gap-5 text-center">
                        <div className="w-20 h-20 rounded-full bg-white/5 flex items-center justify-center">
                            <Ticket size={36} className="text-gray-600" />
                        </div>
                        <div>
                            <p className="text-white font-bold text-lg">Bạn chưa có vé nào</p>
                            <p className="text-gray-500 text-sm mt-1">Hãy đặt vé để xem các bộ phim đang chiếu!</p>
                        </div>
                        <button
                            onClick={() => navigate('/movies')}
                            className="px-6 py-2.5 rounded-xl bg-[#ffb800] hover:bg-[#ffc72c] text-[#09090A] font-bold text-sm transition-colors cursor-pointer"
                        >
                            Khám phá phim đang chiếu
                        </button>
                    </div>
                )}

                {/* Tickets list */}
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
                                        ? 'border-green-500/20 bg-green-500/[0.03]'
                                        : isPending
                                            ? 'border-amber-500/25 bg-amber-500/[0.03]'
                                            : 'border-white/8 bg-white/[0.02]'}`}
                                >
                                    <div className="flex flex-col sm:flex-row gap-4 p-4">
                                        {/* Poster */}
                                        {ticket.moviePoster && (
                                            <div className="shrink-0">
                                                <img
                                                    src={getPosterUrl(ticket.moviePoster, 'w154')}
                                                    alt={ticket.movieTitle}
                                                    className="w-16 h-24 sm:w-20 sm:h-28 object-cover rounded-xl shadow-lg"
                                                />
                                            </div>
                                        )}

                                        {/* Info */}
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-start justify-between gap-2 flex-wrap">
                                                <div>
                                                    <h3 className="text-white font-bold text-base leading-snug">
                                                        {ticket.movieTitle}
                                                    </h3>
                                                    <p className="text-[10px] font-mono text-gray-500 mt-0.5">
                                                        Mã vé: <span className="text-[#ffb800]">{ticket.qrCode}</span>
                                                        {ticket.paymentMethod && (
                                                            <span className="ml-2 px-1.5 py-0.5 rounded bg-blue-500/15 border border-blue-500/30 text-blue-400 text-[10px] font-mono">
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
                                                <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold font-mono shrink-0 ${
                                                    isConfirmed
                                                        ? 'bg-green-500/15 text-green-400 border border-green-500/30'
                                                        : isPending
                                                            ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                                                            : 'bg-red-500/15 text-red-400 border border-red-500/30'
                                                }`}>
                                                    {isConfirmed ? <CheckCircle size={12} /> : isPending ? <Clock size={12} /> : <XCircle size={12} />}
                                                    {isConfirmed ? 'Đã xác nhận' : isPending ? 'Chờ thanh toán' : 'Đã hủy'}
                                                </div>
                                            </div>

                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-3 text-xs font-mono text-gray-400">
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
                                                <div className="flex items-center gap-1.5 text-white">
                                                    <Ticket size={12} className="text-[#ffb800] shrink-0" />
                                                    <span className="text-gray-300">Ghế: {ticket.seats?.map(s => s.code).join(', ')}</span>
                                                </div>
                                            </div>

                                            <div className="flex items-center justify-between gap-2 flex-wrap mt-3 pt-3 border-t border-white/10">
                                                <span className="text-[#ffb800] font-black text-base font-mono">
                                                    {formatPrice(ticket.totalAmount)}
                                                </span>

                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span className="text-[10px] text-gray-600 font-mono">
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
                                                            className="px-3 py-1 rounded-lg text-xs font-mono bg-red-500/10 border border-red-500/30 text-red-400 hover:bg-red-500/20 transition disabled:opacity-50 cursor-pointer"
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

                                    {/* QR Code bar (decorative) */}
                                    {isConfirmed && (
                                        <div className="flex items-center gap-3 px-4 py-2 bg-white/[0.02] border-t border-white/10">
                                            <div className="flex gap-0.5">
                                                {Array.from({ length: 20 }, (_, i) => (
                                                    <div key={i} className="rounded-full" style={{
                                                        width: i % 2 === 0 ? '3px' : '2px',
                                                        height: '20px',
                                                        background: i % 3 === 0 ? '#ffb800' : 'rgba(255,255,255,0.15)',
                                                    }} />
                                                ))}
                                            </div>
                                            <span className="text-[10px] font-mono text-gray-600">{ticket.qrCode}</span>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            <footer className="border-t border-white/10 bg-[#09090A] py-6 text-center text-xs font-mono text-[#828290]">
                © 2026 MOVIESTREAM — TICKET MANAGEMENT SYSTEM
            </footer>
        </div>
    );
}
