import React, { useState } from 'react';
import { ChevronRight, ChevronLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import MovieRowCard from './MovieRowCard';

export default function MovieRow({ title, subtitle, movies = [], onSelectMovie, viewAllLink = '/movies' }) {
  // So phim hien thi tren moi trang
  const ITEMS_PER_PAGE = 6;
  const [startIndex, setStartIndex] = useState(0);

  const handlePrev = () => {
    setStartIndex((prev) => Math.max(0, prev - ITEMS_PER_PAGE));
  };

  const handleNext = () => {
    setStartIndex((prev) =>
      prev + ITEMS_PER_PAGE < movies.length ? prev + ITEMS_PER_PAGE : prev
    );
  };

  if (!movies || movies.length === 0) {
    return null;
  }

  const visibleMovies = movies.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  const canPrev = startIndex > 0;
  const canNext = startIndex + ITEMS_PER_PAGE < movies.length;

  return (
    <section className="font-sans bg-surface-base">
      {/* Tieu de hang phim */}
      <div className="flex items-end justify-between mb-3">
        <div>
          <h2 className="font-display text-lg sm:text-xl font-bold tracking-tight">
            <Link
              to={viewAllLink}
              className="group inline-flex items-center gap-2 text-ink-primary hover:text-brand-text transition rounded-md"
            >
              <span className="w-1.5 h-4 bg-[#ffb800] rounded-sm" />
              {title}
              <span className="text-xs text-ink-muted font-mono font-medium ml-2">
                {String(movies.length).padStart(2, '0')} phim
              </span>
              <ChevronRight size={18} className="touch-visible text-brand-text opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all" />
            </Link>
          </h2>
          {subtitle && <p className="text-xs text-ink-muted mt-0.5 ml-3.5">{subtitle}</p>}
        </div>

        {/* Nut xem tat ca va chuyen trang */}
        <div className="flex items-center gap-3">
          {viewAllLink && (
            <Link
              to={viewAllLink}
              className="hidden sm:inline-flex items-center gap-1 text-xs font-bold text-brand-text hover:text-brand-text-strong hover:underline transition font-sans"
            >
              Xem tất cả <ChevronRight size={14} />
            </Link>
          )}

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Trang trước"
              onClick={handlePrev}
              disabled={!canPrev}
              className={`p-1.5 rounded-lg border transition ${canPrev
                  ? 'bg-surface-elevated border-line-strong text-ink-primary hover:bg-[#ffb800] hover:text-black hover:border-[#ffb800] cursor-pointer'
                  : 'bg-surface-overlay/40 border-line-subtle text-ink-muted/40 cursor-not-allowed'
                }`}
              title="Trang trước"
            >
              <ChevronLeft size={16} />
            </button>

            <button
              type="button"
              aria-label="Trang sau"
              onClick={handleNext}
              disabled={!canNext}
              className={`p-1.5 rounded-lg border transition ${canNext
                  ? 'bg-surface-elevated border-line-strong text-ink-primary hover:bg-[#ffb800] hover:text-black hover:border-[#ffb800] cursor-pointer'
                  : 'bg-surface-overlay/40 border-line-subtle text-ink-muted/40 cursor-not-allowed'
                }`}
              title="Trang sau"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      <div className="h-[1px] bg-gradient-to-r from-[#FFB800]/35 via-line-subtle to-transparent mb-4" />

      {/* Luoi phim 2/3/6 cot (chia het cho 6 phim moi trang, khong le hang) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        {visibleMovies.map((movie, idx) => (
          <div key={movie.id || movie.movie_id || startIndex + idx}>
            <MovieRowCard
              movie={movie}
              onSelectMovie={onSelectMovie}
            />
          </div>
        ))}
      </div>
    </section>
  );
}