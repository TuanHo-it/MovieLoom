import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Star, Plus, Check, ChevronRight } from 'lucide-react';
import { getPosterUrl } from '../utils/movieHelper';
import { apiUrl } from '../config/api';
import { getValidToken, handleAuthError } from '../utils/authHelper';

function Top3Card({ movie, rank, onSelectMovie }) {
    const [inWatchlist, setInWatchlist] = useState(false);
    const [loading, setLoading] = useState(false);
    const navigate = useNavigate();
    const movieId = movie?.id || movie?.movie_id;

    useEffect(() => {
        let cancelled = false;
        const checkWatchlist = async () => {
            const authToken = getValidToken();
            if (!authToken || !movieId) {
                if (!cancelled) setInWatchlist(false);
                return;
            }
            try {
                const res = await fetch(apiUrl(`/api/v1/user/watchlist/check/${movieId}`), {
                    headers: { Authorization: `Bearer ${authToken}` }
                });
                if (handleAuthError(res) || cancelled) return;
                if (res.ok) {
                    const data = await res.json();
                    if (!cancelled) setInWatchlist(Boolean(data.inWatchlist));
                }
            } catch (err) {
                console.error('Error checking watchlist status:', err);
            }
        };
        checkWatchlist();
        window.addEventListener('auth-change', checkWatchlist);
        return () => {
            cancelled = true;
            window.removeEventListener('auth-change', checkWatchlist);
        };
    }, [movieId]);

    const handleToggleWatchlist = async (e) => {
        e.stopPropagation();
        if (!movieId) return;
        const authToken = getValidToken();
        if (!authToken) {
            navigate('/login');
            return;
        }
        setLoading(true);
        try {
            const endpoint = inWatchlist ? '/api/v1/user/watchlist/remove' : '/api/v1/user/watchlist/add';
            const res = await fetch(apiUrl(endpoint), {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${authToken}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ movieId })
            });
            if (handleAuthError(res)) {
                navigate('/login');
                return;
            }
            if (res.ok) setInWatchlist((prev) => !prev);
        } catch (err) {
            console.error('Error toggling watchlist:', err);
        } finally {
            setLoading(false);
        }
    };

    const poster = getPosterUrl(movie.posterPath || movie.poster_path, 'w342');
    const releaseDate = movie.releaseDate || movie.release_date;
    const year = releaseDate ? String(releaseDate).substring(0, 4) : null;

    const voteAvg = movie.voteAverage ?? movie.vote_average;
    const rating = voteAvg != null && Number(voteAvg) > 0 ? Number(voteAvg).toFixed(1) : null;

    const voteCnt = movie.voteCount ?? movie.vote_count;
    const voteCount = voteCnt != null && Number(voteCnt) > 0
        ? (Number(voteCnt) >= 1000 ? `${(Number(voteCnt) / 1000).toFixed(1).replace(/\.0$/, '')}K` : String(voteCnt))
        : null;

    const runtime = movie.runtime && Number(movie.runtime) > 0 ? `${movie.runtime} phút` : null;
    const detailHref = movieId ? `/movie/${movieId}` : '/movies';

    const handleCardLinkClick = (e) => {
        if (onSelectMovie) {
            e.preventDefault();
            onSelectMovie(movie);
        }
    };

    return (
        <article
            className="relative flex gap-3.5 sm:gap-4 p-3.5 sm:p-4 rounded-2xl bg-surface-elevated border border-line-subtle hover:border-brand-border focus-within:border-brand-border hover:bg-surface-overlay/50 transition-all duration-300 group shadow-lg light:shadow-black/5 sm:min-h-[240px]"
        >
            <Link
                to={detailHref}
                onClick={handleCardLinkClick}
                aria-label={`Hạng ${rank}: Xem chi tiết phim ${movie.title}`}
                className="absolute inset-0 z-10 rounded-2xl"
            />

            <div className="relative shrink-0 w-24 sm:w-36 aspect-[2/3] rounded-xl overflow-hidden bg-black/60 border border-white/10 shadow-md">
                <img
                    src={poster}
                    alt={movie.title}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                />
                <button
                    type="button"
                    disabled={loading}
                    aria-pressed={inWatchlist}
                    aria-label={inWatchlist ? 'Bỏ khỏi danh sách xem sau' : 'Thêm vào danh sách xem sau'}
                    title={inWatchlist ? 'Bỏ khỏi danh sách xem sau' : 'Thêm vào danh sách xem sau'}
                    className={`absolute top-0 left-0 z-20 p-2 rounded-br-lg transition cursor-pointer disabled:opacity-50 ${
                        inWatchlist
                            ? 'bg-[#ffb800] text-[#09090A]'
                            : 'bg-black/80 text-white hover:text-[#ffb800]'
                    }`}
                    onClick={handleToggleWatchlist}
                >
                    {inWatchlist ? <Check size={14} /> : <Plus size={14} />}
                </button>
            </div>

            {/* Noi dung ben phai */}
            <div className="flex-1 min-w-0 flex flex-col justify-between py-1">
                <div>
                    <span
                        className={`inline-flex items-center px-2.5 py-0.5 mb-1.5 text-xs font-black font-mono rounded ${
                            rank === 1
                                ? 'bg-[#ffb800] text-[#09090A]'
                                : 'bg-brand-soft text-brand-text border border-brand-border'
                        }`}
                    >
                        #{rank}
                    </span>

                    <h3 className="font-bold text-base text-ink-primary truncate group-hover:text-brand-text transition-colors">
                        {movie.title}
                    </h3>

                    {(year || runtime) && (
                        <div className="flex items-center gap-2 text-xs text-ink-muted font-mono mt-1">
                            {year && <span>{year}</span>}
                            {year && runtime && <span>•</span>}
                            {runtime && <span>{runtime}</span>}
                        </div>
                    )}

                    {rating && (
                        <div className="flex items-center gap-1.5 text-xs font-mono mt-2">
                            <span className="flex items-center gap-1 text-ink-primary font-bold">
                                <Star size={12} className="fill-[#ffb800] text-[#ffb800]" />
                                {rating}
                            </span>
                            {voteCount && (
                                <span className="text-ink-muted">({voteCount})</span>
                            )}
                        </div>
                    )}

                    {movie.overview && (
                        <p className="text-xs text-ink-muted line-clamp-3 leading-relaxed mt-2.5 border-t border-line-subtle pt-2">
                            {movie.overview}
                        </p>
                    )}
                </div>

                <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-text group-hover:text-brand-text-strong transition mt-2">
                    Xem chi tiết <ChevronRight size={14} className="group-hover:translate-x-0.5 transition-transform" />
                </span>
            </div>
        </article>
    );
}

