import { catalogScore } from '../utils/movieStatus';
import React, { useEffect, useState } from 'react';
import { X, Play, Heart, Star, Calendar, ArrowLeft } from 'lucide-react';
import GenreChip from './ui/GenreChip';
import BadgeTag from './ui/BadgeTag';
import { getPosterUrl } from '../utils/movieHelper';

export default function MovieModal({ movie, onClose }) {
  const [isPlayingTrailer, setIsPlayingTrailer] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  if (!movie) return null;

  const rating = catalogScore(movie);
  const releaseDate = movie.releaseDate || movie.release_date;
  const genres = Array.isArray(movie.genres)
    ? movie.genres
    : (movie.genres || movie.genresText || movie.genres_text || 'Điện ảnh').toString().split(' ').filter(Boolean);
  const trailerKey = movie.trailerYoutubeKey || movie.trailer_youtube_key;
  const posterSrc = getPosterUrl(movie.posterPath || movie.poster_path || movie.img || movie.poster, "original");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 font-sans">
      {/* Nen mo dong modal */}
      <div className="absolute inset-0 bg-black/75 dark:bg-[#050507]/90 backdrop-blur-md" onClick={onClose} />

      <div className="relative z-10 w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-3xl bg-surface-elevated border border-line-strong text-ink-primary shadow-2xl flex flex-col">

        {/* Thanh dieu huong tach biet khong de len iframe YouTube */}
        <div className="shrink-0 flex items-center justify-between px-5 py-3.5 border-b border-line-subtle bg-surface-subtle">
          <div className="flex items-center gap-2 min-w-0">
            {isPlayingTrailer && (
              <button
                onClick={() => setIsPlayingTrailer(false)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-elevated hover:bg-surface-subtle-hover border border-line-subtle text-xs font-bold text-ink-primary hover:text-brand-text transition cursor-pointer"
              >
                <ArrowLeft size={14} /> Quay lại Poster
              </button>
            )}
            <span className="text-xs font-mono text-brand-text uppercase tracking-wider font-bold truncate">
              {isPlayingTrailer ? 'Đang phát Trailer' : 'Chi tiết tác phẩm'}
            </span>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-full bg-surface-elevated hover:bg-surface-subtle-hover border border-line-subtle text-ink-secondary hover:text-ink-primary transition cursor-pointer"
            title="Đóng (Esc)"
          >
            <X size={18} />
          </button>
        </div>

        {/* Khung video trailer hoac poster */}
        {isPlayingTrailer && trailerKey ? (
          <div className="relative w-full aspect-video bg-black shrink-0">
            <iframe
              src={`https://www.youtube.com/embed/${trailerKey}?autoplay=1&rel=0`}
              title={movie.title}
              className="w-full h-full border-0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
        ) : (
          <div className="relative h-64 sm:h-80 w-full overflow-hidden bg-[#0b0b0e] shrink-0">
            <img src={posterSrc} alt={movie.title} className="w-full h-full object-cover object-center" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />

            <div className="absolute bottom-0 left-0 right-0 p-6">
              <div className="flex items-center gap-2 mb-2">
                {rating && <BadgeTag icon={Star} variant="amber">{rating} / 10</BadgeTag>}
                {releaseDate && <BadgeTag icon={Calendar}>{releaseDate.substring(0, 4)}</BadgeTag>}
                {movie.runtime && <span className="text-xs font-mono text-gray-200 bg-black/60 px-2 py-0.5 rounded-md border border-white/15">{movie.runtime}</span>}
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-white">{movie.title}</h2>
            </div>
          </div>
        )}

        {/* Thong tin chi tiet va nut thao tac */}
        <div className="p-6 space-y-6 flex-1">

          <div className="flex flex-wrap items-center gap-3">
            {trailerKey && !isPlayingTrailer && (
              <button
                onClick={() => setIsPlayingTrailer(true)}
                className="flex-1 py-3 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 bg-[#ffb800] hover:bg-[#ffc72c] text-[#09090A] transition shadow-lg cursor-pointer"
              >
                <Play size={16} className="fill-current" /> Xem Trailer
              </button>
            )}

            <button
              onClick={() => setSaved(!saved)}
              className={`py-3 px-5 rounded-xl font-semibold text-sm flex items-center gap-2 border transition cursor-pointer ${saved
                  ? 'bg-brand-soft border-brand-border text-brand-text-strong'
                  : 'bg-surface-subtle border-line-subtle text-ink-primary hover:bg-surface-subtle-hover'
                }`}
            >
              <Heart size={16} className={saved ? 'fill-[#ffb800] text-[#ffb800]' : ''} />
              {saved ? 'Đã lưu' : 'Lưu Watchlist'}
            </button>
          </div>

          {/* The loai */}
          <div className="flex flex-wrap gap-1.5">
            {genres.map((g, i) => <GenreChip key={i} label={g} />)}
          </div>

          {/* Dao dien va dien vien */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-surface-subtle p-4 rounded-2xl border border-line-subtle text-xs text-ink-secondary">
            <p><span className="text-brand-text font-bold">Đạo diễn:</span> {movie.director || 'Đang cập nhật'}</p>
            <p><span className="text-brand-text font-bold">Diễn viên:</span> {movie.topCast || movie.top_cast || 'Đang cập nhật'}</p>
          </div>

          {/* Tom tat noi dung */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-brand-text mb-2 font-mono">Tóm tắt cốt truyện</h4>
            <p className="text-sm text-ink-secondary leading-relaxed">{movie.overview || 'Chưa có thông tin tóm tắt.'}</p>
          </div>
        </div>

      </div>
    </div>
  );
}