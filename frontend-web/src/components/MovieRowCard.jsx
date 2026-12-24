import React, { useState, useEffect } from 'react';
import { Play, Star, Calendar, Clock, Bookmark, Check, Sparkles } from 'lucide-react';
import { getPosterUrl, parseGenres } from '../utils/movieHelper';
import { Link, useNavigate } from 'react-router-dom';
import { apiUrl } from '../config/api';
import { getValidToken, handleAuthError } from '../utils/authHelper';

export default function MovieRowCard({ movie, onSelectMovie }) {
  const [inWatchlist, setInWatchlist] = useState(false);
  const [inWatchHistory, setInWatchHistory] = useState(false);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    const checkStatus = async () => {
      const authToken = getValidToken();
      if (!authToken || !movie?.id) {
        if (!cancelled) {
          setInWatchlist(false);
          setInWatchHistory(false);
        }
        return;
      }
      try {
        const [watchlistRes, historyRes] = await Promise.all([
          fetch(apiUrl(`/api/v1/user/watchlist/check/${movie.id}`), {
            headers: { 'Authorization': `Bearer ${authToken}` }
          }),
          fetch(apiUrl(`/api/v1/user/watch-history/check/${movie.id}`), {
            headers: { 'Authorization': `Bearer ${authToken}` }
          })
        ]);
        if (handleAuthError(watchlistRes) || handleAuthError(historyRes) || cancelled) {
          return;
        }
        if (watchlistRes.ok) {
          const wl = await watchlistRes.json();
          if (!cancelled) setInWatchlist(Boolean(wl.inWatchlist));
        }
        if (historyRes.ok) {
          const wh = await historyRes.json();
          if (!cancelled) setInWatchHistory(Boolean(wh.inWatchHistory));
        }
      } catch (err) {
        console.error('Error checking status:', err);
      }
    };
    checkStatus();
    window.addEventListener('auth-change', checkStatus);
    return () => {
      cancelled = true;
      window.removeEventListener('auth-change', checkStatus);
    };
  }, [movie?.id]);

  if (!movie) return null;

  const handleToggleWatchlist = async (e) => {
    e.stopPropagation();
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
          'Authorization': `Bearer ${authToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ movieId: movie.id })
      });
      if (handleAuthError(res)) {
        navigate('/login');
        return;
      }
      if (res.ok) setInWatchlist(!inWatchlist);
    } catch (err) {
      console.error('Error toggling watchlist:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleToggleWatched = async (e) => {
    e.stopPropagation();
    const authToken = getValidToken();
    if (!authToken) {
      navigate('/login');
      return;
    }
    setLoading(true);
    try {
      const endpoint = inWatchHistory ? '/api/v1/user/watch-history/remove' : '/api/v1/user/watch-history/mark';
      const res = await fetch(apiUrl(endpoint), {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${authToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ movieId: movie.id })
      });
      if (handleAuthError(res)) {
        navigate('/login');
        return;
      }
      if (res.ok) setInWatchHistory(!inWatchHistory);
    } catch (err) {
      console.error('Error toggling watch history:', err);
    } finally {
      setLoading(false);
    }
  };

  const posterSrc = getPosterUrl(movie.posterPath || movie.poster_path || movie.img || movie.poster, 'w342');

  // Kiem tra phim sap chieu
  const rawStatus = movie.status || '';
  const rawDate = movie.releaseDate || movie.release_date || movie.year || '';
  const releaseYear = rawDate ? String(rawDate).substring(0, 4) : '';

  const isUpcoming = rawStatus.toLowerCase() === 'upcoming' || (rawDate && new Date(rawDate) > new Date());

  // Lay diem danh gia khi phim khong phai sap chieu
  const rawVote = movie.voteAverage ?? movie.vote_average ?? movie.rating;
  const hasValidVote = rawVote !== null && rawVote !== undefined && Number(rawVote) > 0;
  const rating = hasValidVote ? Number(rawVote).toFixed(1) : null;

  // Lay diem tuong dong tu goi y AI
  const simScore = movie.similarity_score ?? movie.similarityScore;
  const simPercentage = (simScore != null && Number(simScore) > 0) ? Math.round(Number(simScore) * 100) : null;

  const rawGenres = movie.genres || movie.genres_text || movie.genresText || movie.gen;
  const parsedGenres = parseGenres(rawGenres);
  const genres = parsedGenres.length > 0 ? parsedGenres.slice(0, 2).join(', ') : 'Điện ảnh';

  const movieId = movie.id || movie.movie_id;
  const detailHref = movieId ? `/movie/${movieId}` : '/movies';

  const handleLinkClick = (e) => {
    if (onSelectMovie) {
      e.preventDefault();
      onSelectMovie(movie);
    }
  };

  return (
    <article
      className="
        group relative select-none overflow-hidden rounded-2xl
        border border-line-subtle bg-surface-elevated
        dark:bg-gradient-to-b dark:from-[#17171c] dark:to-[#0f0f13]
        shadow-sm light:shadow-black/5
        transition-all duration-300 ease-out
        hover:-translate-y-1.5 hover:border-brand-border
        focus-within:-translate-y-1.5 focus-within:border-brand-border
        hover:shadow-[0_14px_30px_-10px_rgba(255,184,0,0.22),0_6px_16px_-6px_rgba(0,0,0,0.18)]
        dark:hover:shadow-[0_16px_36px_-10px_rgba(255,184,0,0.25),0_8px_20px_-6px_rgba(0,0,0,0.8)]
        w-full h-full flex flex-col justify-between
      "
    >
      {/* Lien ket chinh phu toan bo the phim (khong long button ben trong) */}
      <Link
        to={detailHref}
        onClick={handleLinkClick}
        aria-label={`Xem chi tiết phim ${movie.title || ''}`}
        className="absolute inset-0 z-10 rounded-2xl"
      />

      {/* Khung poster */}
      <div className="relative aspect-[2/3] w-full overflow-hidden bg-black/60">
        <img
          src={posterSrc}
          alt={movie.title || 'Áp phích phim'}
          loading="lazy"
          onError={(e) => {
            e.target.src = 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?q=80&w=342&auto=format&fit=crop';
          }}
          className="
            h-full w-full object-cover
            transition-transform duration-500 ease-out
            group-hover:scale-105 group-hover:brightness-105
          "
        />

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent dark:from-[#0f0f13] opacity-75" />

        {/* Nhan trang thai hoac diem danh gia goc tren trai */}
        {isUpcoming ? (
          <div className="pointer-events-none absolute left-2.5 top-2.5 z-10 flex items-center gap-1 rounded-md bg-black/80 px-2 py-0.5 shadow-md border border-[#ffb800]/40 backdrop-blur-sm">
            <Clock size={11} className="text-[#ffb800] stroke-[2.5]" />
            <span className="font-sans text-xs font-bold text-[#ffd34d]">
              Sắp chiếu
            </span>
          </div>
        ) : (
          <div className="pointer-events-none absolute left-2.5 top-2.5 z-10 flex flex-col gap-1 items-start">
            {rating && (
              <div className="flex items-center gap-1 rounded-md border border-[#ffb800]/30 bg-black/75 px-1.5 py-0.5 shadow-md backdrop-blur-sm">
                <Star size={11} className="fill-[#ffb800] text-[#ffb800]" />
                <span className="font-mono text-xs font-bold text-[#ffd34d]">{rating}</span>
              </div>
            )}
          </div>
        )}

        {/* Nut luu watchlist va danh dau da xem (nam ngang hang voi Link, z-20) */}
        <div className="absolute right-2 top-2 z-20 flex gap-1.5">
          <button
            type="button"
            onClick={handleToggleWatchlist}
            disabled={loading}
            aria-pressed={inWatchlist}
            aria-label={inWatchlist ? 'Bỏ khỏi danh sách xem sau' : 'Thêm vào danh sách xem sau'}
            className={`
              flex h-9 w-9 items-center justify-center rounded-full
              border backdrop-blur-md transition-all duration-200 active:scale-90 cursor-pointer
              ${inWatchlist
                ? 'border-[#ffb800]/60 bg-[#ffb800] text-black'
                : 'touch-visible border-white/15 bg-black/65 text-white opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 hover:border-[#ffb800]/50 hover:bg-black/85'
              }
            `}
            title={inWatchlist ? 'Bỏ khỏi danh sách xem sau' : 'Thêm vào danh sách xem sau'}
          >
            <Bookmark size={14} className={inWatchlist ? 'fill-current' : ''} />
          </button>
          <button
            type="button"
            onClick={handleToggleWatched}
            disabled={loading}
            aria-pressed={inWatchHistory}
            aria-label={inWatchHistory ? 'Bỏ khỏi lịch sử đã xem' : 'Đánh dấu đã xem'}
            className={`
              flex h-9 w-9 items-center justify-center rounded-full
              border backdrop-blur-md transition-all duration-200 active:scale-90 cursor-pointer
              ${inWatchHistory
                ? 'border-emerald-400/60 bg-emerald-400 text-black'
                : 'touch-visible border-white/15 bg-black/65 text-white opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 hover:border-emerald-400/50 hover:bg-black/85'
              }
            `}
            title={inWatchHistory ? 'Bỏ khỏi lịch sử' : 'Đánh dấu đã xem'}
          >
            <Check size={14} className={inWatchHistory ? 'fill-current' : ''} />
          </button>
        </div>

        {/* Bieu tuong phat khi hover */}
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-300">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#ffb800] text-black shadow-lg transform scale-75 group-hover:scale-100 transition-transform duration-300">
            <Play size={16} className="ml-0.5 fill-current" />
          </div>
        </div>
      </div>

      {/* Thong tin tom tat ben duoi */}
      <div className="p-3 flex flex-col justify-between flex-1">
        <div>
          <h3 className="truncate text-xs sm:text-sm font-bold text-ink-primary group-hover:text-brand-text transition-colors duration-200">
            {movie.title}
          </h3>

          <div className="mt-1.5 flex items-center justify-between text-xs text-ink-muted font-mono">
            <span className="truncate max-w-[65%] text-ink-muted font-sans">{genres}</span>
            {releaseYear && (
              <span className={`shrink-0 flex items-center gap-1 ${isUpcoming ? 'text-brand-text font-bold' : ''}`}>
                <Calendar size={11} className="text-brand-text/80" />
                {releaseYear}
              </span>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}