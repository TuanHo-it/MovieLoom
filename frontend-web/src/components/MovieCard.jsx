import React from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, Film, User, Clapperboard, ChevronRight, Calendar } from 'lucide-react';
import GenreChip from './ui/GenreChip';
import { getPosterUrl, parseGenres } from '../utils/movieHelper';

export default function MovieCard({ movie, onSelectMovie }) {
  if (!movie) return null;

  // Tinh phan tram phu hop tu diem xep hang
  const matchScore = movie.final_ranking_score ?? movie.finalRankingScore ?? movie.score;
  const matchPercentage = matchScore ? (matchScore * 100).toFixed(0) : null;

  // Tach mang the loai tu chuoi hoac mang
  const rawGenres = movie.genres || movie.genres_text || movie.genresText || '';
  const genres = parseGenres(rawGenres);

  const poster = getPosterUrl(movie.posterPath || movie.poster_path || movie.poster || movie.img, 'w185');

  const rawDate = movie.release_date || movie.releaseDate || movie.year || '';
  const releaseYear = rawDate ? String(rawDate).substring(0, 4) : '';

  const director = movie.director || '';
  const topCast = movie.top_cast || movie.topCast || '';
  const movieId = movie.id || movie.movie_id;
  const detailHref = movieId ? `/movie/${movieId}` : '/movies';

  return (
    <Link
      to={detailHref}
      onClick={(e) => {
        if (onSelectMovie) {
          e.preventDefault();
          onSelectMovie(movie);
        }
      }}
      aria-label={`Xem chi tiết phim ${movie.title}`}
      className="
        block relative my-2.5 p-4 rounded-2xl text-white font-sans cursor-pointer select-none
        bg-gradient-to-b from-[#17171c] to-[#0f0f13]
        border border-white/10 overflow-hidden
        transition-all duration-300 ease-out group
        hover:border-[#ffb800]/50 hover:-translate-y-1
        hover:shadow-[0_14px_34px_-10px_rgba(255,184,0,0.3),0_4px_16px_-6px_rgba(0,0,0,0.7)]
        active:translate-y-0 active:scale-[0.995]
      "
    >
      {/* Hieu ung phat sang khi hover */}
      <span className="
        pointer-events-none absolute -top-16 -right-16 w-40 h-40 rounded-full
        bg-[#ffb800]/10 blur-3xl opacity-0 group-hover:opacity-100 transition-opacity duration-500
      " />

      {/* Phan dau: poster, tieu de va diem phu hop */}
      <div className="flex items-start gap-3 mb-2.5">
        <div className="
          relative shrink-0 w-12 h-16 rounded-lg overflow-hidden bg-black/60
          ring-1 ring-white/15 group-hover:ring-[#ffb800]/60
          shadow-md transition-all duration-300
        ">
          <img
            src={poster}
            alt={movie.title}
            loading="lazy"
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
        </div>

        <div className="flex-1 min-w-0">
          <h4 className="
            font-bold text-sm sm:text-base text-[#f4f4f6] leading-snug
            group-hover:text-[#ffd34d] transition-colors duration-300
            line-clamp-2
          ">
            {movie.title}
          </h4>

          <div className="mt-1 flex items-center gap-2 text-xs text-[#9a9aa6]">
            {releaseYear && (
              <span className="flex items-center gap-1 font-mono">
                <Calendar size={11} className="text-[#ffb800]/80" />
                {releaseYear}
              </span>
            )}
            <span className="hidden sm:flex items-center gap-1 text-[#9a9aa6]">
              <Film size={11} /> Phim đề xuất
            </span>
          </div>
        </div>

        {matchPercentage && (
          <span className="
            relative inline-flex items-center gap-1 shrink-0 overflow-hidden
            px-2 py-1 rounded-md font-mono text-xs font-bold
            bg-[#ffb800]/10 border border-[#ffb800]/30 text-[#ffd34d]
            group-hover:bg-[#ffb800]/20 group-hover:border-[#ffb800]/60
            transition-colors duration-300
          ">
            <Sparkles size={11} className="text-[#ffb800]" />
            {matchPercentage}% khớp
          </span>
        )}
      </div>

      {/* The loai phim */}
      {genres.length > 0 && genres[0] !== '' && (
        <div className="flex flex-wrap gap-1.5 mb-2.5">
          {genres.slice(0, 3).map((g, idx) => (
            <GenreChip key={idx} label={g} />
          ))}
          {genres.length > 3 && (
            <span className="
              px-2 py-0.5 rounded-md text-[10px] font-semibold text-[#8f8f98]
              bg-white/5 border border-white/10
            ">
              +{genres.length - 3}
            </span>
          )}
        </div>
      )}

      {/* Dao dien va dien vien */}
      {(director || topCast) && (
        <div className="text-xs text-[#9a9aa6] space-y-1.5 mb-1">
          {director && (
            <p className="flex items-center gap-1.5">
              <span className="shrink-0 w-4 h-4 rounded-md bg-[#ffb800]/10 flex items-center justify-center">
                <Clapperboard size={10} className="text-[#ffb800]" />
              </span>
              <span className="font-semibold text-[#f4f4f6] shrink-0">Đạo diễn:</span>
              <span className="truncate">{director}</span>
            </p>
          )}
          {topCast && (
            <p className="flex items-center gap-1.5">
              <span className="shrink-0 w-4 h-4 rounded-md bg-[#ffb800]/10 flex items-center justify-center">
                <User size={10} className="text-[#ffb800]" />
              </span>
              <span className="font-semibold text-[#f4f4f6] shrink-0">Diễn viên:</span>
              <span className="truncate">{topCast}</span>
            </p>
          )}
        </div>
      )}

      {/* Tom tat phim */}
      {movie.overview && (
        <p className="
          text-xs text-[#b7b2a6] line-clamp-2 leading-relaxed
          border-t border-white/[0.06] pt-2.5 mt-2.5
        ">
          {movie.overview}
        </p>
      )}

      {/* Goi y hanh dong khi hover */}
      <div className="
        touch-visible flex items-center justify-end gap-1 mt-2
        text-xs font-bold text-[#ffb800]
        opacity-0 translate-x-2 group-hover:opacity-100 group-hover:translate-x-0
        transition-all duration-300
      ">
        Xem chi tiết & Trailer
        <ChevronRight size={12} className="group-hover:translate-x-0.5 transition-transform" />
      </div>
    </Link>
  );
}