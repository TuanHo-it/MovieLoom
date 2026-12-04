import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Star, Film } from 'lucide-react';
import Navbar from '../components/Navbar';
import Skeleton from '../components/ui/Skeleton';
import { MovieCardSkeleton } from '../components/skeleton/MovieSkeletons';
import { getPosterUrl, parseGenres } from '../utils/movieHelper';
import { apiUrl } from '../config/api';

const TMDB_KEY = import.meta.env.VITE_TMDB_API_KEY;

// Lay anh dien vien tu TMDB API
async function fetchActorFromTMDB(actorName) {
  if (!TMDB_KEY || TMDB_KEY === 'your_tmdb_api_key_here') return null;
  try {
    const res = await fetch(
      `https://api.themoviedb.org/3/search/person?api_key=${TMDB_KEY}` +
      `&query=${encodeURIComponent(actorName)}&language=vi-VN`
    );
    if (!res.ok) return null;
    const data = await res.json();
    const person = data.results?.[0];
    if (!person) return null;
    return {
      profilePath: person.profile_path
        ? `https://image.tmdb.org/t/p/w185${person.profile_path}`
        : null,
      profilePathLarge: person.profile_path
        ? `https://image.tmdb.org/t/p/h632${person.profile_path}`
        : null,
    };
  } catch {
    return null;
  }
}

// Helper tao avatar initials khi khong co anh
function ActorInitials({ name, size = 'md' }) {
  const initials = name
    .split(' ')
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const sizeClasses = {
    sm: 'w-12 h-12 text-base',
    md: 'w-16 h-16 text-xl',
    lg: 'w-28 h-28 text-3xl sm:w-36 sm:h-36',
  };

  // Generate a consistent hue from name
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  const hue = Math.abs(hash) % 360;

  return (
    <div
      className={`${sizeClasses[size]} rounded-full flex items-center justify-center font-bold text-white shrink-0`}
      style={{ background: `hsl(${hue}, 45%, 35%)`, border: '2px solid rgba(255,255,255,0.1)' }}
    >
      {initials}
    </div>
  );
}

