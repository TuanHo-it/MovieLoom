import { catalogScore } from '../utils/movieStatus';
import React, { useState, useEffect } from 'react';
import {
    X, MapPin, Clock, ChevronRight, ChevronLeft,
    Ticket, CheckCircle, Loader2, AlertCircle, Building2,
    Calendar, Monitor, Star, CreditCard, RefreshCw
} from 'lucide-react';
import {
    getCinemas, getShowtimes, getSeats, bookTicket, createVNPayUrl,
    getNext7Days, formatDateVN, formatPrice, SEAT_TYPE_CONFIG
} from '../services/bookingService';
import { getPosterUrl } from '../utils/movieHelper';
import { getValidToken } from '../utils/authHelper';

const STEPS = [
    { id: 1, label: 'Chọn rạp' },
    { id: 2, label: 'Chọn suất' },
    { id: 3, label: 'Chọn ghế' },
    { id: 4, label: 'Xác nhận' },
];

const BRAND_COLORS = {
    CGV: { bg: 'bg-red-600', text: 'text-red-400', border: 'border-red-500/40' },
    Galaxy: { bg: 'bg-orange-500', text: 'text-orange-400', border: 'border-orange-500/40' },
    Lotte: { bg: 'bg-red-700', text: 'text-red-300', border: 'border-red-600/40' },
    Beta: { bg: 'bg-blue-600', text: 'text-blue-400', border: 'border-blue-500/40' },
};

