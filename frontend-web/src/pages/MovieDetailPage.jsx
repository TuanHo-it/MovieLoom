import { movieStatus } from '../utils/movieStatus';
import React, { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
    Star, Play, Plus, Check, Heart, ArrowLeft,
    Clock, Film, Ticket, ExternalLink, PlayCircle,
    AlertTriangle, X
} from 'lucide-react';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import MovieRow from '../components/MovieRow';
import Top10Row from '../components/Top10Row';
import ActorAvatarRow from '../components/ActorAvatarRow';
import BookingModal from '../components/BookingModal';
import MovieReviewsSection from '../components/MovieReviewsSection';
import { MovieDetailSkeleton } from '../components/skeleton/MovieSkeletons';
import { getPosterUrl, getBackdropOrYoutubeThumbnail, parseGenres } from '../utils/movieHelper';
import { generateBookingLinks } from '../utils/ticketLinks';
import { apiUrl } from '../config/api';
import { getValidToken, handleAuthError } from '../utils/authHelper';

// Mục 4.14: mỗi lượt bình chọn của TMDB và MovieLoom có cùng trọng số.
function combinedRating(movie, averageRating, ratingCount) {
    const tmdbScore = Number(movie.voteAverage ?? movie.vote_average) || 0;
    const tmdbCount = Number(movie.voteCount ?? movie.vote_count) || 0;
    const totalVotes = tmdbCount + ratingCount;
    if (totalVotes === 0) return null;

    const score = (tmdbScore * tmdbCount + averageRating * ratingCount) / totalVotes;
    return score.toFixed(1);
}

export default function MovieDetailPage() {
    const { id } = useParams();
    return <MovieDetail key={id} id={id} />;
}