export default function Top10Row({
    title = "Bảng xếp hạng nổi bật tuần này",
    subtitle = "10 bộ phim nhận được nhiều sự quan tâm và tương tác nhất trên MovieLoom",
    movies = [],
    onSelectMovie,
    viewAllLink = '/movies?sortBy=popularity'
}) {
    if (!movies || movies.length === 0) {
        return null;
    }

    // Tach top 3 the lon va top 4 den 10 the nho
    const top3 = movies.slice(0, 3);
    const next7 = movies.slice(3, 10);

    return (
        <section className="font-sans text-ink-primary">
            {/* Tieu de hang top 10 */}
            <div className="flex items-end justify-between mb-4">
                <div>
                    <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight">
                        <Link
                            to={viewAllLink}
                            className="group inline-flex items-center gap-2 text-ink-primary hover:text-brand-text transition cursor-pointer rounded-md"
                        >
                            <span className="w-1.5 h-5 bg-[#ffb800] rounded-sm" />
                            {title} <ChevronRight size={20} className="text-brand-text group-hover:translate-x-1 transition-transform" />
                        </Link>
                    </h2>
                    {subtitle && (
                        <p className="text-xs text-ink-muted mt-1 ml-3.5">
                            {subtitle}
                        </p>
                    )}
                </div>

                {viewAllLink && (
                    <Link
                        to={viewAllLink}
                        className="hidden sm:inline-flex items-center gap-1 text-xs font-bold text-brand-text hover:text-brand-text-strong hover:underline transition font-sans"
                    >
                        Xem tất cả <ChevronRight size={14} />
                    </Link>
                )}
            </div>

            {/* Hang tren: top 1 den 3 */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-5">
                {top3.map((movie, idx) => (
                    <Top3Card
                        key={movie.id || idx}
                        movie={movie}
                        rank={idx + 1}
                        onSelectMovie={onSelectMovie}
                    />
                ))}
            </div>

            {/* Hang duoi: top 4 den 10 */}
            {next7.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                    {next7.map((movie, idx) => {
                        const poster = getPosterUrl(movie.posterPath || movie.poster_path, 'w185');
                        const rank = idx + 4;
                        const movieId = movie.id || movie.movie_id;
                        const detailHref = movieId ? `/movie/${movieId}` : '/movies';

                        return (
                            <Link
                                key={movieId || idx}
                                to={detailHref}
                                onClick={(e) => {
                                    if (onSelectMovie) {
                                        e.preventDefault();
                                        onSelectMovie(movie);
                                    }
                                }}
                                aria-label={`Hạng ${rank}: Xem chi tiết phim ${movie.title}`}
                                className="rounded-xl overflow-hidden bg-surface-elevated border border-line-subtle hover:border-brand-border hover:bg-surface-overlay/50 transition-all duration-300 cursor-pointer group flex flex-col justify-between shadow-md light:shadow-black/5"
                            >
                                {/* Poster kem nhan thu hang */}
                                <div className="relative aspect-[2/3] w-full bg-black/60 overflow-hidden">
                                    <span className="absolute top-0 left-0 z-10 px-2 py-0.5 text-xs font-black font-mono rounded-br-lg bg-black/85 text-[#ffd34d] border-r border-b border-[#ffb800]/30 backdrop-blur-sm">
                                        #{rank}
                                    </span>
                                    <img
                                        src={poster}
                                        alt={movie.title}
                                        loading="lazy"
                                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                    />
                                </div>

                                <div className="p-2.5 flex-1 flex items-center">
                                    <h3 className="text-xs font-semibold text-ink-primary truncate group-hover:text-brand-text transition-colors">
                                        {movie.title}
                                    </h3>
                                </div>
                            </Link>
                        );
                    })}
                </div>
            )}
        </section>
    );
}