export default function BookingModal({ movie, onClose }) {
    const [step, setStep] = useState(1);

    const [cinemas, setCinemas] = useState([]);
    const [cinemasLoading, setCinemasLoading] = useState(true);
    const [cinemasError, setCinemasError] = useState(null);
    const [selectedCity, setSelectedCity] = useState('all');
    const [selectedCinema, setSelectedCinema] = useState(null);

    const [selectedDate, setSelectedDate] = useState(getNext7Days()[0]);
    const [showtimes, setShowtimes] = useState([]);
    const [showtimesLoading, setShowtimesLoading] = useState(false);
    const [showtimesError, setShowtimesError] = useState(false);
    const [selectedShowtime, setSelectedShowtime] = useState(null);

    const [seats, setSeats] = useState([]);
    const [seatsLoading, setSeatsLoading] = useState(false);
    const [selectedSeats, setSelectedSeats] = useState([]);

    const [booking, setBooking] = useState(false);
    const [bookingResult, setBookingResult] = useState(null);
    const [pendingPaymentInfo, setPendingPaymentInfo] = useState(null);
    const [retryingPayment, setRetryingPayment] = useState(false);
    const [bookingError, setBookingError] = useState(null);

    const days = getNext7Days();

    // Tai danh sach rap theo phim
    useEffect(() => {
        const load = async () => {
            setCinemasLoading(true);
            setCinemasError(null);
            try {
                const data = await getCinemas({ movieId: movie.id });
                setCinemas(data.cinemas || []);
            } catch (e) {
                setCinemasError(e.message);
            } finally {
                setCinemasLoading(false);
            }
        };
        load();
    }, [movie.id]);

    // Ticket Service đã lọc suất theo giờ Việt Nam. Bỏ qua phản hồi của ngày hoặc rạp cũ.
    useEffect(() => {
        if (!selectedCinema || step !== 2) return;
        let active = true;
        setShowtimesLoading(true);
        setShowtimesError(false);
        setShowtimes([]);
        setSelectedSeats([]);
        setSeats([]);
        setBookingError(null);
        setSelectedShowtime(null);
        getShowtimes(selectedCinema.id, movie.id, selectedDate)
            .then(data => { if (active) setShowtimes(data.showtimes || []); })
            .catch(() => { if (active) setShowtimesError(true); })
            .finally(() => { if (active) setShowtimesLoading(false); });
        return () => { active = false; };
    }, [selectedCinema, selectedDate, step, movie.id]);

    useEffect(() => {
        if (!selectedShowtime) return;
        let active = true;
        setSeatsLoading(true);
        setSeats([]);
        setSelectedSeats([]);
        getSeats(selectedShowtime.id)
            .then(data => { if (active) setSeats(data.seats || []); })
            .catch(() => { if (active) setSeats([]); })
            .finally(() => { if (active) setSeatsLoading(false); });
        return () => { active = false; };
    }, [selectedShowtime]);

    const toggleSeat = (seat) => {
        if (seat.status === 'BOOKED' || seatsLoading) return;
        setSelectedSeats(prev => {
            const exists = prev.find(s => s.code === seat.code);
            if (exists) return prev.filter(s => s.code !== seat.code);
            if (prev.length >= 8) return prev; // toi da 8 ghe
            return [...prev, seat];
        });
    };

    // Xac nhan dat ve va chuyen sang thanh toan
    const handleConfirmBooking = async () => {
        setBooking(true);
        setBookingError(null);
        try {
            const token = getValidToken();
            if (!token) throw new Error('Bạn cần đăng nhập để đặt vé');

            const payload = {
                movieId: movie.id,
                movieTitle: movie.title,
                moviePoster: movie.posterPath,
                showtimeId: selectedShowtime.id,
                cinemaId: selectedCinema.id,
                cinemaName: selectedCinema.name,
                hallName: selectedShowtime.hallName,
                hallType: selectedShowtime.hallType,
                date: selectedShowtime.date,
                startTime: selectedShowtime.startTime,
                endTime: selectedShowtime.endTime,
                seats: selectedSeats,
                totalAmount: selectedSeats.reduce((sum, s) => sum + s.price, 0),
                paymentMethod: 'VNPAY',
                returnUrl: `${window.location.origin}/payment-return`,
            };

            const result = await bookTicket(payload);
            if (result.paymentUrl) {
                // Luu movieId de quay lai dung trang phim neu huy thanh toan
                if (movie?.id) {
                    sessionStorage.setItem('lastBookingMovieId', String(movie.id));
                }
                window.location.href = result.paymentUrl;
                return;
            }
            if (payload.paymentMethod === 'VNPAY') {
                setPendingPaymentInfo({
                    booking: result.booking,
                    message: result.paymentStatusMessage || 'Đơn giữ ghế đã được tạo nhưng chưa lấy được liên kết thanh toán VNPay.',
                });
                return;
            }
            setBookingResult(result.booking);
        } catch (e) {
            setBookingError(e.message);
        } finally {
            setBooking(false);
        }
    };

    const handleRetryPaymentUrl = async () => {
        if (!pendingPaymentInfo?.booking?.id) return;
        setRetryingPayment(true);
        setBookingError(null);
        try {
            if (movie?.id) {
                sessionStorage.setItem('lastBookingMovieId', String(movie.id));
            }
            const res = await createVNPayUrl(pendingPaymentInfo.booking.id);
            if (res?.paymentUrl) {
                window.location.href = res.paymentUrl;
                return;
            }
            throw new Error('Chưa nhận được liên kết thanh toán VNPay. Vui lòng thử lại sau.');
        } catch (e) {
            setBookingError(e.message);
        } finally {
            setRetryingPayment(false);
        }
    };

    const score = catalogScore(movie);
    const totalAmount = selectedSeats.reduce((sum, s) => sum + s.price, 0);
    const filteredCinemas = selectedCity === 'all'
        ? cinemas
        : cinemas.filter(c => c.city === selectedCity);
    const cities = [...new Set(cinemas.map(c => c.city))];

    // Gom nhom ghe theo hang
    const seatsByRow = seats.reduce((acc, seat) => {
        if (!acc[seat.row]) acc[seat.row] = [];
        acc[seat.row].push(seat);
        return acc;
    }, {});

    // Khoa cuon nen khi mo modal
    useEffect(() => {
        document.body.style.overflow = 'hidden';
        return () => { document.body.style.overflow = ''; };
    }, []);

    return (
        <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 dark:bg-black/85 backdrop-blur-sm"
            onClick={(e) => e.target === e.currentTarget && onClose()}
        >
            <div className="relative w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl overflow-hidden bg-surface-elevated border border-line-strong text-ink-primary shadow-2xl">

                {/* Tieu de modal */}
                <div className="flex items-center gap-4 px-6 py-4 border-b border-line-subtle shrink-0">
                    {movie.posterPath && (
                        <img
                            src={getPosterUrl(movie.posterPath, 'w92')}
                            alt={movie.title}
                            className="w-10 h-14 object-cover rounded-lg shadow-lg"
                        />
                    )}
                    <div className="flex-1 min-w-0">
                        <h2 className="text-ink-primary font-bold text-base truncate">{movie.title}</h2>
                        <p className="text-xs text-ink-secondary font-mono mt-0.5">Đặt vé xem phim</p>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-2 rounded-xl bg-surface-subtle hover:bg-surface-subtle-hover text-ink-secondary hover:text-ink-primary transition cursor-pointer"
                    >
                        <X size={18} />
                    </button>
                </div>

                {/* Thanh tien trinh cac buoc */}
                {!bookingResult && !pendingPaymentInfo && (
                    <div className="flex items-center gap-0 px-6 py-3 border-b border-line-subtle shrink-0 overflow-x-auto">
                        {STEPS.map((s, idx) => (
                            <React.Fragment key={s.id}>
                                <div className="flex items-center gap-1.5 shrink-0">
                                    <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold font-mono transition-all
                                        ${step > s.id ? 'bg-[#ffb800] text-[#09090A]' : step === s.id ? 'bg-brand-soft border border-brand-border text-brand-text' : 'bg-surface-subtle border border-line-subtle text-ink-muted'}`}>
                                        {step > s.id ? '✓' : s.id}
                                    </div>
                                    <span className={`text-xs font-mono transition-colors ${step === s.id ? 'text-brand-text font-semibold' : step > s.id ? 'text-ink-primary' : 'text-ink-muted'}`}>
                                        {s.label}
                                    </span>
                                </div>
                                {idx < STEPS.length - 1 && (
                                    <div className={`flex-1 mx-2 h-px min-w-[20px] transition-colors ${step > s.id ? 'bg-[#ffb800]/60' : 'bg-line-subtle'}`} />
                                )}
                            </React.Fragment>
                        ))}
                    </div>
                )}

                {/* Noi dung tung buoc */}
                <div className="flex-1 overflow-y-auto p-6">

                    {/* Buoc 1: Chon rap */}
                    {step === 1 && (
                        <div className="space-y-4">
                            <div className="flex items-center justify-between flex-wrap gap-2">
                                <h3 className="text-ink-primary font-bold text-sm flex items-center gap-2">
                                    <Building2 size={16} className="text-[#ffb800]" /> Chọn rạp chiếu phim
                                </h3>
                                {/* Loc theo thanh pho */}
                                <div className="flex items-center gap-1.5 flex-wrap">
                                    <button
                                        onClick={() => setSelectedCity('all')}
                                        className={`px-3 py-1 rounded-lg text-xs font-mono transition cursor-pointer ${selectedCity === 'all' ? 'bg-[#ffb800] text-[#09090A] font-bold' : 'bg-surface-subtle text-ink-secondary hover:bg-surface-subtle-hover border border-line-subtle'}`}
                                    >Tất cả</button>
                                    {cities.map(city => (
                                        <button key={city}
                                            onClick={() => setSelectedCity(city)}
                                            className={`px-3 py-1 rounded-lg text-xs font-mono transition cursor-pointer ${selectedCity === city ? 'bg-[#ffb800] text-[#09090A] font-bold' : 'bg-surface-subtle text-ink-secondary hover:bg-surface-subtle-hover border border-line-subtle'}`}
                                        >{city.replace('TP. Hồ Chí Minh', 'HCM')}</button>
                                    ))}
                                </div>
                            </div>

                            {cinemasLoading && (
                                <div className="flex items-center justify-center py-16">
                                    <Loader2 size={28} className="animate-spin text-[#ffb800]" />
                                </div>
                            )}

                            {cinemasError && (
                                <div className="flex items-center gap-3 p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-sm">
                                    <AlertCircle size={18} />
                                    <span>{cinemasError}</span>
                                </div>
                            )}

                            {!cinemasLoading && !cinemasError && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    {filteredCinemas.map(cinema => {
                                        const brand = BRAND_COLORS[cinema.brand] || BRAND_COLORS.Beta;
                                        const isSelected = selectedCinema?.id === cinema.id;
                                        return (
                                            <button key={cinema.id}
                                                onClick={() => setSelectedCinema(cinema)}
                                                className={`text-left p-4 rounded-xl border transition-all cursor-pointer group ${isSelected
                                                    ? 'border-[#ffb800] bg-brand-soft'
                                                    : `${brand.border} bg-surface-subtle hover:bg-surface-subtle-hover`}`}
                                            >
                                                <div className="flex items-start justify-between gap-2">
                                                    <div>
                                                        <div className="flex items-center gap-2 mb-1">
                                                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${brand.bg} text-white font-mono`}>
                                                                {cinema.brand}
                                                            </span>
                                                            {isSelected && <CheckCircle size={14} className="text-[#ffb800]" />}
                                                        </div>
                                                        <p className={`text-sm font-semibold ${isSelected ? 'text-brand-text' : 'text-ink-primary group-hover:text-brand-text'} transition-colors`}>
                                                            {cinema.name}
                                                        </p>
                                                        <p className="text-xs text-ink-muted mt-1 flex items-start gap-1">
                                                            <MapPin size={11} className="mt-0.5 shrink-0" />
                                                            {cinema.address}
                                                        </p>
                                                    </div>
                                                    <div className="text-right shrink-0">
                                                        <span className="text-[10px] text-ink-secondary font-mono block">{cinema.city}</span>
                                                        <span className="text-[10px] text-ink-muted font-mono">{cinema.hallCount} phòng</span>
                                                    </div>
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}

                    {/* Buoc 2: Chon suat chieu */}
                    {step === 2 && selectedCinema && (
                        <div className="space-y-5">
                            <div className="flex items-center gap-3 p-3 rounded-xl bg-surface-subtle border border-line-subtle">
                                <Building2 size={16} className="text-[#ffb800] shrink-0" />
                                <div>
                                    <p className="text-ink-primary text-sm font-semibold">{selectedCinema.name}</p>
                                    <p className="text-ink-muted text-xs">{selectedCinema.address}</p>
                                </div>
                            </div>

                            {/* Chon ngay chieu */}
                            <div>
                                <h3 className="text-ink-primary font-bold text-sm flex items-center gap-2 mb-3">
                                    <Calendar size={16} className="text-[#ffb800]" /> Chọn ngày
                                </h3>
                                <div className="flex gap-2 overflow-x-auto pb-1">
                                    {days.map((d, i) => (
                                        <button key={d}
                                            onClick={() => setSelectedDate(d)}
                                            className={`shrink-0 px-3 py-2 rounded-xl text-xs font-mono transition cursor-pointer ${selectedDate === d
                                                ? 'bg-[#ffb800] text-[#09090A] font-bold'
                                                : 'bg-surface-subtle text-ink-secondary hover:bg-surface-subtle-hover border border-line-subtle'}`}
                                        >
                                            {i === 0 ? 'Hôm nay' : i === 1 ? 'Ngày mai' : formatDateVN(d)}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Danh sach suat chieu */}
                            <div>
                                <h3 className="text-ink-primary font-bold text-sm flex items-center gap-2 mb-3">
                                    <Clock size={16} className="text-[#ffb800]" /> Suất chiếu
                                </h3>

                                {showtimesLoading && (
                                    <div className="flex items-center justify-center py-10">
                                        <Loader2 size={24} className="animate-spin text-[#ffb800]" />
                                    </div>
                                )}

                                {!showtimesLoading && showtimesError && (
                                    <p role="alert" className="text-ink-secondary text-sm py-6 text-center">
                                        Không thể tải lịch chiếu. Vui lòng chọn lại ngày hoặc rạp.
                                    </p>
                                )}

                                {!showtimesLoading && !showtimesError && showtimes.length === 0 && (
                                    <p className="text-ink-muted text-sm py-6 text-center">Không có suất chiếu trong ngày này</p>
                                )}

                                {!showtimesLoading && showtimes.length > 0 && (
                                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                                        {showtimes.map(st => {
                                            const isSelected = selectedShowtime?.id === st.id;
                                            return (
                                                <button key={st.id}
                                                    onClick={() => setSelectedShowtime(st)}
                                                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${isSelected
                                                        ? 'border-[#ffb800] bg-brand-soft'
                                                        : 'border-line-subtle bg-surface-subtle hover:border-line-strong hover:bg-surface-subtle-hover'}`}
                                                >
                                                    <p className={`text-base font-bold font-mono ${isSelected ? 'text-brand-text' : 'text-ink-primary'}`}>
                                                        {st.startTime}
                                                    </p>
                                                    <p className="text-[10px] text-ink-muted mt-0.5">{st.format}</p>
                                                    <p className="text-[11px] text-ink-secondary mt-1 font-mono">
                                                        {formatPrice(st.price)}
                                                    </p>
                                                    <div className="mt-1.5">
                                                        <div className="h-1 rounded-full bg-line-subtle overflow-hidden">
                                                            <div
                                                                className="h-full bg-green-500 rounded-full"
                                                                style={{ width: `${(st.availableSeats / st.totalSeats) * 100}%` }}
                                                            />
                                                        </div>
                                                        <p className="text-[9px] text-ink-muted mt-0.5">{st.availableSeats} ghế còn</p>
                                                    </div>
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Buoc 3: Chon ghe */}
                    {step === 3 && selectedShowtime && (
                        <div className="space-y-5">
                            {/* Tom tat suat chieu */}
                            <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-surface-subtle border border-line-subtle text-xs text-ink-secondary font-mono">
                                <span className="flex items-center gap-1"><Building2 size={13} /> {selectedCinema.name}</span>
                                <span>•</span>
                                <span className="flex items-center gap-1"><Clock size={13} /> {selectedShowtime.startTime} — {selectedShowtime.endTime}</span>
                                <span>•</span>
                                <span className="flex items-center gap-1"><Monitor size={13} /> {selectedShowtime.hallName}</span>
                                <span>•</span>
                                <span className="text-brand-text font-semibold">{formatDateVN(selectedShowtime.date)}</span>
                            </div>

                            {/* So do ghe */}
                            {seatsLoading ? (
                                <div className="flex items-center justify-center py-16">
                                    <Loader2 size={28} className="animate-spin text-[#ffb800]" />
                                </div>
                            ) : seats.length === 0 ? (
                                <p role="alert" className="text-ink-secondary text-sm py-6 text-center">
                                    Không thể tải sơ đồ ghế. Vui lòng quay lại chọn suất chiếu.
                                </p>
                            ) : (
                                <div className="overflow-x-auto">
                                    {/* Man hinh */}
                                    <div className="text-center mb-6">
                                        <div className="inline-block w-3/4 h-2 rounded-full mb-1"
                                            style={{ background: 'linear-gradient(90deg, transparent, #ffb800, transparent)' }} />
                                        <p className="text-[10px] text-ink-muted font-mono tracking-widest uppercase">Màn hình chiếu</p>
                                    </div>

                                    {/* Luoi ghe */}
                                    <div className="space-y-2 min-w-fit mx-auto w-fit">
                                        {Object.entries(seatsByRow).map(([row, rowSeats]) => (
                                            <div key={row} className="flex items-center gap-2">
                                                <span className="text-[11px] text-ink-muted font-mono w-4 text-right shrink-0">{row}</span>
                                                <div className="flex gap-1 flex-wrap">
                                                    {rowSeats.map(seat => {
                                                        const isBooked = seat.status === 'BOOKED';
                                                        const isSelected = selectedSeats.find(s => s.code === seat.code);
                                                        const config = SEAT_TYPE_CONFIG[seat.type] || SEAT_TYPE_CONFIG.STANDARD;

                                                        return (
                                                            <button
                                                                key={seat.code}
                                                                onClick={() => toggleSeat(seat)}
                                                                disabled={isBooked}
                                                                title={`${seat.code} — ${config.label} — ${formatPrice(seat.price)}`}
                                                                className="w-7 h-7 rounded-md text-[9px] font-bold font-mono transition-all cursor-pointer disabled:cursor-not-allowed"
                                                                style={{
                                                                    background: isBooked
                                                                        ? 'var(--bg-subtle)'
                                                                        : isSelected
                                                                            ? '#ffb800'
                                                                            : `${config.color}20`,
                                                                    border: isBooked
                                                                        ? '1px solid var(--border-subtle)'
                                                                        : isSelected
                                                                            ? '1px solid #ffb800'
                                                                            : `1px solid ${config.color}60`,
                                                                    color: isBooked
                                                                        ? 'var(--text-muted)'
                                                                        : isSelected
                                                                            ? '#09090A'
                                                                            : config.color,
                                                                    opacity: isBooked ? 0.45 : 1,
                                                                    transform: isSelected ? 'scale(1.1)' : 'scale(1)',
                                                                }}
                                                            >
                                                                {seat.col}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                                <span className="text-[11px] text-ink-muted font-mono w-4 shrink-0">{row}</span>
                                            </div>
                                        ))}
                                    </div>

                                    {/* Chu thich loai ghe */}
                                    <div className="flex flex-wrap justify-center gap-4 mt-6 pt-4 border-t border-line-subtle">
                                        {Object.entries(SEAT_TYPE_CONFIG).map(([type, conf]) => (
                                            <div key={type} className="flex items-center gap-1.5">
                                                <div className="w-4 h-4 rounded-sm border" style={{ background: `${conf.color}20`, borderColor: `${conf.color}60` }} />
                                                <span className="text-[11px] text-ink-secondary font-mono">{conf.label}</span>
                                            </div>
                                        ))}
                                        <div className="flex items-center gap-1.5">
                                            <div className="w-4 h-4 rounded-sm bg-[#ffb800] border border-[#ffb800]" />
                                            <span className="text-[11px] text-ink-secondary font-mono">Đang chọn</span>
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            <div className="w-4 h-4 rounded-sm bg-surface-subtle border border-line-strong opacity-60" />
                                            <span className="text-[11px] text-ink-secondary font-mono">Đã đặt</span>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Tom tat ghe da chon */}
                            {selectedSeats.length > 0 && (
                                <div className="p-3 rounded-xl bg-brand-soft border border-brand-border">
                                    <p className="text-xs text-brand-text font-mono font-bold mb-1.5">Ghế đã chọn</p>
                                    <div className="flex flex-wrap gap-1.5">
                                        {selectedSeats.map(s => (
                                            <span key={s.code} className="px-2 py-0.5 rounded bg-[#ffb800]/20 text-brand-text-strong font-bold text-xs font-mono">
                                                {s.code}
                                            </span>
                                        ))}
                                    </div>
                                    <p className="text-right text-sm font-bold text-brand-text font-mono mt-2">
                                        Tổng: {formatPrice(totalAmount)}
                                    </p>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Buoc 4: Xac nhan dat ve */}
                    {step === 4 && !bookingResult && !pendingPaymentInfo && (
                        <div className="space-y-5 max-w-lg mx-auto">
                            <h3 className="text-ink-primary font-bold text-sm flex items-center gap-2">
                                <Ticket size={16} className="text-[#ffb800]" /> Xác nhận đặt vé
                            </h3>

                            {/* The tom tat don ve */}
                            <div className="rounded-2xl border border-line-subtle overflow-hidden">
                                <div className="flex gap-4 p-4 bg-surface-subtle border-b border-line-subtle">
                                    {movie.posterPath && (
                                        <img src={getPosterUrl(movie.posterPath, 'w92')} alt={movie.title}
                                            className="w-14 h-20 object-cover rounded-lg shadow" />
                                    )}
                                    <div>
                                        <h4 className="text-ink-primary font-bold text-base leading-snug">{movie.title}</h4>
                                        {movie.genresText && (
                                            <p className="text-ink-muted text-xs mt-1">{movie.genresText.split(' ').slice(0, 3).join(' • ')}</p>
                                        )}
                                        {score && (
                                            <div className="flex items-center gap-1 mt-2" title="Điểm TMDB">
                                                <Star size={12} className="fill-[#ffb800] text-[#ffb800]" />
                                                <span className="text-xs text-ink-secondary">{score}/10</span>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                <div className="p-4 space-y-3 text-sm font-mono">
                                    {[
                                        { label: 'Rạp', value: selectedCinema?.name },
                                        { label: 'Phòng', value: selectedShowtime?.hallName },
                                        { label: 'Ngày', value: selectedShowtime?.date },
                                        { label: 'Giờ chiếu', value: `${selectedShowtime?.startTime} — ${selectedShowtime?.endTime}` },
                                        { label: 'Định dạng', value: selectedShowtime?.format },
                                        { label: 'Ngôn ngữ', value: selectedShowtime?.language },
                                    ].map(row => (
                                        <div key={row.label} className="flex justify-between gap-4">
                                            <span className="text-ink-muted">{row.label}</span>
                                            <span className="text-ink-primary text-right">{row.value || '—'}</span>
                                        </div>
                                    ))}
                                    <div className="flex justify-between gap-4 pt-2 border-t border-line-subtle">
                                        <span className="text-ink-muted">Ghế đã chọn</span>
                                        <div className="flex flex-wrap gap-1 justify-end max-w-[60%]">
                                            {selectedSeats.map(s => (
                                                <span key={s.code} className="px-1.5 py-0.5 bg-brand-soft border border-brand-border text-brand-text-strong font-bold text-xs rounded">
                                                    {s.code}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                    <div className="flex justify-between gap-4 pt-2 border-t border-line-subtle">
                                        <span className="text-ink-primary font-bold">Tổng thanh toán</span>
                                        <span className="text-brand-text font-black text-base">{formatPrice(totalAmount)}</span>
                                    </div>
                                </div>
                            </div>

                            {/* Phuong thuc thanh toan VNPay Sandbox */}
                            <div className="p-4 rounded-2xl border border-brand-border bg-brand-soft space-y-3">
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-xl bg-[#005BAA] flex items-center justify-center font-black text-white text-xs tracking-tighter shadow-md shrink-0">
                                            VNPAY
                                        </div>
                                        <div>
                                            <p className="text-ink-primary font-bold text-sm">Cổng thanh toán VNPay Sandbox</p>
                                            <p className="text-xs text-ink-secondary font-mono">Thẻ ATM nội địa NCB / QR Code / Visa / Master</p>
                                        </div>
                                    </div>
                                    <span className="px-2.5 py-1 rounded-full bg-green-500/15 border border-green-500/30 text-green-700 dark:text-green-400 text-[10px] font-mono font-bold uppercase shrink-0">
                                        Khuyên Dùng
                                    </span>
                                </div>

                                {/* Thong tin the test sandbox */}
                                <div className="p-3 rounded-xl bg-surface-base border border-line-subtle text-xs font-mono text-ink-secondary space-y-1">
                                    <p className="text-brand-text font-bold flex items-center gap-1.5">
                                        <CreditCard size={13} /> Thẻ test VNPay Sandbox (Ngân hàng NCB):
                                    </p>
                                    <p className="text-ink-secondary">
                                        • Số thẻ: <span className="text-ink-primary font-bold">9704198526191432198</span>
                                    </p>
                                    <p className="text-ink-secondary">
                                        • Tên chủ thẻ: <span className="text-ink-primary font-bold">NGUYEN VAN A</span>
                                    </p>
                                    <p className="text-ink-secondary">
                                        • Ngày phát hành: <span className="text-ink-primary font-bold">07/15</span> • OTP: <span className="text-ink-primary font-bold">123456</span>
                                    </p>
                                </div>
                            </div>

                            {bookingError && (
                                <div className="flex items-center gap-3 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-sm">
                                    <AlertCircle size={16} /> {bookingError}
                                </div>
                            )}
                        </div>
                    )}

                    {/* Don giu ghe cho thanh toan khi khong lay duoc link VNPay */}
                    {pendingPaymentInfo && (
                        <div className="flex flex-col items-center justify-center py-8 text-center space-y-5">
                            <div className="w-16 h-16 rounded-full bg-amber-500/15 border border-amber-500/40 flex items-center justify-center">
                                <Clock size={36} className="text-amber-600 dark:text-amber-400" />
                            </div>
                            <div className="max-w-md">
                                <h3 className="text-ink-primary font-black text-xl">Đơn giữ ghế đang chờ thanh toán</h3>
                                <p className="text-amber-700 dark:text-amber-300 text-sm mt-1.5">{pendingPaymentInfo.message}</p>
                            </div>
                            {pendingPaymentInfo.booking && (
                                <div className="p-4 rounded-2xl border border-amber-500/30 bg-amber-500/5 space-y-2 text-sm font-mono w-full max-w-xs">
                                    <p className="text-brand-text font-black text-lg">{pendingPaymentInfo.booking.qrCode}</p>
                                    <p className="text-ink-secondary text-xs">Mã đơn giữ ghế (Chưa thanh toán)</p>
                                    <div className="border-t border-line-subtle pt-2 text-xs text-ink-secondary space-y-1 text-left">
                                        <p>📍 {pendingPaymentInfo.booking.cinemaName}</p>
                                        <p>🕐 {pendingPaymentInfo.booking.startTime} — {pendingPaymentInfo.booking.date}</p>
                                        <p>💺 {pendingPaymentInfo.booking.seats?.map(s => s.code).join(', ')}</p>
                                        <p className="text-brand-text font-bold">💰 {formatPrice(pendingPaymentInfo.booking.totalAmount)}</p>
                                    </div>
                                </div>
                            )}
                            {bookingError && (
                                <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-xs max-w-md">
                                    <AlertCircle size={15} className="shrink-0" /> {bookingError}
                                </div>
                            )}
                            <div className="flex flex-wrap items-center justify-center gap-3">
                                <button
                                    onClick={handleRetryPaymentUrl}
                                    disabled={retryingPayment}
                                    className="px-5 py-2.5 rounded-xl bg-[#ffb800] hover:bg-[#ffc72c] text-[#09090A] font-bold text-sm transition-colors disabled:opacity-50 cursor-pointer flex items-center gap-2"
                                >
                                    {retryingPayment ? (
                                        <><Loader2 size={15} className="animate-spin" /> Đang tạo link...</>
                                    ) : (
                                        <><RefreshCw size={15} /> Thử tạo lại link VNPay</>
                                    )}
                                </button>
                                <a href="/my-tickets"
                                    className="px-5 py-2.5 rounded-xl bg-surface-subtle hover:bg-surface-subtle-hover border border-line-subtle hover:border-line-strong text-ink-primary font-semibold text-sm transition-colors">
                                    Xem vé của tôi →
                                </a>
                                <button onClick={onClose}
                                    className="px-4 py-2.5 rounded-xl bg-surface-subtle hover:bg-surface-subtle-hover border border-line-subtle hover:border-line-strong text-ink-secondary hover:text-ink-primary text-sm transition-colors cursor-pointer">
                                    Đóng
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Dat ve thanh cong */}
                    {bookingResult && (
                        <div className="flex flex-col items-center justify-center py-8 text-center space-y-5">
                            <div className="w-16 h-16 rounded-full bg-green-500/15 border border-green-500/40 flex items-center justify-center">
                                <CheckCircle size={36} className="text-green-600 dark:text-green-400" />
                            </div>
                            <div>
                                <h3 className="text-ink-primary font-black text-xl">Đặt vé thành công!</h3>
                                <p className="text-ink-secondary text-sm mt-1">Vé của bạn đã được xác nhận</p>
                            </div>
                            <div className="p-4 rounded-2xl border border-brand-border bg-brand-soft space-y-2 text-sm font-mono w-full max-w-xs">
                                <p className="text-brand-text font-black text-lg">{bookingResult.qrCode}</p>
                                <p className="text-ink-secondary text-xs">Mã đặt vé của bạn</p>
                                <div className="border-t border-line-subtle pt-2 text-xs text-ink-secondary space-y-1 text-left">
                                    <p>📍 {bookingResult.cinemaName}</p>
                                    <p>🕐 {bookingResult.startTime} — {bookingResult.date}</p>
                                    <p>💺 {bookingResult.seats?.map(s => s.code).join(', ')}</p>
                                    <p className="text-brand-text font-bold">💰 {formatPrice(bookingResult.totalAmount)}</p>
                                </div>
                            </div>
                            <div className="flex gap-3">
                                <button onClick={onClose}
                                    className="px-5 py-2 rounded-xl bg-surface-subtle hover:bg-surface-subtle-hover border border-line-subtle hover:border-line-strong text-ink-secondary hover:text-ink-primary text-sm transition-colors cursor-pointer">
                                    Đóng
                                </button>
                                <a href="/my-tickets"
                                    className="px-5 py-2 rounded-xl bg-[#ffb800] hover:bg-[#ffc72c] text-[#09090A] font-bold text-sm transition-colors">
                                    Xem vé của tôi →
                                </a>
                            </div>
                        </div>
                    )}
                </div>

                {/* Thanh dieu huong chan trang */}
                {!bookingResult && !pendingPaymentInfo && (
                    <div className="flex items-center justify-between px-6 py-4 border-t border-line-subtle shrink-0">
                        <button
                            onClick={() => step > 1 ? setStep(step - 1) : onClose()}
                            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-surface-subtle hover:bg-surface-subtle-hover border border-line-subtle hover:border-line-strong text-ink-secondary hover:text-ink-primary text-sm transition-colors cursor-pointer"
                        >
                            <ChevronLeft size={16} /> {step === 1 ? 'Hủy' : 'Quay lại'}
                        </button>

                        <div className="flex items-center gap-3">
                            {step === 3 && selectedSeats.length > 0 && (
                                <span className="text-brand-text font-bold font-mono text-sm">
                                    {formatPrice(totalAmount)}
                                </span>
                            )}

                            {step < 4 ? (
                                <button
                                    onClick={() => setStep(step + 1)}
                                    disabled={
                                        (step === 1 && !selectedCinema) ||
                                        (step === 2 && (showtimesLoading || !selectedShowtime)) ||
                                        (step === 3 && (seatsLoading || !seats.length || selectedSeats.length < 1 || selectedSeats.length > 8))
                                    }
                                    className="flex items-center gap-2 px-5 py-2 rounded-xl bg-[#ffb800] hover:bg-[#ffc72c] text-[#09090A] font-bold text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                >
                                    Tiếp tục <ChevronRight size={16} />
                                </button>
                            ) : (
                                <button
                                    onClick={handleConfirmBooking}
                                    disabled={booking}
                                    className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#ffb800] hover:bg-[#ffc72c] text-[#09090A] font-bold text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                >
                                    {booking ? (
                                        <><Loader2 size={16} className="animate-spin" /> Đang chuyển sang VNPay...</>
                                    ) : (
                                        <><CreditCard size={16} /> Thanh toán qua VNPay</>
                                    )}
                                </button>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
