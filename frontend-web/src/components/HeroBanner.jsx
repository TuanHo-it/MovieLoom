import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Plus, Check, Star, ArrowRight } from 'lucide-react';
import { getPosterUrl, getBackdropOrYoutubeThumbnail, parseGenres } from '../utils/movieHelper';
import { apiUrl } from '../config/api';
import { getValidToken, handleAuthError } from '../utils/authHelper';

export default function HeroBanner({ movies = [], onSelectMovie }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [inWatchlist, setInWatchlist] = useState(false);
  const [watchlistLoading, setWatchlistLoading] = useState(false);
  const navigate = useNavigate();

  const safeIndex = movies.length > 0 ? Math.min(currentIndex, movies.length - 1) : 0;
  const currentMovie = movies[safeIndex];
  const currentMovieId = currentMovie?.id || currentMovie?.movie_id;

  useEffect(() => {
    let cancelled = false;
    const checkWatchlist = async () => {
      const authToken = getValidToken();
      if (!authToken || !currentMovieId) {
        setInWatchlist(false);
        return;
      }
      try {
        const res = await fetch(apiUrl(`/api/v1/user/watchlist/check/${currentMovieId}`), {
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
  }, [currentMovieId]);

  if (!movies || movies.length === 0 || !currentMovie) {
    return null;
  }

  const handleToggleWatchlist = async (e) => {
    e.stopPropagation();
    if (!currentMovieId) return;
    const authToken = getValidToken();
    if (!authToken) {
      navigate('/login');
      return;
    }
    setWatchlistLoading(true);
    try {
      const endpoint = inWatchlist ? '/api/v1/user/watchlist/remove' : '/api/v1/user/watchlist/add';
      const res = await fetch(apiUrl(endpoint), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${authToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ movieId: currentMovieId })
      });
      if (handleAuthError(res)) {
        navigate('/login');
        return;
      }
      if (res.ok) setInWatchlist((prev) => !prev);
    } catch (err) {
      console.error('Error toggling watchlist:', err);
    } finally {
      setWatchlistLoading(false);
    }
  };

  const handlePrev = () => {
    setCurrentIndex((prev) => (prev <= 0 ? movies.length - 1 : prev - 1));
  };

  const handleNext = () => {
    setCurrentIndex((prev) => (prev >= movies.length - 1 ? 0 : prev + 1));
  };

  const handleOpenDetail = () => {
    if (onSelectMovie) {
      onSelectMovie(currentMovie);
    } else if (currentMovieId) {
      navigate(`/movie/${currentMovieId}`);
    }
  };

  const getMovieMeta = (item) => {
    const rawDate = item.releaseDate || item.release_date;
    const year = rawDate ? String(rawDate).substring(0, 4) : null;
    const rawVote = item.voteAverage ?? item.vote_average;
    const rating = rawVote != null && Number(rawVote) > 0 ? Number(rawVote).toFixed(1) : null;
    const runtime = item.runtime && Number(item.runtime) > 0 ? `${item.runtime} phút` : null;
    const parsedGenres = parseGenres(item.genres || item.genres_text || item.genresText);
    const genres = parsedGenres.length > 0 ? parsedGenres.slice(0, 2).join(', ') : null;
    return { year, rating, runtime, genres };
  };

  const currentMeta = getMovieMeta(currentMovie);

  // Danh sach 3 phim ke tiep trong vong xoay de nguoi dung duyet tiep
  const upcomingQueue = [];
  const queueCount = Math.min(3, Math.max(0, movies.length - 1));
  for (let offset = 1; offset <= queueCount; offset += 1) {
    const targetIdx = (safeIndex + offset) % movies.length;
    upcomingQueue.push({ item: movies[targetIdx], index: targetIdx });
  }

  return (
    <div className="w-full bg-surface-base text-ink-primary px-4 sm:px-6 lg:px-8 pt-4 pb-6 sm:pt-6 sm:pb-8 font-sans select-none">
      <div className="max-w-7xl mx-auto flex flex-col lg:flex-row gap-6 items-stretch">
        {/* Cot trai: banner phim chinh (luon giu chu trang tren nen anh toi) */}
        <div
          className="w-full lg:w-[68%] relative rounded-2xl overflow-hidden bg-[#121215] text-white border border-line-subtle group aspect-[16/9] shadow-2xl flex flex-col justify-end shrink-0"
        >
          <Link
            to={currentMovieId ? `/movie/${currentMovieId}` : '/movies'}
            onClick={(e) => {
              if (onSelectMovie) {
                e.preventDefault();
                handleOpenDetail();
              }
            }}
            aria-label={`Xem chi tiết phim ${currentMovie.title}`}
            className="absolute inset-0 z-10 rounded-2xl"
          />
          {/* Anh nen backdrop */}
          <img
            src={getBackdropOrYoutubeThumbnail(currentMovie)}
            alt={currentMovie.title}
            onError={(e) => {
              if (currentMovie.backdrop_path || currentMovie.backdropPath) {
                const bPath = currentMovie.backdropPath || currentMovie.backdrop_path;
                e.target.src = bPath.startsWith('http')
                  ? bPath
                  : `https://image.tmdb.org/t/p/original${bPath.startsWith('/') ? bPath : `/${bPath}`}`;
              } else if (currentMovie.trailer_youtube_key || currentMovie.trailerYoutubeKey) {
                const yKey = currentMovie.trailerYoutubeKey || currentMovie.trailer_youtube_key;
                e.target.src = `https://img.youtube.com/vi/${yKey}/hqdefault.jpg`;
              }
            }}
            className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
          />

          {/* Lop phu gradient */}
          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/45 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-r from-black/70 via-transparent to-transparent" />

          {/* Nut dieu huong carousel */}
          {movies.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Phim trước"
                onClick={(e) => {
                  e.stopPropagation();
                  handlePrev();
                }}
                className="absolute left-3 top-1/2 -translate-y-1/2 p-3 rounded-xl bg-black/60 hover:bg-black/90 border border-white/20 text-white backdrop-blur-md transition-all duration-200 hover:scale-110 cursor-pointer z-20"
              >
                <ChevronLeft size={22} />
              </button>
              <button
                type="button"
                aria-label="Phim tiếp theo"
                onClick={(e) => {
                  e.stopPropagation();
                  handleNext();
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-3 rounded-xl bg-black/60 hover:bg-black/90 border border-white/20 text-white backdrop-blur-md transition-all duration-200 hover:scale-110 cursor-pointer z-20"
              >
                <ChevronRight size={22} />
              </button>
            </>
          )}

          {/* Khoi thong tin va poster */}
          <div className="pointer-events-none relative z-20 p-4 sm:p-6 flex items-end gap-4">
            {/* Poster thu nho goc trai */}
            <div className="relative shrink-0 w-16 sm:w-24 aspect-[2/3] rounded-xl overflow-hidden shadow-2xl border border-white/20">
              <img
                src={getPosterUrl(currentMovie.posterPath || currentMovie.poster_path, 'w342')}
                alt={currentMovie.title}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                disabled={watchlistLoading}
                aria-pressed={inWatchlist}
                aria-label={inWatchlist ? 'Bỏ khỏi danh sách xem sau' : 'Thêm vào danh sách xem sau'}
                title={inWatchlist ? 'Bỏ khỏi danh sách xem sau' : 'Thêm vào danh sách xem sau'}
                className={`pointer-events-auto absolute top-0 left-0 p-1.5 rounded-br-lg transition cursor-pointer disabled:opacity-50 ${
                  inWatchlist
                    ? 'bg-[#ffb800] text-[#09090A]'
                    : 'bg-black/80 text-white hover:text-[#ffb800]'
                }`}
                onClick={handleToggleWatchlist}
              >
                {inWatchlist ? <Check size={14} /> : <Plus size={14} />}
              </button>
            </div>

            {/* Tieu de, thong tin that va nut Xem chi tiet */}
            <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-lg sm:text-2xl font-black tracking-tight text-white group-hover:text-[#ffd34d] transition-colors truncate">
                  {currentMovie.title}
                </h2>

                {(currentMeta.rating || currentMeta.year || currentMeta.runtime || currentMeta.genres) && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-gray-300 mt-1">
                    {currentMeta.rating && (
                      <span className="inline-flex items-center gap-1 font-mono font-bold text-white">
                        <Star size={12} className="fill-[#ffb800] text-[#ffb800]" />
                        {currentMeta.rating}
                      </span>
                    )}
                    {currentMeta.year && (
                      <span className="font-mono text-gray-300">{currentMeta.year}</span>
                    )}
                    {currentMeta.runtime && (
                      <span className="font-mono text-gray-300">• {currentMeta.runtime}</span>
                    )}
                    {currentMeta.genres && (
                      <span className="text-gray-300 truncate">• {currentMeta.genres}</span>
                    )}
                  </div>
                )}
              </div>

              <span
                className="shrink-0 self-start sm:self-auto inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#ffb800] group-hover:bg-[#ffd34d] text-[#09090A] font-bold text-xs sm:text-sm transition-colors shadow-lg"
              >
                <span>Xem chi tiết</span>
                <ArrowRight size={15} />
              </span>
            </div>
          </div>
        </div>

        {/* Cot phai: danh sach phim ke tiep */}
        {upcomingQueue.length > 0 && (
          <div className="w-full lg:w-[32%] flex flex-col rounded-2xl bg-surface-elevated border border-line-subtle p-4 shadow-xl light:shadow-black/5 shrink-0">
            <div className="flex items-center justify-between mb-3 pb-2 border-b border-line-subtle shrink-0">
              <h3 className="font-display text-sm font-bold text-brand-text tracking-wide flex items-center gap-2">
                <span className="w-1.5 h-3.5 bg-[#ffb800] rounded-sm" />
                Tiếp theo
              </h3>
              <span className="text-xs font-mono text-ink-muted">
                {safeIndex + 1}/{movies.length}
              </span>
            </div>

            <div className="flex-1 flex flex-col gap-3 min-h-0">
              {upcomingQueue.map(({ item, index }) => {
                const meta = getMovieMeta(item);
                return (
                  <button
                    type="button"
                    key={item.id || index}
                    onClick={() => setCurrentIndex(index)}
                    aria-label={`Chuyển banner sang phim ${item.title}`}
                    className="w-full flex-1 text-left group/item flex items-center gap-3.5 px-3 py-2.5 rounded-xl border bg-surface-overlay/70 border-line-subtle hover:border-brand-border hover:bg-surface-overlay transition-all cursor-pointer"
                  >
                    <div className="relative shrink-0 w-[64px] lg:w-[68px] aspect-[2/3] rounded-lg overflow-hidden bg-black/60 border border-line-subtle shadow-md">
                      <img
                        src={getPosterUrl(item.posterPath || item.poster_path, 'w185')}
                        alt={item.title}
                        className="w-full h-full object-cover group-hover/item:scale-105 transition-transform duration-300"
                      />
                    </div>

                    <div className="flex-1 min-w-0 flex flex-col justify-center">
                      <h4 className="text-xs sm:text-sm font-bold text-ink-primary leading-snug line-clamp-2 group-hover/item:text-brand-text transition-colors">
                        {item.title}
                      </h4>

                      {(meta.rating || meta.year || meta.runtime) && (
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1.5 text-xs font-mono text-ink-muted">
                          {meta.rating && (
                            <span className="inline-flex items-center gap-1 text-ink-primary font-semibold">
                              <Star size={11} className="fill-[#ffb800] text-[#ffb800]" />
                              {meta.rating}
                            </span>
                          )}
                          {meta.year && <span>{meta.year}</span>}
                          {meta.runtime && <span>• {meta.runtime}</span>}
                        </div>
                      )}

                      {meta.genres && (
                        <p className="text-xs text-ink-muted truncate mt-1">
                          {meta.genres}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <Link
              to="/movies"
              className="w-full py-2.5 mt-3 shrink-0 rounded-xl bg-surface-subtle hover:bg-surface-subtle-hover border border-line-subtle hover:border-brand-border text-xs font-bold text-ink-primary transition flex items-center justify-center gap-1 cursor-pointer"
            >
              Khám phá kho phim <ChevronRight size={14} className="text-brand-text" />
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}