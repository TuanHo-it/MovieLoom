import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import {
    CheckCircle,
    XCircle,
    Loader2,
    Ticket,
    Calendar,
    Clock,
    MapPin,
    ArrowRight,
    Home,
    CreditCard,
    AlertTriangle,
    RotateCcw,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import { verifyVNPayReturn, formatPrice, formatDateVN } from '../services/bookingService';

export default function PaymentReturnPage() {
    const location = useLocation();
    const navigate = useNavigate();

    const [status, setStatus] = useState('loading'); // Trang thai: loading, success, failed, error
    const [result, setResult] = useState(null);
    const [errorMsg, setErrorMsg] = useState('');

    useEffect(() => {
        window.scrollTo(0, 0);

        if (!location.search) {
            setStatus('error');
            setErrorMsg('Không tìm thấy thông tin giao dịch phản hồi từ VNPay.');
            return;
        }

        const handleVerify = async () => {
            try {
                const data = await verifyVNPayReturn(location.search);
                if (data.success && data.isSuccess) {
                    setStatus('success');
                    setResult(data);
                } else {
                    setStatus('failed');
                    setErrorMsg(data.error || 'Giao dịch thanh toán không thành công hoặc đã bị hủy.');
                    setResult(data);
                }
            } catch (err) {
                console.error('Payment verify error:', err);
                setStatus('error');
                setErrorMsg(err.message || 'Lỗi khi xác thực kết quả thanh toán từ VNPay.');
            }
        };

        handleVerify();
    }, [location.search]);

    const booking = result?.booking;
    const tx = result?.transaction;
    const targetMovieId = result?.movieId || result?.booking?.movieId || sessionStorage.getItem('lastBookingMovieId');
    const movieTitle = result?.movieTitle || result?.booking?.movieTitle;

    const handleRetry = () => {
        if (targetMovieId) {
            navigate(`/movie/${targetMovieId}`, { replace: true, state: { openBooking: true } });
        } else {
            navigate('/movies', { replace: true });
        }
    };

    return (
        <div className="min-h-screen bg-surface-base text-ink-primary font-sans flex flex-col">
            <Navbar />

            <div className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-10 flex flex-col justify-center">
                {/* Dang xac thuc giao dich */}
                {status === 'loading' && (
                    <div className="flex flex-col items-center justify-center py-16 text-center space-y-4">
                        <div className="relative">
                            <div className="w-20 h-20 rounded-full border-4 border-[#ffb800]/20 border-t-[#ffb800] animate-spin" />
                            <CreditCard className="absolute inset-0 m-auto text-brand-text" size={28} />
                        </div>
                        <h2 className="text-xl font-bold text-ink-primary">Đang xác thực giao dịch với VNPay...</h2>
                        <p className="text-ink-muted text-sm font-mono">Vui lòng chờ trong giây lát, không tắt trình duyệt.</p>
                    </div>
                )}

                {/* Thanh toan thanh cong */}
                {status === 'success' && booking && (
                    <div className="space-y-6">
                        <div className="text-center space-y-3">
                            <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-green-500/15 border border-green-500/30 text-green-600 dark:text-green-400 shadow-lg shadow-green-500/10 mb-1">
                                <CheckCircle size={44} />
                            </div>
                            <span className="inline-block px-3 py-1 rounded-full bg-green-500/10 border border-green-500/25 text-green-600 dark:text-green-400 text-xs font-mono font-bold">
                                GIAO DỊCH THÀNH CÔNG • VNPAY
                            </span>
                            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-ink-primary">
                                Thanh Toán & Đặt Vé Thành Công!
                            </h1>
                            <p className="text-ink-muted text-sm font-mono">
                                Vé xem phim của bạn đã được thanh toán và kích hoạt trên hệ thống.
                            </p>
                        </div>

                        {/* Thong tin chi tiet ve */}
                        <div className="rounded-2xl border border-line-subtle bg-surface-elevated backdrop-blur-md overflow-hidden shadow-2xl light:shadow-black/10">
                            <div className="p-5 sm:p-6 bg-surface-subtle border-b border-line-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                <div>
                                    <span className="text-xs text-brand-text font-mono font-bold uppercase tracking-wider">
                                        Mã Đặt Vé
                                    </span>
                                    <h3 className="text-2xl font-black font-mono text-ink-primary tracking-wider mt-0.5">
                                        {booking.qrCode || booking.id}
                                    </h3>
                                </div>
                                <div className="text-left sm:text-right">
                                    <p className="text-xs text-ink-muted font-mono">Tổng thanh toán</p>
                                    <p className="text-2xl font-black text-brand-text font-mono">
                                        {formatPrice(booking.totalAmount)}
                                    </p>
                                </div>
                            </div>

                            <div className="p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm font-mono border-b border-line-subtle">
                                <div className="space-y-3">
                                    <div>
                                        <p className="text-xs text-ink-muted">Phim</p>
                                        <p className="font-bold text-ink-primary text-base">{booking.movieTitle}</p>
                                    </div>
                                    <div className="flex items-start gap-2">
                                        <MapPin size={16} className="text-brand-text shrink-0 mt-0.5" />
                                        <div>
                                            <p className="text-xs text-ink-muted">Rạp chiếu</p>
                                            <p className="text-ink-secondary">{booking.cinemaName}</p>
                                            <p className="text-xs text-ink-muted">{booking.hallName} • {booking.hallType}</p>
                                        </div>
                                    </div>
                                </div>

                                <div className="space-y-3">
                                    <div className="flex items-start gap-2">
                                        <Calendar size={16} className="text-brand-text shrink-0 mt-0.5" />
                                        <div>
                                            <p className="text-xs text-ink-muted">Suất chiếu</p>
                                            <p className="text-ink-secondary">{booking.startTime} — {booking.date ? formatDateVN(booking.date) : ''}</p>
                                        </div>
                                    </div>
                                    <div>
                                        <p className="text-xs text-ink-muted mb-1">Ghế đã đặt ({booking.seats?.length} ghế)</p>
                                        <div className="flex flex-wrap gap-1.5">
                                            {booking.seats?.map(seat => (
                                                <span key={seat.code} className="px-2.5 py-0.5 rounded bg-brand-soft text-brand-text font-bold text-xs">
                                                    {seat.code}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Thong tin giao dich VNPay */}
                            <div className="px-5 py-4 bg-surface-overlay/70 text-xs font-mono text-ink-muted flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <span>Mã GD VNPay: </span>
                                    <span className="text-ink-primary font-bold">{tx?.transactionNo || booking.paymentTransactionNo || '—'}</span>
                                </div>
                                <div>
                                    <span>Ngân hàng: </span>
                                    <span className="text-ink-primary font-bold">{tx?.bankCode || booking.paymentBankCode || 'NCB'}</span>
                                </div>
                                <div>
                                    <span>Thời gian: </span>
                                    <span className="text-ink-secondary">
                                        {booking.paymentTime ? new Date(booking.paymentTime).toLocaleString('vi-VN') : new Date().toLocaleString('vi-VN')}
                                    </span>
                                </div>
                            </div>
                        </div>

                        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2">
                            <Link
                                to="/my-tickets"
                                className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#ffb800] text-black font-bold text-sm hover:bg-[#ffd34d] transition flex items-center justify-center gap-2 shadow-lg shadow-[#ffb800]/20"
                            >
                                <Ticket size={18} /> Xem Vé Của Tôi
                            </Link>
                            <Link
                                to="/"
                                className="w-full sm:w-auto px-6 py-3 rounded-xl bg-surface-subtle border border-line-subtle text-ink-secondary text-sm hover:bg-surface-subtle-hover hover:text-ink-primary transition flex items-center justify-center gap-2"
                            >
                                <Home size={18} /> Về Trang Chủ
                            </Link>
                        </div>
                    </div>
                )}

                {/* Thanh toan that bai hoac da huy */}
                {status === 'failed' && (
                    <div className="max-w-md mx-auto text-center space-y-6 py-8">
                        <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-red-500/15 border border-red-500/30 text-red-500 dark:text-red-400 shadow-lg shadow-red-500/10">
                            <XCircle size={44} />
                        </div>

                        <div className="space-y-2">
                            <span className="inline-block px-3 py-1 rounded-full bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 text-xs font-mono font-bold">
                                GIAO DỊCH KHÔNG THÀNH CÔNG
                            </span>
                            <h2 className="text-2xl font-black text-ink-primary">Thanh Toán Chưa Hoàn Tất</h2>
                            <p className="text-ink-muted text-sm font-mono">{errorMsg}</p>
                        </div>

                        {booking?.status === 'CANCELLED' && (
                            <div className="p-4 rounded-xl bg-brand-soft border border-brand-border text-brand-text text-xs font-mono text-left flex items-start gap-3">
                                <AlertTriangle size={18} className="shrink-0 mt-0.5 text-brand-text" />
                                <span>
                                    Đơn đặt vé đã được tự động hủy và các ghế bạn chọn đã được giải phóng trở lại trạng thái trống để bạn có thể chọn lại.
                                </span>
                            </div>
                        )}

                        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                            <button
                                onClick={handleRetry}
                                className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-[#ffb800] hover:bg-[#ffc72c] text-[#09090A] font-bold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                            >
                                <RotateCcw size={16} /> Thử Lại
                            </button>
                            <Link
                                to="/"
                                className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-surface-subtle hover:bg-surface-subtle-hover border border-line-subtle hover:border-line-strong text-ink-secondary hover:text-ink-primary text-sm transition-colors flex items-center justify-center gap-2"
                            >
                                <Home size={18} /> Về Trang Chủ
                            </Link>
                        </div>
                    </div>
                )}

                {/* Loi xac thuc giao dich */}
                {status === 'error' && (
                    <div className="max-w-md mx-auto text-center space-y-6 py-8">
                        <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-brand-soft border border-brand-border text-brand-text">
                            <AlertTriangle size={44} />
                        </div>
                        <div>
                            <h2 className="text-xl font-bold text-ink-primary">Lỗi Xác Thực Giao Dịch</h2>
                            <p className="text-ink-muted text-sm font-mono mt-2">{errorMsg}</p>
                        </div>
                        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                            {targetMovieId && (
                                <button
                                    onClick={handleRetry}
                                    className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-[#ffb800] hover:bg-[#ffc72c] text-[#09090A] font-bold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                                >
                                    <RotateCcw size={16} /> Quay Về Trang Phim
                                </button>
                            )}
                            <Link
                                to="/"
                                className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-surface-subtle hover:bg-surface-subtle-hover border border-line-subtle hover:border-line-strong text-ink-secondary hover:text-ink-primary text-sm transition-colors"
                            >
                                <Home size={16} /> Về Trang Chủ
                            </Link>
                        </div>
                    </div>
                )}
            </div>

            <Footer />
        </div>
    );
}