function MovieDetail({ id }) {
    const navigate = useNavigate();
    const location = useLocation();

    const [movie, setMovie] = useState(null);
    const [similarMovies, setSimilarMovies] = useState([]);
    const [top10Movies, setTop10Movies] = useState([]);
    const [isPlayingTrailer, setIsPlayingTrailer] = useState(false);
    const [inWatchlist, setInWatchlist] = useState(false);
    const [inWatchHistory, setInWatchHistory] = useState(false);
    const [isFavorite, setIsFavorite] = useState(false);
    const [userRating, setUserRating] = useState(0);
    const [averageRating, setAverageRating] = useState(0);
    const [ratingCount, setRatingCount] = useState(0);
    const [ratingLoading, setRatingLoading] = useState(false);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(null);
    const [retry, setRetry] = useState(0);
    const [actionLoading, setActionLoading] = useState(false);
    const [watchProviders, setWatchProviders] = useState(null);
    const [showBookingModal, setShowBookingModal] = useState(false);
    const [toastMessage, setToastMessage] = useState('');
    const toastTimerRef = useRef(null);

    const showToast = (message) => {
        setToastMessage(message);
        if (toastTimerRef.current) {
            clearTimeout(toastTimerRef.current);
        }
        toastTimerRef.current = setTimeout(() => {
            setToastMessage('');
        }, 3500);
    };

    useEffect(() => {
        return () => {
            if (toastTimerRef.current) {
                clearTimeout(toastTimerRef.current);
            }
        };
    }, []);

    // Reset trang thai ca nhan ngay khi nguoi dung dang xuat tren Navbar
    useEffect(() => {
        const handleAuthSync = () => {
            if (!getValidToken()) {
                setInWatchlist(false);
                setInWatchHistory(false);
                setIsFavorite(false);
                setUserRating(0);
            }
        };
        window.addEventListener('auth-change', handleAuthSync);
        return () => window.removeEventListener('auth-change', handleAuthSync);
    }, []);

    const state = movieStatus(movie);
    const canBook = Boolean(movie) && state === 'released';
    const scoreLabel = movie && state !== 'upcoming'
        ? combinedRating(movie, averageRating, ratingCount)
        : null;

    // Tu dong mo modal dat ve khi quay lai thu lai tu trang VNPay
    useEffect(() => {
        if (location.state?.openBooking && movie && canBook) {
            setShowBookingModal(true);
        }
    }, [location.state, movie, canBook]);


    const loadRating = async (movieId, signal) => {
        try {
            const authToken = getValidToken();

            const response = await fetch(
                apiUrl(`/api/v1/ratings/movie/${movieId}`),
                {
                    signal,
                    headers: authToken ? { Authorization: `Bearer ${authToken}` } : {}
                }
            );

            if (signal?.aborted || handleAuthError(response)) return;
            if (!response.ok) return;

            const data = await response.json();

            setAverageRating(Number(data.averageScore || 0));
            setRatingCount(Number(data.ratingCount || 0));
            setUserRating(Number(data.myScore || 0));
        } catch (error) {
            if (!signal?.aborted) console.error('Không thể tải rating:', error);
        }
    };

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        window.scrollTo({ top: 0, behavior: 'smooth' });
        setLoadError(null);
        setLoading(true);

        const loadMovieData = async () => {
            try {
                // Lay thong tin chi tiet phim
                const res = await fetch(apiUrl(`/api/v1/movies/${id}`), { signal });
                if (res.status === 404) {
                    setLoadError('notFound');
                    return;
                }
                if (!res.ok) throw new Error('Không thể tải thông tin phim');
                const data = await res.json();
                if (signal.aborted) return;
                setMovie(data);
                await loadRating(id, signal);
                if (signal.aborted) return;

                // Lay danh sach phim tuong tu tu dich vu goi y AI
                try {
                    const similarRes = await fetch(apiUrl(`/api/v1/recommendation/similar/${id}?topK=12`), { signal });
                    if (similarRes.ok) {
                        const similarData = await similarRes.json();
                        const list = Array.isArray(similarData) ? similarData : (similarData.similar_movies || []);
                        setSimilarMovies(list);
                    }
                } catch (simErr) {
                    if (signal.aborted) return;
                    console.warn('Lỗi tải danh sách phim tương tự:', simErr);
                }

                // Lay top 10 phim thinh hanh
                try {
                    const topRes = await fetch(apiUrl('/api/v1/movies/top10'), { signal });
                    if (topRes.ok) {
                        const allTop = await topRes.json();
                        setTop10Movies(allTop);
                    }
                } catch (topErr) {
                    if (signal.aborted) return;
                    console.warn('Lỗi tải Top 10 thịnh hành:', topErr);
                }

                // Kiem tra trang thai luu phim cua nguoi dung neu da dang nhap
                const authToken = getValidToken();
                if (authToken) {
                    const [watchlistRes, historyRes, favoritesRes] = await Promise.all([
                        fetch(apiUrl(`/api/v1/user/watchlist/check/${id}`), {
                            signal,
                            headers: { 'Authorization': `Bearer ${authToken}` }
                        }).catch(() => null),
                        fetch(apiUrl(`/api/v1/user/watch-history/check/${id}`), {
                            signal,
                            headers: { 'Authorization': `Bearer ${authToken}` }
                        }).catch(() => null),
                        fetch(apiUrl(`/api/v1/user/favorites/check/${id}`), {
                            signal,
                            headers: { 'Authorization': `Bearer ${authToken}` }
                        }).catch(() => null)
                    ]);

                    if (signal.aborted) return;
                    if (handleAuthError(watchlistRes) || handleAuthError(historyRes) || handleAuthError(favoritesRes)) {
                        // Bo qua neu token het han (handleAuthError da tu xoa phien)
                    } else {
                        if (watchlistRes?.ok) {
                            const resData = await watchlistRes.json();
                            setInWatchlist(resData.inWatchlist || false);
                        }
                        if (historyRes?.ok) {
                            const resData = await historyRes.json();
                            setInWatchHistory(resData.inWatchHistory || false);
                        }
                        if (favoritesRes?.ok) {
                            const resData = await favoritesRes.json();
                            setIsFavorite(resData.inFavorites || false);
                        }
                    }
                }

                // Lay danh sach nen tang xem truc tuyen tu TMDB
                const tmdbKey = import.meta.env.VITE_TMDB_API_KEY;
                if (tmdbKey) {
                    try {
                        const providerRes = await fetch(
                            `https://api.themoviedb.org/3/movie/${id}/watch/providers?api_key=${tmdbKey}`,
                            { signal }
                        );
                        if (providerRes.ok) {
                            const pData = await providerRes.json();
                            const localeData = pData.results?.VN || pData.results?.US;
                            if (localeData && localeData.link) {
                                setWatchProviders(localeData);
                            }
                        }
                    } catch (pErr) {
                        if (signal.aborted) return;
                        console.warn('Không thể tải watch providers:', pErr);
                    }
                }
            } catch (err) {
                if (signal.aborted) return;
                setLoadError('unavailable');
                console.error('Fetch movie detail error:', err);
            } finally {
                if (!signal.aborted) setLoading(false);
            }
        };

        if (id) {
            loadMovieData();
        }
        return () => controller.abort();
    }, [id, retry]);

    const handleRateMovie = async (score) => {
        const authToken = getValidToken();

        if (!authToken) {
            navigate('/login');
            return;
        }

        setRatingLoading(true);

        try {
            const response = await fetch(
                apiUrl(`/api/v1/ratings/movie/${id}`),
                {
                    method: 'PUT',
                    headers: {
                        Authorization: `Bearer ${authToken}`,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({ score })
                }
            );

            if (handleAuthError(response)) {
                navigate('/login');
                return;
            }

            if (response.status === 429) {
                showToast('Bạn chấm điểm quá nhanh, vui lòng đợi vài giây rồi thử lại.');
                return;
            }

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || 'Không thể lưu đánh giá');
            }

            setUserRating(data.myScore || score);
            setAverageRating(Number(data.averageScore || 0));
            setRatingCount(Number(data.ratingCount || 0));
        } catch (error) {
            console.error('Lỗi gửi rating:', error);
            showToast('Không thể lưu đánh giá lúc này. Vui lòng thử lại.');
        } finally {
            setRatingLoading(false);
        }
    };

    const handleDeleteRating = async () => {
        const authToken = getValidToken();

        if (!authToken) {
            navigate('/login');
            return;
        }

        setRatingLoading(true);

        try {
            const response = await fetch(
                apiUrl(`/api/v1/ratings/movie/${id}`),
                {
                    method: 'DELETE',
                    headers: {
                        Authorization: `Bearer ${authToken}`
                    }
                }
            );

            if (handleAuthError(response)) {
                navigate('/login');
                return;
            }

            if (response.status === 429) {
                showToast('Bạn thao tác quá nhanh, vui lòng đợi vài giây rồi thử lại.');
                return;
            }

            if (!response.ok) {
                throw new Error('Không thể hủy đánh giá');
            }

            setUserRating(0);
            await loadRating(id);
        } catch (error) {
            console.error('Lỗi hủy rating:', error);
            showToast('Không thể hủy đánh giá lúc này. Vui lòng thử lại.');
        } finally {
            setRatingLoading(false);
        }
    };
    const handleToggleWatchlist = async () => {
        const authToken = getValidToken();
        if (!authToken) {
            navigate('/login');
            return;
        }

        setActionLoading(true);
        try {
            const endpoint = inWatchlist ? '/api/v1/user/watchlist/remove' : '/api/v1/user/watchlist/add';
            const res = await fetch(apiUrl(endpoint), {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${authToken}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ movieId: Number(id) })
            });
            if (handleAuthError(res)) {
                navigate('/login');
                return;
            }
            if (res.ok) {
                setInWatchlist(!inWatchlist);
            }
        } catch (err) {
            console.error('Error toggling watchlist:', err);
        } finally {
            setActionLoading(false);
        }
    };

    const handleToggleWatchHistory = async () => {
        const authToken = getValidToken();
        if (!authToken) {
            navigate('/login');
            return;
        }

        setActionLoading(true);
        try {
            const endpoint = inWatchHistory ? '/api/v1/user/watch-history/remove' : '/api/v1/user/watch-history/mark';
            const res = await fetch(apiUrl(endpoint), {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${authToken}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ movieId: Number(id) })
            });
            if (handleAuthError(res)) {
                navigate('/login');
                return;
            }
            if (res.ok) {
                setInWatchHistory(!inWatchHistory);
            }
        } catch (err) {
            console.error('Error toggling watch history:', err);
        } finally {
            setActionLoading(false);
        }
    };

    const handleToggleFavorite = async () => {
        const authToken = getValidToken();
        if (!authToken) {
            navigate('/login');
            return;
        }

        setActionLoading(true);
        try {
            const endpoint = isFavorite ? '/api/v1/user/favorites/remove' : '/api/v1/user/favorites/add';
            const res = await fetch(apiUrl(endpoint), {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${authToken}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ movieId: Number(id) })
            });
            if (handleAuthError(res)) {
                navigate('/login');
                return;
            }
            if (res.ok) {
                setIsFavorite(!isFavorite);
            }
        } catch (err) {
            console.error('Error toggling favorite:', err);
        } finally {
            setActionLoading(false);
        }
    };

    if (loading) {
        return (
            <div className="min-h-screen flex flex-col bg-surface-base text-ink-primary font-sans selection:bg-[#ffb800] selection:text-[#09090A]">
                <Navbar />
                <div className="flex-1 w-full">
                    <MovieDetailSkeleton />
                </div>
                <Footer />
            </div>
        );
    }

    if (!movie) {
        return (
            <div className="min-h-screen flex flex-col bg-surface-base text-ink-primary font-sans selection:bg-[#ffb800] selection:text-[#09090A]">
                <Navbar />
                <div className="flex-1 flex flex-col items-center justify-center gap-4 px-4">
                    <p role="alert" className="text-ink-muted text-sm">
                        {loadError === 'notFound'
                            ? 'Không tìm thấy thông tin tác phẩm này.'
                            : 'Không thể tải thông tin phim lúc này. Vui lòng thử lại.'}
                    </p>
                    {loadError === 'unavailable' && (
                        <button
                            onClick={() => setRetry(value => value + 1)}
                            className="px-4 py-2 rounded-xl border border-brand-border text-ink-primary text-xs font-bold cursor-pointer"
                        >
                            Thử lại
                        </button>
                    )}
                    <button
                        onClick={() => navigate('/')}
                        className="px-4 py-2 bg-[#ffb800] text-black font-bold text-xs rounded-xl cursor-pointer"
                    >
                        Về Trang Chủ
                    </button>
                </div>
                <Footer />
            </div>
        );
    }

    // Tach danh sach the loai phim
    const genresList = parseGenres(movie.genresText || movie.genres);
    const bookingLinks = generateBookingLinks(movie.title);
    const trailerKey = movie.trailerYoutubeKey || movie.trailer_youtube_key;

    return (
        <div className="min-h-screen flex flex-col bg-surface-base text-ink-primary font-sans selection:bg-[#ffb800] selection:text-[#09090A]">
            <Navbar />

            {/* Tieu de va diem danh gia */}
            <div className="w-full max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 pt-6">
                <button
                    onClick={() => navigate(-1)}
                    className="flex items-center gap-2 text-xs font-mono text-ink-muted hover:text-brand-text transition mb-4 cursor-pointer"
                >
                    <ArrowLeft size={16} /> Quay lại danh sách
                </button>

                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-line-subtle">
                    <div>
                        <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-ink-primary">
                            {movie.title}
                        </h1>
                        <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm text-ink-muted font-mono mt-2">
                            <span>{movie.releaseDate?.substring(0, 4) || 'N/A'}</span>
                            <span>•</span>
                            <span className="border border-line-strong px-1.5 py-0.5 rounded text-[10px] text-ink-secondary">T13 (PG-13)</span>
                            {movie.runtime && (
                                <>
                                    <span>•</span>
                                    <span className="flex items-center gap-1">
                                        <Clock size={14} /> {Math.floor(movie.runtime / 60)}h {movie.runtime % 60}m
                                    </span>
                                </>
                            )}
                        </div>
                    </div>

                    {/* Bang diem va danh gia cua nguoi dung */}
                    <div className="flex items-center gap-4">
                        <div className="flex flex-col items-start bg-surface-elevated border border-line-subtle px-3.5 py-2 rounded-xl shadow-sm dark:shadow-none">
                            <span className="text-[10px] uppercase font-mono text-ink-muted tracking-wider">ĐIỂM ĐÁNH GIÁ</span>
                            <div className="flex items-center gap-1.5 mt-0.5">
                                <Star size={18} className="fill-[#ffb800] text-[#ffb800]" />
                                <span className="text-lg font-black font-mono text-ink-primary">
                                    {scoreLabel ?? (state === 'upcoming' ? '—' : 'Chưa có')}
                                </span>
                                {scoreLabel && <span className="text-xs text-ink-muted font-mono">/10</span>}
                            </div>
                        </div>

                        <div className="flex flex-col items-start bg-surface-elevated border border-line-subtle px-3.5 py-2 rounded-xl shadow-sm dark:shadow-none">
                            <span className="text-[10px] uppercase font-mono text-ink-muted tracking-wider">BẠN ĐÁNH GIÁ</span>
                            <div className="mt-2">

                                <div className="flex items-center gap-1">
                                    {Array.from({ length: 5 }, (_, index) => {
                                        const starNumber = index + 1;
                                        const starValue = starNumber * 2;
                                        const fillPercent =
                                            userRating >= starValue
                                                ? 100
                                                : userRating === starValue - 1
                                                    ? 50
                                                    : 0;

                                        return (
                                            <button
                                                key={starNumber}
                                                type="button"
                                                disabled={ratingLoading}
                                                title={`${starValue}/10`}
                                                onClick={(event) => {
                                                    const rect = event.currentTarget.getBoundingClientRect();
                                                    const clickX = event.clientX - rect.left;
                                                    const score = clickX <= rect.width / 2
                                                        ? starValue - 1
                                                        : starValue;

                                                    handleRateMovie(score);
                                                }}
                                                className="relative h-6 w-6 cursor-pointer disabled:opacity-50"
                                            >
                                                <Star
                                                    size={20}
                                                    className="absolute inset-0 text-ink-muted/50"
                                                />

                                                {fillPercent > 0 && (
                                                    <span
                                                        className="pointer-events-none absolute inset-0 overflow-hidden"
                                                        style={{ width: `${fillPercent}%` }}
                                                    >
                                                        <Star
                                                            size={20}
                                                            className="fill-[#ffb800] text-[#ffb800]"
                                                        />
                                                    </span>
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>

                                <div className="flex items-center justify-between gap-3 mt-1">
                                    <p className="text-[10px] text-ink-muted">
                                        {ratingLoading ? (
                                            <span className="animate-pulse text-brand-text">Đang lưu...</span>
                                        ) : userRating ? (
                                            `Bạn chấm ${userRating}/10`
                                        ) : (
                                            <span>Bạn chưa chấm điểm</span>
                                        )}
                                    </p>

                                    {userRating > 0 && (
                                        <button
                                            type="button"
                                            onClick={handleDeleteRating}
                                            disabled={ratingLoading}
                                            className="text-[10px] text-red-500 dark:text-red-400 hover:text-red-400 dark:hover:text-red-300 whitespace-nowrap disabled:opacity-50 cursor-pointer transition-colors"
                                        >
                                            Hủy đánh giá
                                        </button>
                                    )}
                                </div>

                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Khung trailer va poster */}
            <div className="w-full max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 py-6">
                <div className="w-full rounded-2xl overflow-hidden bg-surface-elevated border border-line-subtle shadow-2xl light:shadow-black/10 flex flex-col lg:flex-row items-stretch">

                    {/* Khung phat trailer */}
                    <div className="w-full lg:w-[70%] relative bg-black aspect-[16/9] flex items-center justify-center shrink-0 border-b lg:border-b-0 lg:border-r border-line-subtle overflow-hidden">
                        {isPlayingTrailer && trailerKey ? (
                            <iframe
                                src={`https://www.youtube.com/embed/${trailerKey}?autoplay=1&rel=0`}
                                title={movie.title}
                                className="w-full h-full border-0"
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                allowFullScreen
                            />
                        ) : !trailerKey ? (
                            <img src={getBackdropOrYoutubeThumbnail(movie)} alt={movie.title} className="w-full h-full object-cover" />
                        ) : (
                            <button
                                type="button"
                                aria-label="Phát video giới thiệu"
                                className="relative w-full h-full cursor-pointer group flex items-center justify-center overflow-hidden"
                                onClick={() => setIsPlayingTrailer(true)}
                            >
                                <img
                                    src={getBackdropOrYoutubeThumbnail(movie)}
                                    alt={movie.title}
                                    className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                                />
                                <span className="absolute inset-0 bg-black/50 group-hover:bg-black/30 transition-colors" />

                                <span className="relative z-10 flex flex-col items-center gap-3">
                                    <span className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-black/60 text-white border border-white/25 flex items-center justify-center backdrop-blur-md transition-all duration-300 group-hover:bg-[#ffb800] group-hover:text-[#09090A] group-hover:border-[#ffb800] group-hover:scale-110 shadow-2xl">
                                        <Play className="w-7 h-7 sm:w-8 sm:h-8 fill-current translate-x-0.5" />
                                    </span>
                                </span>
                            </button>
                        )}
                    </div>

                    {/* Poster va thong so nhanh */}
                    <div className="w-full lg:w-[30%] bg-surface-elevated p-4 sm:p-5 flex flex-col justify-between">
                        <div>
                            <div className="flex items-center justify-between text-[11px] font-mono text-brand-text font-bold uppercase tracking-wider mb-3">
                                <span className="flex items-center gap-1.5">
                                    <Film size={13} /> Official Media
                                </span>
                            </div>

                            <div className="relative w-full aspect-[16/9] sm:aspect-[2/1] lg:aspect-[16/10] rounded-xl overflow-hidden bg-black/60 border border-line-subtle shadow-md group">
                                <img
                                    src={getPosterUrl(movie.posterPath, 'w780')}
                                    alt={movie.title}
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                />
                                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                                <span className="absolute bottom-2 left-2.5 text-[10px] font-mono bg-black/70 px-2 py-0.5 rounded text-gray-200 border border-white/10">
                                    Poster Gốc
                                </span>
                            </div>

                            <div className="mt-3.5 space-y-1.5">
                                <h4 className="text-sm font-bold text-ink-primary leading-snug line-clamp-2 hover:text-brand-text transition-colors">
                                    {trailerKey ? `Video giới thiệu ${movie.title}` : `Ảnh phim ${movie.title}`}
                                </h4>
                            </div>
                        </div>

                        <div className="pt-3 mt-3 border-t border-line-subtle space-y-2 text-xs font-mono">
                            <div className="flex items-center justify-between text-ink-secondary">
                                <span className="text-ink-muted flex items-center gap-1">
                                    <Clock size={13} /> Thời lượng:
                                </span>
                                <span className="font-bold text-ink-primary">{movie.runtime ? `${movie.runtime}m` : 'N/A'}</span>
                            </div>

                            <div className="flex items-center justify-between text-ink-secondary">
                                <span className="text-ink-muted flex items-center gap-1">
                                    <Heart size={13} className="text-brand-text" /> Độ phổ biến:
                                </span>
                                <span className="font-bold text-brand-text">{movie.popularity ? movie.popularity.toFixed(0) : '0'} pts</span>
                            </div>

                            {trailerKey ? (
                                <button
                                    onClick={() => setIsPlayingTrailer(true)}
                                    className="w-full mt-2 py-2 rounded-xl bg-surface-subtle hover:bg-[#ffb800] hover:text-[#09090A] border border-line-subtle hover:border-[#ffb800] text-xs font-bold text-ink-primary transition flex items-center justify-center gap-1.5 cursor-pointer font-sans"
                                >
                                    <Play size={13} className="fill-current" /> Phát video giới thiệu
                                </button>
                            ) : (
                                <p className="text-ink-muted">Chưa có video giới thiệu.</p>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Noi dung chi tiet va thong tin phim */}
            <div className="w-full max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
                <div className="lg:col-span-8 space-y-8">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="flex flex-wrap gap-2">
                            {genresList.map((g, idx) => (
                                <span key={idx} className="px-3 py-1 rounded-lg bg-surface-subtle border border-line-subtle text-xs font-semibold text-ink-secondary">
                                    {g}
                                </span>
                            ))}
                        </div>

                        <div className="flex items-center gap-2">
                            <button
                                onClick={handleToggleWatchlist}
                                disabled={actionLoading}
                                className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer disabled:opacity-50 ${inWatchlist ? 'bg-brand-soft border-brand-border text-brand-text' : 'bg-surface-subtle border-line-subtle hover:border-line-strong text-ink-primary'}`}
                            >
                                <Plus size={14} /> {inWatchlist ? 'Trong Watchlist' : 'Thêm vào Watchlist'}
                            </button>

                            <button
                                onClick={handleToggleWatchHistory}
                                disabled={actionLoading}
                                className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer disabled:opacity-50 ${inWatchHistory ? 'bg-green-500/15 border-green-500/50 text-green-600 dark:text-green-400' : 'bg-surface-subtle border-line-subtle hover:border-line-strong text-ink-primary'}`}
                            >
                                <Check size={14} /> {inWatchHistory ? 'Đã xem' : 'Đánh dấu đã xem'}
                            </button>

                            <button
                                onClick={handleToggleFavorite}
                                disabled={actionLoading}
                                className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer disabled:opacity-50 ${isFavorite ? 'bg-red-500/15 border-red-500/50 text-red-600 dark:text-red-400' : 'bg-surface-subtle border-line-subtle hover:border-line-strong text-ink-primary'}`}
                            >
                                <Heart size={14} className={isFavorite ? 'fill-red-500 dark:fill-red-400' : ''} /> {isFavorite ? 'Đã yêu thích' : 'Yêu thích'}
                            </button>
                        </div>
                    </div>

                    <div>
                        <h3 className="text-base font-bold text-brand-text uppercase tracking-wider font-mono mb-2.5">
                            Cốt truyện tác phẩm
                        </h3>
                        <p className="text-sm sm:text-base leading-relaxed text-ink-secondary">
                            {movie.overview || 'Chưa có thông tin tóm tắt.'}
                        </p>
                    </div>

                    {movie.topCast && (
                        <div>
                            <h3 className="text-base font-bold text-brand-text uppercase tracking-wider font-mono mb-4">
                                Dàn diễn viên chính
                            </h3>
                            <ActorAvatarRow topCast={movie.topCast} />
                        </div>
                    )}
                </div>

                {/* Cot phai dat ve va thong tin phu */}
                <div className="lg:col-span-4 space-y-5">

                    <div className="p-5 rounded-2xl bg-surface-elevated border border-line-subtle space-y-3.5 shadow-sm dark:shadow-none">
                        <div className="flex items-center justify-between border-b border-line-subtle pb-2">
                            <h3 className="text-xs font-bold text-brand-text uppercase tracking-widest font-mono flex items-center gap-1.5">
                                <Ticket size={15} /> Khám phá & Đặt vé
                            </h3>
                            {state === 'upcoming' && (
                                <span className="text-xs text-ink-secondary font-bold">Sắp chiếu</span>
                            )}
                        </div>

                        {canBook ? (
                            <button
                                onClick={() => setShowBookingModal(true)}
                                className="w-full py-3 px-4 rounded-xl bg-[#ffb800] hover:bg-[#ffc72c] text-[#09090A] font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-md cursor-pointer"
                            >
                                <Ticket size={18} />
                                Đặt vé ngay
                            </button>
                        ) : (
                            <p className="text-sm text-ink-secondary">{state === 'upcoming' ? 'Phim chưa phát hành nên chưa thể đặt vé.' : 'Phim hiện không mở bán vé.'}</p>
                        )}


                        <p className="text-xs text-ink-muted leading-relaxed">
                            Xem lịch chiếu tại rạp gần bạn hoặc tìm suất chiếu chính thức:
                        </p>

                        <div className="flex flex-col gap-2 pt-1 font-mono text-xs">
                            <a
                                href={bookingLinks.googleShowtimes}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="w-full py-2.5 px-3.5 rounded-xl bg-surface-subtle hover:bg-surface-subtle-hover border border-line-subtle hover:border-brand-border text-ink-secondary hover:text-ink-primary font-semibold flex items-center justify-between transition-colors"
                            >
                                <span className="flex items-center gap-2">
                                    <Ticket size={16} className="text-brand-text" /> Tìm suất chiếu rạp
                                </span>
                                <ExternalLink size={14} className="text-ink-muted" />
                            </a>

                            <a
                                href={bookingLinks.cgv}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="w-full py-2.5 px-3.5 rounded-xl bg-surface-subtle hover:bg-surface-subtle-hover border border-line-subtle hover:border-brand-border text-ink-secondary hover:text-ink-primary font-semibold flex items-center justify-between transition-colors"
                            >
                                <span className="flex items-center gap-2">
                                    <Ticket size={16} className="text-brand-text" /> Vé CGV
                                </span>
                                <ExternalLink size={14} className="text-ink-muted" />
                            </a>

                            {watchProviders?.link && (
                                <a
                                    href={watchProviders.link}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="w-full py-2.5 px-3.5 rounded-xl bg-surface-subtle hover:bg-surface-subtle-hover border border-line-subtle hover:border-brand-border text-ink-secondary hover:text-ink-primary font-semibold flex items-center justify-between transition-colors"
                                >
                                    <span className="flex items-center gap-2">
                                        <PlayCircle size={15} className="text-brand-text" /> Xem trên nền tảng số
                                    </span>
                                    <ExternalLink size={14} className="text-ink-muted" />
                                </a>
                            )}
                        </div>
                    </div>

                    <div className="p-5 rounded-2xl bg-surface-elevated border border-line-subtle space-y-4 shadow-sm dark:shadow-none">
                        <h3 className="text-xs font-bold text-ink-muted uppercase tracking-widest font-mono border-b border-line-subtle pb-2">
                            Thông tin chi tiết
                        </h3>

                        <div className="text-xs space-y-3">
                            <div className="flex justify-between">
                                <span className="text-ink-muted">Đạo diễn:</span>
                                <span className="font-bold text-ink-primary">{movie.director || 'Chưa cập nhật'}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-ink-muted">Ngày ra rạp:</span>
                                <span className="font-bold text-ink-primary">{movie.releaseDate || 'Chưa rõ'}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-ink-muted">Lượt bình chọn TMDB</span>
                                <span className="font-mono text-ink-secondary">{movie.voteCount?.toLocaleString('vi-VN') ?? '—'}</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <MovieReviewsSection key={id} movieId={id} userRating={userRating} />

            {/* Cac hang phim de xuat */}
            <div className="w-full max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 py-10 border-t border-line-subtle space-y-12">
                {/* Phim tuong tu */}
                <MovieRow
                    title="Phim Tương Tự"
                    subtitle=""
                    movies={similarMovies}
                    onSelectMovie={(selected) => navigate(`/movie/${selected.id}`)}
                />

                <div className="h-px bg-gradient-to-r from-transparent via-line-subtle to-transparent" />

                {/* Top 10 phim thinh hanh */}
                <Top10Row
                    title="Top 10 Phim Thịnh Hành Tuần Này"
                    subtitle="Bảng xếp hạng các tác phẩm được quan tâm và đánh giá cao nhất trên hệ thống"
                    movies={top10Movies}
                    onSelectMovie={(selected) => navigate(`/movie/${selected.id || selected.movie_id}`)}
                    viewAllLink="/movies?sortBy=popularity"
                />
            </div>

            <Footer />

            {/* Modal dat ve */}
            {showBookingModal && canBook && (
                <BookingModal
                    movie={movie}
                    onClose={() => setShowBookingModal(false)}
                />
            )}

            {/* Toast canh bao noi goc phai duoi */}
            {toastMessage && (
                <div
                    role="alert"
                    className="fixed bottom-6 right-6 z-50 max-w-sm flex items-start gap-3 px-4 py-3 rounded-xl bg-surface-elevated border border-amber-500/40 text-ink-primary shadow-2xl backdrop-blur-md"
                >
                    <AlertTriangle size={18} className="text-amber-500 shrink-0 mt-0.5" />
                    <p className="text-xs sm:text-sm font-medium leading-snug flex-1">
                        {toastMessage}
                    </p>
                    <button
                        type="button"
                        aria-label="Đóng thông báo"
                        onClick={() => setToastMessage('')}
                        className="text-ink-muted hover:text-ink-primary transition-colors cursor-pointer shrink-0"
                    >
                        <X size={16} />
                    </button>
                </div>
            )}
        </div>
    );
}