export default function ActorPage() {
  const { name } = useParams();
  const navigate = useNavigate();
  const actorName = decodeURIComponent(name || '');

  const [actorInfo,  setActorInfo]  = useState(null);
  const [movies,     setMovies]     = useState([]);
  const [loadingActor, setLoadingActor] = useState(true);
  const [loadingMovies, setLoadingMovies] = useState(true);

  // Fetch actor info from TMDB
  useEffect(() => {
    if (!actorName) return;
    setLoadingActor(true);
    fetchActorFromTMDB(actorName).then((info) => {
      setActorInfo(info);
      setLoadingActor(false);
    });
  }, [actorName]);

  // Fetch movies from local backend
  useEffect(() => {
    if (!actorName) return;
    setLoadingMovies(true);
    fetch(apiUrl(`/api/v1/movies/by-actor?name=${encodeURIComponent(actorName)}`))
      .then((r) => r.json())
      .then((data) => {
        setMovies(Array.isArray(data) ? data : []);
        setLoadingMovies(false);
      })
      .catch(() => setLoadingMovies(false));
  }, [actorName]);

  return (
    <div className="min-h-screen bg-[#07090E] text-white font-sans selection:bg-[#ffb800] selection:text-[#07090E]">
      <Navbar />

      <div className="max-w-6xl mx-auto px-4 sm:px-8 lg:px-12 pt-6 pb-16">
        {/* Back button */}
        <button
          onClick={() => navigate(-1)}
          className="flex items-center gap-2 text-xs text-slate-500 hover:text-[#ffb800] transition mb-8 cursor-pointer font-mono"
        >
          <ArrowLeft size={15} /> Quay lại
        </button>

        {/* Actor Hero */}
        <div className="flex flex-col sm:flex-row items-center sm:items-end gap-7 pb-8 border-b border-white/[0.06] mb-10">
          {/* Avatar */}
          <div className="shrink-0">
            {loadingActor ? (
              <Skeleton className="w-28 h-28 sm:w-36 sm:h-36 rounded-full" />
            ) : actorInfo?.profilePathLarge ? (
              <img
                src={actorInfo.profilePathLarge}
                alt={actorName}
                className="w-28 h-28 sm:w-36 sm:h-36 rounded-full object-cover border-2 border-white/10 shadow-2xl"
              />
            ) : (
              <ActorInitials name={actorName} size="lg" />
            )}
          </div>

          {/* Info */}
          <div className="text-center sm:text-left">
            <p className="text-xs font-mono text-slate-500 uppercase tracking-widest mb-1">Diễn viên</p>
            <h1 className="text-3xl sm:text-4xl font-black text-white">{actorName}</h1>

            {!loadingActor && actorInfo?.profilePathLarge && (
              <div className="mt-2">
                <span className="text-xs border border-white/10 px-2.5 py-1 rounded-full text-slate-400">
                  Diễn viên điện ảnh
                </span>
              </div>
            )}

            <div className="mt-3 flex items-center justify-center sm:justify-start gap-1.5 text-sm text-slate-400">
              <Film size={14} className="text-[#ffb800]" />
              <span>
                {loadingMovies ? '...' : movies.length} phim trong kho dữ liệu
              </span>
            </div>
          </div>
        </div>

        {/* Movie Grid */}
        <div>
          <h2 className="text-lg font-bold text-white mb-5">
            Phim đã tham gia
          </h2>

          {loadingMovies ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {Array.from({ length: 10 }).map((_, i) => (
                <MovieCardSkeleton key={i} />
              ))}
            </div>
          ) : movies.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/[0.08] p-16 text-center">
              <p className="text-4xl mb-3">🎬</p>
              <p className="text-slate-500 text-sm">Chưa tìm thấy phim nào trong kho dữ liệu.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {movies.map((movie) => {
                const poster  = getPosterUrl(movie.posterPath || movie.poster_path, 'w342');
                const voteAvg = movie.voteAverage ?? movie.vote_average;
                const rating  = voteAvg && Number(voteAvg) > 0 ? Number(voteAvg).toFixed(1) : null;
                const year    = movie.releaseDate ? String(movie.releaseDate).substring(0, 4) : '';

                return (
                  <div
                    key={movie.id}
                    onClick={() => navigate(`/movie/${movie.id}`)}
                    className="group relative flex flex-col overflow-hidden rounded-xl border border-white/[0.06] bg-[#0d1117] hover:border-white/20 hover:-translate-y-1.5 hover:shadow-xl transition-all duration-300 cursor-pointer"
                  >
                    <div className="relative aspect-[2/3] w-full overflow-hidden bg-black/60">
                      <img
                        src={poster}
                        alt={movie.title}
                        loading="lazy"
                        onError={(e) => {
                          e.target.src = 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?q=80&w=342&auto=format&fit=crop';
                        }}
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0d1117] via-transparent to-transparent" />

                      {rating && (
                        <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/70 text-[#ffd34d] text-[11px] font-mono font-bold backdrop-blur-sm flex items-center gap-0.5">
                          <Star size={9} className="fill-[#ffb800] text-[#ffb800]" /> {rating}
                        </span>
                      )}
                    </div>

                    <div className="p-3 flex flex-col gap-0.5">
                      <h3 className="text-xs font-semibold text-white group-hover:text-[#ffd34d] transition-colors line-clamp-1">
                        {movie.title}
                      </h3>
                      <div className="flex items-center justify-between text-[10px] text-slate-500">
                        <span className="truncate max-w-[70%]">
                          {parseGenres(movie.genresText || movie.genres).slice(0, 2).join(' • ') || 'Điện ảnh'}
                        </span>
                        {year && <span className="text-slate-400">{year}</span>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
