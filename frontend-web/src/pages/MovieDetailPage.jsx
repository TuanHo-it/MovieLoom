import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
    Star, Play, Plus, Check, Heart, ArrowLeft,
    Clock, Film, Sparkles, Ticket, ExternalLink, PlayCircle
} from 'lucide-react';
import Navbar from '../components/Navbar';
import MovieRow from '../components/MovieRow';
import Top10Row from '../components/Top10Row';
import ActorAvatarRow from '../components/ActorAvatarRow';
import BookingModal from '../components/BookingModal';
import { MovieDetailSkeleton } from '../components/skeleton/MovieSkeletons';
import { getPosterUrl, getBackdropOrYoutubeThumbnail } from '../utils/movieHelper';
import { generateBookingLinks } from '../utils/ticketLinks';
import { apiUrl } from '../config/api';
import { getValidToken, handleAuthError } from '../utils/authHelper';

export default function MovieDetailPage() {
    const { id } = useParams();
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
    const [actionLoading, setActionLoading] = useState(false);
    const [watchProviders, setWatchProviders] = useState(null);
    const [showBookingModal, setShowBookingModal] = useState(false);
    
    // Tự động mở modal đặt vé khi người dùng bấm Thử lại từ trang thanh toán VNPay
    useEffect(() => {
        if (location.state?.openBooking && movie) {
            setShowBookingModal(true);
        }
    }, [location.state, movie]);

    // Phim "đang chiếu" = status Released
    const isNowPlaying = movie?.status === 'Released';

    const loadRating = async (movieId) => {
        try {
            const authToken = getValidToken();

            const response = await fetch(
                apiUrl(`/api/v1/ratings/movie/${movieId}`),
                {
                    headers: authToken ? { Authorization: `Bearer ${authToken}` } : {}
                }
            );

            if (handleAuthError(response)) return;
            if (!response.ok) return;

            const data = await response.json();

            setAverageRating(Number(data.averageScore || 0));
            setRatingCount(Number(data.ratingCount || 0));
            setUserRating(Number(data.myScore || 0));
        } catch (error) {
            console.error('Không thể tải rating:', error);
        }
    };

    useEffect(() => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        setIsPlayingTrailer(false);

        const loadMovieData = async () => {
            try {
                setLoading(true);
                // 1. Lấy chi tiết phim từ Spring Boot Backend
                const res = await fetch(apiUrl(`/api/v1/movies/${id}`));
                if (!res.ok) throw new Error('Không tìm thấy thông tin phim');
                const data = await res.json();
                setMovie(data);
                await loadRating(id);

                // 2. Lấy top phim tương tự từ AI Recommendation Service (FAISS Vector Index)
                try {
                    const similarRes = await fetch(apiUrl(`/api/v1/recommendation/similar/${id}?topK=12`));
                    if (similarRes.ok) {
                        const similarData = await similarRes.json();
                        const list = Array.isArray(similarData) ? similarData : (similarData.similar_movies || []);
                        setSimilarMovies(list);
                    }
                } catch (simErr) {
                    console.warn('Lỗi tải danh sách phim tương tự:', simErr);
                }

                // 3. Lấy Top 10 phim thịnh hành cho hàng riêng biệt
                try {
                    const topRes = await fetch(apiUrl('/api/v1/movies/top10'));
                    if (topRes.ok) {
                        const allTop = await topRes.json();
                        setTop10Movies(allTop);
                    }
                } catch (topErr) {
                    console.warn('Lỗi tải Top 10 thịnh hành:', topErr);
                }

                // 4. Kiểm tra trạng thái watchlist, watch history & favorites nếu đăng nhập
                const authToken = getValidToken();
                if (authToken) {
                    const [watchlistRes, historyRes, favoritesRes] = await Promise.all([
                        fetch(apiUrl(`/api/v1/user/watchlist/check/${id}`), {
                            headers: { 'Authorization': `Bearer ${authToken}` }
                        }).catch(() => null),
                        fetch(apiUrl(`/api/v1/user/watch-history/check/${id}`), {
                            headers: { 'Authorization': `Bearer ${authToken}` }
                        }).catch(() => null),
                        fetch(apiUrl(`/api/v1/user/favorites/check/${id}`), {
                            headers: { 'Authorization': `Bearer ${authToken}` }
                        }).catch(() => null)
                    ]);

                    if (handleAuthError(watchlistRes) || handleAuthError(historyRes) || handleAuthError(favoritesRes)) {
                        // Token không hợp lệ hoặc đã hết hạn, đã tự động dọn dẹp auth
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

                // 5. Lấy danh sách nền tảng phát trực tuyến từ TMDB Watch Providers
                const tmdbKey = import.meta.env.VITE_TMDB_API_KEY;
                if (tmdbKey) {
                    try {
                        const providerRes = await fetch(
                            `https://api.themoviedb.org/3/movie/${id}/watch/providers?api_key=${tmdbKey}`
                        );
                        if (providerRes.ok) {
                            const pData = await providerRes.json();
                            const localeData = pData.results?.VN || pData.results?.US;
                            if (localeData && localeData.link) {
                                setWatchProviders(localeData);
                            }
                        }
                    } catch (pErr) {
                        console.warn('Không thể tải watch providers:', pErr);
                    }
                }
            } catch (err) {
                console.error('Fetch movie detail error:', err);
            } finally {
                setLoading(false);
            }
        };

        if (id) {
            loadMovieData();
        }
    }, [id]);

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

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || 'Không thể lưu đánh giá');
            }

            setUserRating(data.myScore || score);
            setAverageRating(data.averageScore || 0);
            setRatingCount(data.ratingCount || 0);
        } catch (error) {
            console.error('Lỗi gửi rating:', error);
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

            if (!response.ok) {
                throw new Error('Không thể hủy đánh giá');
            }

            setUserRating(0);
            await loadRating(id);
        } catch (error) {
            console.error('Lỗi hủy rating:', error);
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
            <div className="min-h-screen bg-[#09090A] text-white font-sans selection:bg-[#ffb800] selection:text-[#09090A]">
                <Navbar />
                <MovieDetailSkeleton />
            </div>
        );
    }

    if (!movie) {
        return (
            <div className="min-h-screen bg-[#09090A] text-white flex flex-col items-center justify-center gap-4 font-mono">
                <p className="text-gray-400">Không tìm thấy thông tin tác phẩm này.</p>
                <button
                    onClick={() => navigate('/')}
                    className="px-4 py-2 bg-[#ffb800] text-black font-bold text-xs rounded-xl cursor-pointer"
                >
                    Về Trang Chủ
                </button>
            </div>
        );
    }

    // Tách genres từ chuỗi text lưu trong MySQL (ví dụ: "Action Adventure Sci-Fi")
    const genresList = movie.genresText ? movie.genresText.split(' ').filter(Boolean) : [];
    const bookingLinks = generateBookingLinks(movie.title);

    return (
        <div className="min-h-screen bg-[#09090A] text-white font-sans selection:bg-[#ffb800] selection:text-[#09090A]">
            <Navbar />

            {/* 1. TOP HEADER & METADATA BAR */}
            <div className="max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 pt-6">
                <button
                    onClick={() => navigate(-1)}
                    className="flex items-center gap-2 text-xs font-mono text-gray-400 hover:text-[#ffb800] transition mb-4 cursor-pointer"
                >
                    <ArrowLeft size={16} /> Quay lại danh sách
                </button>

                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-white/10">
                    <div>
                        <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-white">
                            {movie.title}
                        </h1>
                        <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm text-[#9494A0] font-mono mt-2">
                            <span>{movie.releaseDate?.substring(0, 4) || 'N/A'}</span>
                            <span>•</span>
                            <span className="border border-white/20 px-1.5 py-0.5 rounded text-[10px] text-gray-300">T13 (PG-13)</span>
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

                    {/* Scoreboard */}
                    <div className="flex items-center gap-4">
                        <div className="flex flex-col items-start bg-[#121215] border border-white/10 px-3.5 py-2 rounded-xl">
                            <span className="text-[10px] uppercase font-mono text-gray-400 tracking-wider">ĐIỂM ĐÁNH GIÁ</span>
                            <div className="flex items-center gap-1.5 mt-0.5">
                                <Star size={18} className="fill-[#ffb800] text-[#ffb800]" />
                                <span className="text-lg font-black font-mono text-white">
                                    {/* {averageRating > 0 ? averageRating.toFixed(1) : movie.voteAverage ? Number(movie.voteAverage).toFixed(1) : 'Chưa có'} */}
                                    {/* {movie.voteAverage ? Number(movie.voteAverage).toFixed(1) : 'Chưa có'} */}
                                    <span className="text-lg font-black font-mono text-white">
                                        {(() => {
                                            // Bắt an toàn cả tên biến camelCase và snake_case từ API
                                            const rawTmdbScore = movie.voteAverage ?? movie.vote_average ?? 0;
                                            const rawTmdbCount = movie.voteCount ?? movie.vote_count ?? 0;

                                            // Chuyển đổi sang số
                                            const tmdbScore = Number(rawTmdbScore) || 0;
                                            const tmdbCount = Number(rawTmdbCount) || 0;

                                            const localScore = Number(averageRating) || 0;
                                            const localCount = Number(ratingCount) || 0;

                                            // Nếu không có bất kỳ lượt vote nào từ cả 2 phía
                                            const totalVotes = tmdbCount + localCount;
                                            if (totalVotes === 0) return 'Chưa có';

                                            // Tính Weighted Average (Trung bình có trọng số)
                                            const combinedScore = ((tmdbScore * tmdbCount) + (localScore * localCount)) / totalVotes;

                                            return combinedScore.toFixed(1);
                                        })()}
                                    </span>
                                </span>
                                <span className="text-xs text-gray-500 font-mono">/10</span>
                                {/* <span className="text-xs text-gray-500 font-mono">
                                    {ratingCount} lượt đánh giá
                                </span> */}
                            </div>
                        </div>

                        <div className="flex flex-col items-start bg-[#121215] border border-white/10 px-3.5 py-2 rounded-xl">
                            <span className="text-[10px] uppercase font-mono text-gray-400 tracking-wider">BẠN ĐÁNH GIÁ</span>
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
                                                    className="absolute inset-0 text-gray-500"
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
                                    <p className="text-[10px] text-gray-400">
                                        {ratingLoading ? (
                                            <span className="animate-pulse text-[#ffb800]">Đang lưu...</span>
                                        ) : userRating ? (
                                            `Bạn chấm ${userRating}/10`
                                        ) : (
                                            <span>Bạn đã chấm <strong className="text-[#ffb800]">{userRating}/10</strong> điểm</span>
                                        )}
                                    </p>

                                    {userRating > 0 && (
                                        <button
                                            type="button"
                                            onClick={handleDeleteRating}
                                            disabled={ratingLoading}
                                            className="text-[10px] text-red-400 hover:text-red-300 whitespace-nowrap disabled:opacity-50 cursor-pointer transition-colors"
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

            {/* 2. MEDIA HERO (POSTER + TRAILER) */}
            <div className="max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 py-6">
                <div className="w-full rounded-2xl overflow-hidden bg-[#101014] border border-white/10 shadow-2xl flex flex-col lg:flex-row items-stretch">

                    {/* CỘT TRÁI: TRAILER VIDEO PLAYER */}
                    <div className="w-full lg:w-[70%] relative bg-black aspect-[16/9] flex items-center justify-center shrink-0 border-b lg:border-b-0 lg:border-r border-white/10 overflow-hidden">
                        {isPlayingTrailer && movie.trailerYoutubeKey ? (
                            <iframe
                                src={`https://www.youtube.com/embed/${movie.trailerYoutubeKey}?autoplay=1&rel=0`}
                                title={movie.title}
                                className="w-full h-full border-0"
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                allowFullScreen
                            />
                        ) : (
                            <div
                                className="relative w-full h-full cursor-pointer group flex items-center justify-center overflow-hidden"
                                onClick={() => setIsPlayingTrailer(true)}
                            >
                                <img
                                    src={getBackdropOrYoutubeThumbnail(movie)}
                                    alt={movie.title}
                                    className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                                />
                                <div className="absolute inset-0 bg-black/50 group-hover:bg-black/30 transition-colors" />

                                <div className="relative z-10 flex flex-col items-center gap-3">
                                    <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-black/60 text-white border border-white/25 flex items-center justify-center backdrop-blur-md transition-all duration-300 group-hover:bg-[#ffb800] group-hover:text-[#09090A] group-hover:border-[#ffb800] group-hover:scale-110 shadow-2xl">
                                        <Play className="w-7 h-7 sm:w-8 sm:h-8 fill-current translate-x-0.5" />
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* CỘT PHẢI: POSTER + METADATA */}
                    <div className="w-full lg:w-[30%] bg-[#141419] p-4 sm:p-5 flex flex-col justify-between">
                        <div>
                            <div className="flex items-center justify-between text-[11px] font-mono text-[#ffb800] font-bold uppercase tracking-wider mb-3">
                                <span className="flex items-center gap-1.5">
                                    <Film size={13} /> Official Media
                                </span>
                                <span className="text-gray-400 font-normal">HD 1080p</span>
                            </div>

                            <div className="relative w-full aspect-[16/9] sm:aspect-[2/1] lg:aspect-[16/10] rounded-xl overflow-hidden bg-black/60 border border-white/10 shadow-md group">
                                <img
                                    src={getPosterUrl(movie.posterPath, 'w780')}
                                    alt={movie.title}
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                />
                                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                                <span className="absolute bottom-2 left-2.5 text-[10px] font-mono bg-black/70 px-2 py-0.5 rounded text-gray-300 border border-white/10">
                                    Poster Gốc
                                </span>
                            </div>

                            <div className="mt-3.5 space-y-1.5">
                                <h4 className="text-sm font-bold text-white leading-snug line-clamp-2 hover:text-[#ffd34d] transition-colors">
                                    "{movie.title} - Official Theatrical Trailer"
                                </h4>
                            </div>
                        </div>

                        <div className="pt-3 mt-3 border-t border-white/10 space-y-2 text-xs font-mono">
                            <div className="flex items-center justify-between text-gray-300">
                                <span className="text-gray-400 flex items-center gap-1">
                                    <Clock size={13} /> Thời lượng:
                                </span>
                                <span className="font-bold text-white">{movie.runtime ? `${movie.runtime}m` : 'N/A'}</span>
                            </div>

                            <div className="flex items-center justify-between text-gray-300">
                                <span className="text-gray-400 flex items-center gap-1">
                                    <Heart size={13} className="text-[#ffb800]" /> Độ phổ biến:
                                </span>
                                <span className="font-bold text-[#ffd34d]">{movie.popularity ? movie.popularity.toFixed(0) : '0'} pts</span>
                            </div>

                            <button
                                onClick={() => setIsPlayingTrailer(true)}
                                className="w-full mt-2 py-2 rounded-xl bg-white/5 hover:bg-[#ffb800] hover:text-[#09090A] border border-white/10 hover:border-[#ffb800] text-xs font-bold text-white transition flex items-center justify-center gap-1.5 cursor-pointer font-sans"
                            >
                                <Play size={13} className="fill-current" /> Phát ngay trên khung
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* 3. CHI TIẾT NỘI DUNG & THÔNG SỐ */}
            <div className="max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
                <div className="lg:col-span-8 space-y-8">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="flex flex-wrap gap-2">
                            {genresList.map((g, idx) => (
                                <span key={idx} className="px-3 py-1 rounded-lg bg-white/5 border border-white/10 text-xs font-semibold text-gray-300">
                                    {g}
                                </span>
                            ))}
                        </div>

                        <div className="flex items-center gap-2">
                            <button
                                onClick={handleToggleWatchlist}
                                disabled={actionLoading}
                                className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer disabled:opacity-50 ${inWatchlist ? 'bg-[#ffb800]/15 border-[#ffb800]/60 text-[#ffd34d]' : 'bg-white/5 border-white/10 hover:border-white/25 text-white'}`}
                            >
                                <Plus size={14} /> {inWatchlist ? 'Trong Watchlist' : 'Thêm vào Watchlist'}
                            </button>

                            <button
                                onClick={handleToggleWatchHistory}
                                disabled={actionLoading}
                                className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer disabled:opacity-50 ${inWatchHistory ? 'bg-green-500/15 border-green-500/60 text-green-400' : 'bg-white/5 border-white/10 hover:border-white/25 text-white'}`}
                            >
                                <Check size={14} /> {inWatchHistory ? 'Đã xem' : 'Đánh dấu đã xem'}
                            </button>

                            <button
                                onClick={handleToggleFavorite}
                                disabled={actionLoading}
                                className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer disabled:opacity-50 ${isFavorite ? 'bg-red-500/15 border-red-500/60 text-red-400' : 'bg-white/5 border-white/10 hover:border-white/25 text-white'}`}
                            >
                                <Heart size={14} className={isFavorite ? 'fill-red-400' : ''} /> {isFavorite ? 'Đã yêu thích' : 'Yêu thích'}
                            </button>
                        </div>
                    </div>

                    <div>
                        <h3 className="text-base font-bold text-[#ffb800] uppercase tracking-wider font-mono mb-2.5">
                            Cốt truyện tác phẩm
                        </h3>
                        <p className="text-sm sm:text-base leading-relaxed text-gray-300">
                            {movie.overview || 'Chưa có thông tin tóm tắt.'}
                        </p>
                    </div>

                    {movie.topCast && (
                        <div>
                            <h3 className="text-base font-bold text-[#ffb800] uppercase tracking-wider font-mono mb-4">
                                Dàn diễn viên chính
                            </h3>
                            <ActorAvatarRow topCast={movie.topCast} />
                        </div>
                    )}
                </div>

                {/* CỘT PHẢI: THÔNG TIN CHI TIẾT & ĐẶT VÉ */}
                <div className="lg:col-span-4 space-y-5">

                    {/* KHỐI ĐẶT VÉ & XEM PHIM */}
                    <div className="p-5 rounded-2xl bg-[#121215] border border-white/10 space-y-3.5">
                        <div className="flex items-center justify-between border-b border-white/10 pb-2">
                            <h3 className="text-xs font-bold text-[#ffb800] uppercase tracking-widest font-mono flex items-center gap-1.5">
                                <Ticket size={15} /> Khám phá & Đặt vé
                            </h3>
                            {isNowPlaying && (
                                <span className="text-[10px] font-bold font-mono px-2 py-0.5 rounded-full bg-green-500/15 text-green-400 border border-green-500/30 flex items-center gap-1">
                                    ● Đang chiếu
                                </span>
                            )}
                        </div>

                        {/* NÚT ĐẶT VÉ CHÍNH — tạm bỏ điều kiện để test */}
                        <button
                            onClick={() => setShowBookingModal(true)}
                            className="w-full py-3 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-lg shadow-[#ffb800]/20 cursor-pointer"
                            style={{
                                background: 'linear-gradient(135deg, #ffb800, #ffd34d)',
                                color: '#09090A',
                            }}
                        >
                            <Ticket size={18} />
                            🎟 Đặt vé ngay
                        </button>


                        <p className="text-xs text-gray-400 leading-relaxed">
                            Xem lịch chiếu tại rạp gần bạn hoặc tìm suất chiếu chính thức:
                        </p>

                        <div className="flex flex-col gap-2 pt-1 font-mono text-xs">
                            {/* Nút tìm suất chiếu toàn quốc qua Google */}
                            <a
                                href={bookingLinks.googleShowtimes}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="w-full py-2.5 px-3.5 rounded-xl bg-gradient-to-r from-[#ffb800] to-[#ffd34d] text-black font-bold flex items-center justify-between hover:opacity-90 transition shadow-lg"
                            >
                                <span className="flex items-center gap-2">
                                    <Ticket size={16} /> Tìm suất chiếu rạp
                                </span>
                                <ExternalLink size={14} />
                            </a>

                            {/* Cụm nút rạp CGV & Galaxy */}
                            <div className="grid grid-cols-2 gap-2">
                                <a
                                    href={bookingLinks.cgv}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="py-2 px-3 rounded-xl bg-white/5 border border-white/10 hover:border-red-500/50 hover:bg-red-500/10 text-gray-200 transition flex items-center justify-between"
                                >
                                    <span>Vé CGV</span>
                                    <ExternalLink size={12} className="text-gray-400" />
                                </a>

                                <a
                                    href={bookingLinks.galaxy}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="py-2 px-3 rounded-xl bg-white/5 border border-white/10 hover:border-orange-500/50 hover:bg-orange-500/10 text-gray-200 transition flex items-center justify-between"
                                >
                                    <span>Galaxy Cinema</span>
                                    <ExternalLink size={12} className="text-gray-400" />
                                </a>
                            </div>

                            {/* Nút xem Online (nếu JustWatch/TMDB có dữ liệu) */}
                            {watchProviders?.link && (
                                <a
                                    href={watchProviders.link}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="mt-1 py-2 px-3 rounded-xl bg-blue-500/10 border border-blue-500/30 hover:bg-blue-500/20 text-blue-400 transition flex items-center justify-between"
                                >
                                    <span className="flex items-center gap-2">
                                        <PlayCircle size={14} /> Xem trên nền tảng số
                                    </span>
                                    <ExternalLink size={12} />
                                </a>
                            )}
                        </div>
                    </div>

                    <div className="p-5 rounded-2xl bg-[#121215] border border-white/10 space-y-4">
                        <h3 className="text-xs font-bold text-gray-400 uppercase tracking-widest font-mono border-b border-white/10 pb-2">
                            Thông tin chi tiết
                        </h3>

                        <div className="text-xs space-y-3">
                            <div className="flex justify-between">
                                <span className="text-gray-400">Đạo diễn:</span>
                                <span className="font-bold text-white">{movie.director || 'Chưa cập nhật'}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-400">Ngày ra rạp:</span>
                                <span className="font-bold text-white">{movie.releaseDate || 'Chưa rõ'}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-400">Lượt bình chọn:</span>
                                <span className="font-mono text-gray-200">{movie.voteCount?.toLocaleString() || '0'}</span>
                            </div>
                        </div>
                    </div>

                    <div className="p-5 rounded-2xl bg-[#ffb800]/10 border border-[#ffb800]/30 space-y-2">
                        <div className="flex items-center gap-2 text-xs font-bold text-[#ffb800] uppercase font-mono">
                            <Sparkles size={15} /> Nhận định điện ảnh AI
                        </div>
                        <p className="text-xs text-[#ffd34d] leading-relaxed">
                            Dữ liệu đối soát từ TMDB cho thấy tác phẩm nhận được sự quan tâm lớn. Vector Index đánh giá mức độ tương thích cao với người xem yêu thích thể loại {movie.genresText || 'này'}.
                        </p>
                    </div>
                </div>
            </div>

            {/* 4. CÁC HÀNG PHIM ĐỀ XUẤT (2 HÀNG RIÊNG BIỆT) */}
            <div className="max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 py-10 border-t border-white/10 space-y-12">
                {/* HÀNG 1: PHIM TƯƠNG TỰ (AI VECTOR FAISS) */}
                <MovieRow
                    title="Tác phẩm tương tự (More Like This)"
                    subtitle="Gợi ý thông minh dựa trên độ tương đồng nội dung & vector embedding (FAISS Engine)"
                    movies={similarMovies}
                    onSelectMovie={(selected) => navigate(`/movie/${selected.id}`)}
                />

                <div className="h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />

                {/* HÀNG 2: TOP 10 THỊNH HÀNH TRÊN MOVIESTREAM */}
                <Top10Row
                    title="Top 10 Phim Thịnh Hành Tuần Này"
                    subtitle="Bảng xếp hạng các tác phẩm được quan tâm và đánh giá cao nhất trên hệ thống"
                    movies={top10Movies}
                    onSelectMovie={(selected) => navigate(`/movie/${selected.id || selected.movie_id}`)}
                    viewAllLink="/movies?sortBy=popularity"
                />
            </div>

            <footer className="border-t border-white/10 bg-[#09090A] py-8 text-center text-xs font-mono text-[#828290]">
                © 2026 MOVIESTREAM — RECOMMENDATION ENGINE · MOVIE DETAILS ARCHIVE
            </footer>

            {/* BOOKING MODAL */}
            {showBookingModal && movie && (
                <BookingModal
                    movie={movie}
                    onClose={() => setShowBookingModal(false)}
                />
            )}
        </div>
    );
}