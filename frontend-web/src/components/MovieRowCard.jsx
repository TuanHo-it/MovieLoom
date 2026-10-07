import React, { useState, useEffect } from 'react';
import { Play, Star, Calendar, Clock, Bookmark, Check, Sparkles } from 'lucide-react';
import { getPosterUrl } from '../utils/movieHelper';
import { useNavigate } from 'react-router-dom';
import { apiUrl } from '../config/api';
import { getValidToken, handleAuthError } from '../utils/authHelper';

export default function MovieRowCard({ movie, onSelectMovie }) {
  const [inWatchlist, setInWatchlist] = useState(false);
  const [inWatchHistory, setInWatchHistory] = useState(false);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const checkStatus = async () => {
      const authToken = getValidToken();
      if (!authToken || !movie?.id) return;
      try {
        const [watchlistRes, historyRes] = await Promise.all([
          fetch(apiUrl(`/api/v1/user/watchlist/check/${movie.id}`), {
            headers: { 'Authorization': `Bearer ${authToken}` }
          }),
          fetch(apiUrl(`/api/v1/user/watch-history/check/${movie.id}`), {
            headers: { 'Authorization': `Bearer ${authToken}` }
          })
        ]);
        if (handleAuthError(watchlistRes) || handleAuthError(historyRes)) {
          return;
        }
        if (watchlistRes.ok) setInWatchlist((await watchlistRes.json()).inWatchlist);
        if (historyRes.ok) setInWatchHistory((await historyRes.json()).inWatchHistory);
      } catch (err) {
        console.error('Error checking status:', err);
      }
    };
    checkStatus();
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

  // 1. Chuan hoa poster tu TMDB / DB
  const posterSrc = getPosterUrl(movie.posterPath || movie.poster_path || movie.img || movie.poster, 'w342');

  // 2. Kiem tra phim sap chieu
  const rawStatus = movie.status || '';
  const rawDate = movie.releaseDate || movie.release_date || movie.year || '';
  const releaseYear = rawDate ? String(rawDate).substring(0, 4) : '';

  const isUpcoming = rawStatus.toLowerCase() === 'upcoming' || (rawDate && new Date(rawDate) > new Date());

  // 3. Lay diem vote rating tu database (chi lay khi khong phai sap chieu)
  const rawVote = movie.voteAverage ?? movie.vote_average ?? movie.rating;
  const hasValidVote = rawVote !== null && rawVote !== undefined && Number(rawVote) > 0;
  const rating = hasValidVote ? Number(rawVote).toFixed(1) : null;

  // 3.1 Lay diem tuong dong neu la goi y AI
  const simScore = movie.similarity_score ?? movie.similarityScore;
  const simPercentage = (simScore != null && Number(simScore) > 0) ? Math.round(Number(simScore) * 100) : null;

  // 4. The loai
  const rawGenres = movie.genres || movie.genres_text || movie.genresText || movie.gen;
  const genres = Array.isArray(rawGenres)
    ? rawGenres.slice(0, 2).join(', ')
    : String(rawGenres || 'Điện ảnh').split(' ').slice(0, 2).join(', ');

  const movieId = movie.id || movie.movie_id;

  const handleClick = (e) => {
    e.preventDefault();
    if (onSelectMovie) {
      onSelectMovie(movie);
    } else if (movieId) {
      navigate(`/movie/${movieId}`);
    }
  };

  return (
    <div
      onClick={handleClick}
      className="
        group relative cursor-pointer select-none overflow-hidden rounded-2xl
        border border-white/10 bg-gradient-to-b from-[#17171c] to-[#0f0f13]
        transition-all duration-300 ease-out
        hover:-translate-y-1.5 hover:border-[#ffb800]/50
        hover:shadow-[0_16px_36px_-10px_rgba(255,184,0,0.25),0_8px_20px_-6px_rgba(0,0,0,0.8)]
        w-full h-full flex flex-col justify-between
      "
    >
      {/* Poster Container */}
      <div className="relative aspect-[2/3] w-full overflow-hidden bg-black/60">
        <img
          src={posterSrc}
          alt={movie.title || 'Movie Poster'}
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

        {/* Gradient shadow overlay */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0f0f13] via-transparent to-transparent opacity-80" />

        {/* Top Left Badge: Sắp chiếu HOẶC Similarity Match HOẶC Vote Rating */}
        {isUpcoming ? (
          <div className="absolute left-2.5 top-2.5 z-10 flex items-center gap-1 rounded-md bg-gradient-to-r from-[#38bdf8] to-[#0284c7] px-2 py-0.5 shadow-md shadow-sky-500/20 border border-sky-300/30">
            <Clock size={10} className="text-white stroke-[2.5]" />
            <span className="font-sans text-[10px] font-black uppercase tracking-wider text-white">
              Sắp chiếu
            </span>
          </div>
        ) : (
          <div className="absolute left-2.5 top-2.5 z-10 flex flex-col gap-1 items-start">
            {/* {simPercentage != null && (
              <div className="flex items-center gap-1 rounded-md border border-emerald-500/40 bg-black/85 px-1.5 py-0.5 shadow-md backdrop-blur-sm">
                <span className="font-mono text-[10px] font-bold text-emerald-300">{simPercentage}% tương đồng</span>
              </div>
            )} */}
            {rating && (
              <div className="flex items-center gap-1 rounded-md border border-[#ffb800]/30 bg-black/75 px-1.5 py-0.5 shadow-md backdrop-blur-sm">
                <span className="font-mono text-[10.5px] font-bold text-[#ffd34d]">{rating}</span>
              </div>
            )}
          </div>
        )}

        {/* Nút Watchlist & Watched */}
        <div className="absolute right-2.5 top-2.5 z-20 flex gap-1.5">
          <button
            type="button"
            onClick={handleToggleWatchlist}
            disabled={loading}
            className={`
              flex h-7 w-7 items-center justify-center rounded-full
              border backdrop-blur-md transition-all duration-200 active:scale-90
              ${inWatchlist
                ? 'border-[#ffb800]/60 bg-[#ffb800] text-black'
                : 'border-white/15 bg-black/50 text-white opacity-0 group-hover:opacity-100 hover:border-[#ffb800]/50 hover:bg-black/80'
              }
            `}
            title={inWatchlist ? 'Bỏ khỏi watchlist' : 'Thêm vào watchlist'}
          >
            <Bookmark size={12} className={inWatchlist ? 'fill-current' : ''} />
          </button>
          <button
            type="button"
            onClick={handleToggleWatched}
            disabled={loading}
            className={`
              flex h-7 w-7 items-center justify-center rounded-full
              border backdrop-blur-md transition-all duration-200 active:scale-90
              ${inWatchHistory
                ? 'border-cyan-400/60 bg-cyan-400 text-black'
                : 'border-white/15 bg-black/50 text-white opacity-0 group-hover:opacity-100 hover:border-cyan-400/50 hover:bg-black/80'
              }
            `}
            title={inWatchHistory ? 'Bỏ khỏi lịch sử' : 'Đánh dấu đã xem'}
          >
            <Check size={12} className={inWatchHistory ? 'fill-current' : ''} />
          </button>
        </div>

        {/* Hover Icon Play Center */}
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-300">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#ffb800] text-black shadow-lg transform scale-75 group-hover:scale-100 transition-transform duration-300">
            <Play size={16} className="ml-0.5 fill-current" />
          </div>
        </div>
      </div>

      {/* Thông tin tóm tắt phía dưới */}
      <div className="p-3 flex flex-col justify-between flex-1">
        <div>
          <h4 className="truncate text-xs sm:text-sm font-bold text-[#f4f4f6] group-hover:text-[#ffd34d] transition-colors duration-200">
            {movie.title}
          </h4>

          <div className="mt-1.5 flex items-center justify-between text-[10.5px] text-[#8f8f98] font-mono">
            <span className="truncate max-w-[65%] text-gray-400 font-sans">{genres}</span>
            {releaseYear && (
              <span className={`shrink-0 flex items-center gap-0.5 ${isUpcoming ? 'text-[#38bdf8] font-bold' : ''}`}>
                <Calendar size={9} className={isUpcoming ? 'text-[#38bdf8]' : 'text-[#ffb800]/70'} />
                {releaseYear}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}