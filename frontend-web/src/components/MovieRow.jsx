import React, { useState } from 'react';
import { ChevronRight, ChevronLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import MovieRowCard from './MovieRowCard';

export default function MovieRow({ title, subtitle, movies = [], onSelectMovie, viewAllLink = '/movies' }) {
  // So luong phim hien thi tren 1 trang (khong scroll, bam nut de xem tiep)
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

  const visibleMovies = movies.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  const canPrev = startIndex > 0;
  const canNext = startIndex + ITEMS_PER_PAGE < movies.length;

  return (
    <section className="font-sans bg-[#09090A]">
      {/* Header Row */}
      <div className="flex items-end justify-between mb-3">
        <div>
          <Link
            to={viewAllLink}
            className="group inline-flex items-center gap-2 text-lg sm:text-xl font-bold text-white tracking-tight hover:text-[#ffb800] transition"
          >
            <span className="w-1.5 h-4 bg-[#ffb800] rounded-sm" />
            {title}
            <span className="text-xs text-[#828290] font-mono font-medium ml-2">
              {String(movies.length).padStart(2, '0')} phim
            </span>
            <ChevronRight size={18} className="text-[#ffb800] opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all" />
          </Link>
          {subtitle && <p className="text-xs text-gray-400 mt-0.5 ml-3.5">{subtitle}</p>}
        </div>

        {/* Nút Xem Tất Cả & Mũi Tên Điều Hướng Trang */}
        <div className="flex items-center gap-3">
          {viewAllLink && (
            <Link
              to={viewAllLink}
              className="hidden sm:inline-flex items-center gap-1 text-xs font-bold text-[#ffb800] hover:text-[#ffd34d] hover:underline transition font-mono"
            >
              Xem tất cả <ChevronRight size={14} />
            </Link>
          )}

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handlePrev}
              disabled={!canPrev}
              className={`p-1.5 rounded-lg border transition ${canPrev
                  ? 'bg-[#18181c] border-white/20 text-white hover:bg-[#ffb800] hover:text-black hover:border-[#ffb800] cursor-pointer'
                  : 'bg-[#18181c]/30 border-white/5 text-gray-600 cursor-not-allowed'
                }`}
              title="Trang trước"
            >
              <ChevronLeft size={16} />
            </button>

            <button
              type="button"
              onClick={handleNext}
              disabled={!canNext}
              className={`p-1.5 rounded-lg border transition ${canNext
                  ? 'bg-[#18181c] border-white/20 text-white hover:bg-[#ffb800] hover:text-black hover:border-[#ffb800] cursor-pointer'
                  : 'bg-[#18181c]/30 border-white/5 text-gray-600 cursor-not-allowed'
                }`}
              title="Trang sau"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      <div className="h-[1px] bg-gradient-to-r from-[#FFB800]/30 via-white/5 to-transparent mb-4" />

      {/* Grid Container (Co dinh 6 cot tren man hinh Desktop, khong scroll) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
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