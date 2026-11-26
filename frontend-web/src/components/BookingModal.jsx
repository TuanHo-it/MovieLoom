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

// ─── Step constants ───────────────────────────────────────────────────────────
const STEPS = [
    { id: 1, label: 'Chọn rạp' },
    { id: 2, label: 'Chọn suất' },
    { id: 3, label: 'Chọn ghế' },
    { id: 4, label: 'Xác nhận' },
];

// ─── Brand colors ─────────────────────────────────────────────────────────────
const BRAND_COLORS = {
    CGV: { bg: 'bg-red-600', text: 'text-red-400', border: 'border-red-500/40' },
    Galaxy: { bg: 'bg-orange-500', text: 'text-orange-400', border: 'border-orange-500/40' },
    Lotte: { bg: 'bg-red-700', text: 'text-red-300', border: 'border-red-600/40' },
    Beta: { bg: 'bg-blue-600', text: 'text-blue-400', border: 'border-blue-500/40' },
};

// ─── Main Component ───────────────────────────────────────────────────────────
export default function BookingModal({ movie, onClose }) {
    const [step, setStep] = useState(1);

    // Step 1
    const [cinemas, setCinemas] = useState([]);
    const [cinemasLoading, setCinemasLoading] = useState(true);
    const [cinemasError, setCinemasError] = useState(null);
    const [selectedCity, setSelectedCity] = useState('all');
    const [selectedCinema, setSelectedCinema] = useState(null);

    // Step 2
    const [selectedDate, setSelectedDate] = useState(getNext7Days()[0]);
    const [showtimes, setShowtimes] = useState([]);
    const [showtimesLoading, setShowtimesLoading] = useState(false);
    const [selectedShowtime, setSelectedShowtime] = useState(null);

    // Step 3
    const [seats, setSeats] = useState([]);
    const [seatsLoading, setSeatsLoading] = useState(false);
    const [selectedSeats, setSelectedSeats] = useState([]);

    // Step 4
    const [booking, setBooking] = useState(false);
    const [bookingResult, setBookingResult] = useState(null);
    const [pendingPaymentInfo, setPendingPaymentInfo] = useState(null);
    const [retryingPayment, setRetryingPayment] = useState(false);
    const [bookingError, setBookingError] = useState(null);

    const days = getNext7Days();

    // ── Load cinemas ──────────────────────────────────────────────────────────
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

    // ── Load showtimes when cinema or date changes ────────────────────────────
    useEffect(() => {
        if (!selectedCinema || step !== 2) return;
        const load = async () => {
            setShowtimesLoading(true);
            setSelectedShowtime(null);
            try {
                const data = await getShowtimes(selectedCinema.id, movie.id, selectedDate);
                const vnIso = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString();
                const todayVN = vnIso.slice(0, 10);
                const nowTimeVN = vnIso.slice(11, 16);
                const rawList = data.showtimes || [];
                const filteredList = selectedDate === todayVN
                    ? rawList.filter(st => st.startTime > nowTimeVN)
                    : rawList;
                setShowtimes(filteredList);
            } catch {
                setShowtimes([]);
            } finally {
                setShowtimesLoading(false);
            }
        };
        load();
    }, [selectedCinema, selectedDate, step, movie.id]);

    // ── Load seats when showtime selected ─────────────────────────────────────
    useEffect(() => {
        if (!selectedShowtime) return;
        const load = async () => {
            setSeatsLoading(true);
            setSelectedSeats([]);
            try {
                const data = await getSeats(selectedShowtime.id);
                setSeats(data.seats || []);
            } catch (e) {
                setSeats([]);
            } finally {
                setSeatsLoading(false);
            }
        };
        load();
    }, [selectedShowtime]); // ← Chỉ load lại khi suất chiếu thay đổi, không phụ thuộc vào step

    // ── Seat toggle ───────────────────────────────────────────────────────────
    const toggleSeat = (seat) => {
        if (seat.status === 'BOOKED') return;
        setSelectedSeats(prev => {
            const exists = prev.find(s => s.code === seat.code);
            if (exists) return prev.filter(s => s.code !== seat.code);
            if (prev.length >= 8) return prev; // max 8 ghế
            return [...prev, seat];
        });
    };

    // ── Confirm booking ───────────────────────────────────────────────────────
    const handleConfirmBooking = async () => {
        setBooking(true);
        setBookingError(null);
        try {
            const token = localStorage.getItem('authToken');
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
                // Lưu movieId vào sessionStorage để nếu người dùng hủy thanh toán thì có thể quay lại đúng trang phim
                if (movie?.id) {
                    sessionStorage.setItem('lastBookingMovieId', String(movie.id));
                }
                // Điều hướng trực tiếp sang cổng thanh toán VNPay Sandbox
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

    const totalAmount = selectedSeats.reduce((sum, s) => sum + s.price, 0);
    const filteredCinemas = selectedCity === 'all'
        ? cinemas
        : cinemas.filter(c => c.city === selectedCity);
    const cities = [...new Set(cinemas.map(c => c.city))];

    // Group seats by row
    const seatsByRow = seats.reduce((acc, seat) => {
        if (!acc[seat.row]) acc[seat.row] = [];
        acc[seat.row].push(seat);
        return acc;
    }, {});

    // ── Prevent body scroll ───────────────────────────────────────────────────
    useEffect(() => {
        document.body.style.overflow = 'hidden';
        return () => { document.body.style.overflow = ''; };
    }, []);

    return (
        <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-4"
            style={{ background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(8px)' }}
            onClick={(e) => e.target === e.currentTarget && onClose()}
        >
            <div className="relative w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl overflow-hidden"
                style={{ background: '#0e0e12', border: '1px solid rgba(255,255,255,0.08)' }}>

                {/* ── Header ── */}
                <div className="flex items-center gap-4 px-6 py-4 border-b border-white/10 shrink-0">
                    {movie.posterPath && (
                        <img
                            src={getPosterUrl(movie.posterPath, 'w92')}
                            alt={movie.title}
                            className="w-10 h-14 object-cover rounded-lg shadow-lg"
                        />
                    )}
                    <div className="flex-1 min-w-0">
                        <h2 className="text-white font-bold text-base truncate">{movie.title}</h2>
                        <p className="text-xs text-gray-400 font-mono mt-0.5">Đặt vé xem phim</p>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white transition cursor-pointer"
                    >
                        <X size={18} />
                    </button>
                </div>

                {/* ── Step Indicator ── */}
                {!bookingResult && !pendingPaymentInfo && (
                    <div className="flex items-center gap-0 px-6 py-3 border-b border-white/10 shrink-0 overflow-x-auto">
                        {STEPS.map((s, idx) => (
                            <React.Fragment key={s.id}>
                                <div className="flex items-center gap-1.5 shrink-0">
                                    <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold font-mono transition-all
                                        ${step > s.id ? 'bg-[#ffb800] text-black' : step === s.id ? 'bg-[#ffb800]/20 border border-[#ffb800] text-[#ffb800]' : 'bg-white/5 border border-white/10 text-gray-500'}`}>
                                        {step > s.id ? '✓' : s.id}
                                    </div>
                                    <span className={`text-xs font-mono transition-colors ${step === s.id ? 'text-[#ffb800]' : step > s.id ? 'text-gray-300' : 'text-gray-600'}`}>
                                        {s.label}
                                    </span>
                                </div>
                                {idx < STEPS.length - 1 && (
                                    <div className={`flex-1 mx-2 h-px min-w-[20px] transition-colors ${step > s.id ? 'bg-[#ffb800]/50' : 'bg-white/10'}`} />
                                )}
                            </React.Fragment>
                        ))}
                    </div>
                )}

                {/* ── Content ── */}
                <div className="flex-1 overflow-y-auto p-6">

                    {/* ═══ STEP 1: Chọn rạp ═══ */}
                    {step === 1 && (
                        <div className="space-y-4">
                            <div className="flex items-center justify-between">
                                <h3 className="text-white font-bold text-sm flex items-center gap-2">
                                    <Building2 size={16} className="text-[#ffb800]" /> Chọn rạp chiếu phim
                                </h3>
                                {/* City filter */}
                                <div className="flex items-center gap-1.5">
                                    <button
                                        onClick={() => setSelectedCity('all')}
                                        className={`px-3 py-1 rounded-lg text-xs font-mono transition cursor-pointer ${selectedCity === 'all' ? 'bg-[#ffb800] text-black font-bold' : 'bg-white/5 text-gray-400 hover:bg-white/10'}`}
                                    >Tất cả</button>
                                    {cities.map(city => (
                                        <button key={city}
                                            onClick={() => setSelectedCity(city)}
                                            className={`px-3 py-1 rounded-lg text-xs font-mono transition cursor-pointer ${selectedCity === city ? 'bg-[#ffb800] text-black font-bold' : 'bg-white/5 text-gray-400 hover:bg-white/10'}`}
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
                                <div className="flex items-center gap-3 p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm">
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
                                                    ? 'border-[#ffb800] bg-[#ffb800]/10'
                                                    : `${brand.border} bg-white/[0.02] hover:bg-white/5`}`}
                                            >
                                                <div className="flex items-start justify-between gap-2">
                                                    <div>
                                                        <div className="flex items-center gap-2 mb-1">
                                                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${brand.bg} text-white font-mono`}>
                                                                {cinema.brand}
                                                            </span>
                                                            {isSelected && <CheckCircle size={14} className="text-[#ffb800]" />}
                                                        </div>
                                                        <p className={`text-sm font-semibold ${isSelected ? 'text-[#ffb800]' : 'text-white group-hover:text-[#ffd34d]'} transition-colors`}>
                                                            {cinema.name}
                                                        </p>
                                                        <p className="text-xs text-gray-500 mt-1 flex items-start gap-1">
                                                            <MapPin size={11} className="mt-0.5 shrink-0" />
                                                            {cinema.address}
                                                        </p>
                                                    </div>
                                                    <div className="text-right shrink-0">
                                                        <span className="text-[10px] text-gray-500 font-mono block">{cinema.city}</span>
                                                        <span className="text-[10px] text-gray-600 font-mono">{cinema.hallCount} phòng</span>
                                                    </div>
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}

                    {/* ═══ STEP 2: Chọn suất chiếu ═══ */}
                    {step === 2 && selectedCinema && (
                        <div className="space-y-5">
                            <div className="flex items-center gap-3 p-3 rounded-xl bg-white/[0.03] border border-white/10">
                                <Building2 size={16} className="text-[#ffb800] shrink-0" />
                                <div>
                                    <p className="text-white text-sm font-semibold">{selectedCinema.name}</p>
                                    <p className="text-gray-500 text-xs">{selectedCinema.address}</p>
                                </div>
                            </div>

                            {/* Day tabs */}
                            <div>
                                <h3 className="text-white font-bold text-sm flex items-center gap-2 mb-3">
                                    <Calendar size={16} className="text-[#ffb800]" /> Chọn ngày
                                </h3>
                                <div className="flex gap-2 overflow-x-auto pb-1">
                                    {days.map((d, i) => (
                                        <button key={d}
                                            onClick={() => setSelectedDate(d)}
                                            className={`shrink-0 px-3 py-2 rounded-xl text-xs font-mono transition cursor-pointer ${selectedDate === d
                                                ? 'bg-[#ffb800] text-black font-bold'
                                                : 'bg-white/5 text-gray-300 hover:bg-white/10 border border-white/10'}`}
                                        >
                                            {i === 0 ? 'Hôm nay' : i === 1 ? 'Ngày mai' : formatDateVN(d)}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Showtimes */}
                            <div>
                                <h3 className="text-white font-bold text-sm flex items-center gap-2 mb-3">
                                    <Clock size={16} className="text-[#ffb800]" /> Suất chiếu
                                </h3>

                                {showtimesLoading && (
                                    <div className="flex items-center justify-center py-10">
                                        <Loader2 size={24} className="animate-spin text-[#ffb800]" />
                                    </div>
                                )}

                                {!showtimesLoading && showtimes.length === 0 && (
                                    <p className="text-gray-500 text-sm py-6 text-center">Không có suất chiếu trong ngày này</p>
                                )}

                                {!showtimesLoading && showtimes.length > 0 && (
                                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                                        {showtimes.map(st => {
                                            const isSelected = selectedShowtime?.id === st.id;
                                            return (
                                                <button key={st.id}
                                                    onClick={() => setSelectedShowtime(st)}
                                                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${isSelected
                                                        ? 'border-[#ffb800] bg-[#ffb800]/10'
                                                        : 'border-white/10 bg-white/[0.02] hover:border-white/20 hover:bg-white/5'}`}
                                                >
                                                    <p className={`text-base font-bold font-mono ${isSelected ? 'text-[#ffb800]' : 'text-white'}`}>
                                                        {st.startTime}
                                                    </p>
                                                    <p className="text-[10px] text-gray-500 mt-0.5">{st.format}</p>
                                                    <p className="text-[11px] text-gray-400 mt-1 font-mono">
                                                        {formatPrice(st.price)}
                                                    </p>
                                                    <div className="mt-1.5">
                                                        <div className="h-1 rounded-full bg-white/10 overflow-hidden">
                                                            <div
                                                                className="h-full bg-green-500 rounded-full"
                                                                style={{ width: `${(st.availableSeats / st.totalSeats) * 100}%` }}
                                                            />
                                                        </div>
                                                        <p className="text-[9px] text-gray-600 mt-0.5">{st.availableSeats} ghế còn</p>
                                                    </div>
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* ═══ STEP 3: Chọn ghế ═══ */}
                    {step === 3 && selectedShowtime && (
                        <div className="space-y-5">
                            {/* Showtime summary */}
                            <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-white/[0.03] border border-white/10 text-xs text-gray-300 font-mono">
                                <span className="flex items-center gap-1"><Building2 size={13} /> {selectedCinema.name}</span>
                                <span>•</span>
                                <span className="flex items-center gap-1"><Clock size={13} /> {selectedShowtime.startTime} — {selectedShowtime.endTime}</span>
                                <span>•</span>
                                <span className="flex items-center gap-1"><Monitor size={13} /> {selectedShowtime.hallName}</span>
                                <span>•</span>
                                <span className="text-[#ffb800]">{formatDateVN(selectedShowtime.date)}</span>
                            </div>

                            {/* Seat map */}
                            {seatsLoading ? (
                                <div className="flex items-center justify-center py-16">
                                    <Loader2 size={28} className="animate-spin text-[#ffb800]" />
                                </div>
                            ) : (
                                <div className="overflow-x-auto">
                                    {/* Screen */}
                                    <div className="text-center mb-6">
                                        <div className="inline-block w-3/4 h-2 rounded-full mb-1"
                                            style={{ background: 'linear-gradient(90deg, transparent, #ffb800, transparent)' }} />
                                        <p className="text-[10px] text-gray-500 font-mono tracking-widest uppercase">Màn hình chiếu</p>
                                    </div>

                                    {/* Seat grid */}
                                    <div className="space-y-2 min-w-fit mx-auto w-fit">
                                        {Object.entries(seatsByRow).map(([row, rowSeats]) => (
                                            <div key={row} className="flex items-center gap-2">
                                                <span className="text-[11px] text-gray-600 font-mono w-4 text-right shrink-0">{row}</span>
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
                                                                        ? 'rgba(255,255,255,0.05)'
                                                                        : isSelected
                                                                            ? '#ffb800'
                                                                            : `${config.color}20`,
                                                                    border: isBooked
                                                                        ? '1px solid rgba(255,255,255,0.06)'
                                                                        : isSelected
                                                                            ? '1px solid #ffb800'
                                                                            : `1px solid ${config.color}60`,
                                                                    color: isBooked
                                                                        ? 'rgba(255,255,255,0.15)'
                                                                        : isSelected
                                                                            ? '#000'
                                                                            : config.color,
                                                                    transform: isSelected ? 'scale(1.1)' : 'scale(1)',
                                                                }}
                                                            >
                                                                {seat.col}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                                <span className="text-[11px] text-gray-600 font-mono w-4 shrink-0">{row}</span>
                                            </div>
                                        ))}
                                    </div>

                                    {/* Legend */}
                                    <div className="flex flex-wrap justify-center gap-4 mt-6 pt-4 border-t border-white/10">
                                        {Object.entries(SEAT_TYPE_CONFIG).map(([type, conf]) => (
                                            <div key={type} className="flex items-center gap-1.5">
                                                <div className="w-4 h-4 rounded-sm border" style={{ background: `${conf.color}20`, borderColor: `${conf.color}60` }} />
                                                <span className="text-[11px] text-gray-400 font-mono">{conf.label}</span>
                                            </div>
                                        ))}
                                        <div className="flex items-center gap-1.5">
                                            <div className="w-4 h-4 rounded-sm bg-[#ffb800] border border-[#ffb800]" />
                                            <span className="text-[11px] text-gray-400 font-mono">Đang chọn</span>
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            <div className="w-4 h-4 rounded-sm bg-white/5 border border-white/10" />
                                            <span className="text-[11px] text-gray-400 font-mono">Đã đặt</span>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Selected seats summary */}
                            {selectedSeats.length > 0 && (
                                <div className="p-3 rounded-xl bg-[#ffb800]/5 border border-[#ffb800]/20">
                                    <p className="text-xs text-[#ffb800] font-mono font-bold mb-1.5">Ghế đã chọn</p>
                                    <div className="flex flex-wrap gap-1.5">
                                        {selectedSeats.map(s => (
                                            <span key={s.code} className="px-2 py-0.5 rounded bg-[#ffb800]/20 text-[#ffd34d] text-xs font-mono">
                                                {s.code}
                                            </span>
                                        ))}
                                    </div>
                                    <p className="text-right text-sm font-bold text-[#ffb800] font-mono mt-2">
                                        Tổng: {formatPrice(totalAmount)}
                                    </p>
                                </div>
                            )}
                        </div>
                    )}

                    {/* ═══ STEP 4: Xác nhận ═══ */}
                    {step === 4 && !bookingResult && !pendingPaymentInfo && (
                        <div className="space-y-5 max-w-lg mx-auto">
                            <h3 className="text-white font-bold text-sm flex items-center gap-2">
                                <Ticket size={16} className="text-[#ffb800]" /> Xác nhận đặt vé
                            </h3>

                            {/* Booking summary card */}
                            <div className="rounded-2xl border border-white/10 overflow-hidden">
                                {/* Movie info */}
                                <div className="flex gap-4 p-4 bg-white/[0.03] border-b border-white/10">
                                    {movie.posterPath && (
                                        <img src={getPosterUrl(movie.posterPath, 'w92')} alt={movie.title}
                                            className="w-14 h-20 object-cover rounded-lg shadow" />
                                    )}
                                    <div>
                                        <h4 className="text-white font-bold text-base leading-snug">{movie.title}</h4>
                                        {movie.genresText && (
                                            <p className="text-gray-500 text-xs mt-1">{movie.genresText.split(' ').slice(0, 3).join(' • ')}</p>
                                        )}
                                        <div className="flex items-center gap-1 mt-2">
                                            <Star size={12} className="fill-[#ffb800] text-[#ffb800]" />
                                            <span className="text-xs text-gray-300">{movie.voteAverage?.toFixed(1)}/10</span>
                                        </div>
                                    </div>
                                </div>

                                {/* Details */}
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
                                            <span className="text-gray-500">{row.label}</span>
                                            <span className="text-gray-200 text-right">{row.value || '—'}</span>
                                        </div>
                                    ))}
                                    <div className="flex justify-between gap-4 pt-2 border-t border-white/10">
                                        <span className="text-gray-500">Ghế đã chọn</span>
                                        <div className="flex flex-wrap gap-1 justify-end max-w-[60%]">
                                            {selectedSeats.map(s => (
                                                <span key={s.code} className="px-1.5 py-0.5 bg-[#ffb800]/20 text-[#ffd34d] text-xs rounded">
                                                    {s.code}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                    <div className="flex justify-between gap-4 pt-2 border-t border-white/10">
                                        <span className="text-white font-bold">Tổng thanh toán</span>
                                        <span className="text-[#ffb800] font-black text-base">{formatPrice(totalAmount)}</span>
                                    </div>
                                </div>
                            </div>

                            {/* Phương thức thanh toán VNPay Sandbox */}
                            <div className="p-4 rounded-2xl border border-[#ffb800]/30 bg-[#ffb800]/5 space-y-3">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-xl bg-[#005BAA] flex items-center justify-center font-black text-white text-xs tracking-tighter shadow-md">
                                            VNPAY
                                        </div>
                                        <div>
                                            <p className="text-white font-bold text-sm">Cổng thanh toán VNPay Sandbox</p>
                                            <p className="text-xs text-gray-400 font-mono">Thẻ ATM nội địa NCB / QR Code / Visa / Master</p>
                                        </div>
                                    </div>
                                    <span className="px-2.5 py-1 rounded-full bg-green-500/15 border border-green-500/30 text-green-400 text-[10px] font-mono font-bold uppercase">
                                        Khuyên Dùng
                                    </span>
                                </div>

                                {/* Sandbox Test Card Hint */}
                                <div className="p-3 rounded-xl bg-black/50 border border-white/10 text-xs font-mono text-gray-300 space-y-1">
                                    <p className="text-[#ffb800] font-bold flex items-center gap-1.5">
                                        <CreditCard size={13} /> Thẻ test VNPay Sandbox (Ngân hàng NCB):
                                    </p>
                                    <p className="text-gray-400">
                                        • Số thẻ: <span className="text-white font-bold">9704198526191432198</span>
                                    </p>
                                    <p className="text-gray-400">
                                        • Tên chủ thẻ: <span className="text-white font-bold">NGUYEN VAN A</span>
                                    </p>
                                    <p className="text-gray-400">
                                        • Ngày phát hành: <span className="text-white font-bold">07/15</span> • OTP: <span className="text-white font-bold">123456</span>
                                    </p>
                                </div>
                            </div>

                            {bookingError && (
                                <div className="flex items-center gap-3 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm">
                                    <AlertCircle size={16} /> {bookingError}
                                </div>
                            )}
                        </div>
                    )}

                    {/* ═══ PENDING PAYMENT (PAYMENT SERVICE TIMEOUT / FALLBACK) ═══ */}
                    {pendingPaymentInfo && (
                        <div className="flex flex-col items-center justify-center py-8 text-center space-y-5">
                            <div className="w-16 h-16 rounded-full bg-amber-500/15 border border-amber-500/40 flex items-center justify-center">
                                <Clock size={36} className="text-amber-400" />
                            </div>
                            <div className="max-w-md">
                                <h3 className="text-white font-black text-xl">Đơn giữ ghế đang chờ thanh toán</h3>
                                <p className="text-amber-300 text-sm mt-1.5">{pendingPaymentInfo.message}</p>
                            </div>
                            {pendingPaymentInfo.booking && (
                                <div className="p-4 rounded-2xl border border-amber-500/30 bg-amber-500/5 space-y-2 text-sm font-mono w-full max-w-xs">
                                    <p className="text-[#ffb800] font-black text-lg">{pendingPaymentInfo.booking.qrCode}</p>
                                    <p className="text-gray-400 text-xs">Mã đơn giữ ghế (Chưa thanh toán)</p>
                                    <div className="border-t border-white/10 pt-2 text-xs text-gray-300 space-y-1 text-left">
                                        <p>📍 {pendingPaymentInfo.booking.cinemaName}</p>
                                        <p>🕐 {pendingPaymentInfo.booking.startTime} — {pendingPaymentInfo.booking.date}</p>
                                        <p>💺 {pendingPaymentInfo.booking.seats?.map(s => s.code).join(', ')}</p>
                                        <p className="text-[#ffb800] font-bold">💰 {formatPrice(pendingPaymentInfo.booking.totalAmount)}</p>
                                    </div>
                                </div>
                            )}
                            {bookingError && (
                                <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs max-w-md">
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
                                    className="px-5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/20 text-gray-200 hover:text-white font-semibold text-sm transition-colors">
                                    Xem vé của tôi →
                                </a>
                                <button onClick={onClose}
                                    className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/20 text-gray-300 hover:text-white text-sm transition-colors cursor-pointer">
                                    Đóng
                                </button>
                            </div>
                        </div>
                    )}

                    {/* ═══ BOOKING SUCCESS ═══ */}
                    {bookingResult && (
                        <div className="flex flex-col items-center justify-center py-8 text-center space-y-5">
                            <div className="w-16 h-16 rounded-full bg-green-500/15 border border-green-500/40 flex items-center justify-center">
                                <CheckCircle size={36} className="text-green-400" />
                            </div>
                            <div>
                                <h3 className="text-white font-black text-xl">Đặt vé thành công!</h3>
                                <p className="text-gray-400 text-sm mt-1">Vé của bạn đã được xác nhận</p>
                            </div>
                            <div className="p-4 rounded-2xl border border-[#ffb800]/30 bg-[#ffb800]/5 space-y-2 text-sm font-mono w-full max-w-xs">
                                <p className="text-[#ffb800] font-black text-lg">{bookingResult.qrCode}</p>
                                <p className="text-gray-400 text-xs">Mã đặt vé của bạn</p>
                                <div className="border-t border-white/10 pt-2 text-xs text-gray-300 space-y-1 text-left">
                                    <p>📍 {bookingResult.cinemaName}</p>
                                    <p>🕐 {bookingResult.startTime} — {bookingResult.date}</p>
                                    <p>💺 {bookingResult.seats?.map(s => s.code).join(', ')}</p>
                                    <p className="text-[#ffb800] font-bold">💰 {formatPrice(bookingResult.totalAmount)}</p>
                                </div>
                            </div>
                            <div className="flex gap-3">
                                <button onClick={onClose}
                                    className="px-5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/20 text-gray-300 hover:text-white text-sm transition-colors cursor-pointer">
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

                {/* ── Footer Navigation ── */}
                {!bookingResult && !pendingPaymentInfo && (
                    <div className="flex items-center justify-between px-6 py-4 border-t border-white/10 shrink-0">
                        <button
                            onClick={() => step > 1 ? setStep(step - 1) : onClose()}
                            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/20 text-gray-300 hover:text-white text-sm transition-colors cursor-pointer"
                        >
                            <ChevronLeft size={16} /> {step === 1 ? 'Hủy' : 'Quay lại'}
                        </button>

                        <div className="flex items-center gap-3">
                            {step === 3 && selectedSeats.length > 0 && (
                                <span className="text-[#ffb800] font-bold font-mono text-sm">
                                    {formatPrice(totalAmount)}
                                </span>
                            )}

                            {step < 4 ? (
                                <button
                                    onClick={() => setStep(step + 1)}
                                    disabled={
                                        (step === 1 && !selectedCinema) ||
                                        (step === 2 && !selectedShowtime) ||
                                        (step === 3 && selectedSeats.length === 0)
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
