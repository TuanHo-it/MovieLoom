import React, { useEffect, useState } from 'react';
import { X, Play, Heart, Star, Calendar, ArrowLeft, Ticket } from 'lucide-react';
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

  const rating = movie.vote_average ? Number(movie.vote_average).toFixed(1) : (movie.rating || '7.8');
  const genres = Array.isArray(movie.genres)
    ? movie.genres
    : (movie.genres || movie.genres_text || 'Điện ảnh').toString().split(' ').filter(Boolean);
  const trailerKey = movie.trailer_youtube_key || 'LgZ2MDuJvhc';
  const posterSrc = getPosterUrl(movie.poster_path || movie.img || movie.poster, "original");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 font-sans">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-[#050507]/90 backdrop-blur-md" onClick={onClose} />

      {/* Modal Container */}
      <div className="relative z-10 w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-3xl bg-[#101014] border border-white/10 text-white shadow-2xl flex flex-col">

        {/* 
            1. TOP BAR ĐIỀU HƯỚNG TÁCH BIỆT (KHÔNG ĐÈ LÊN IFRAME YOUTUBE)
            */}
        <div className="shrink-0 flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-[#141418]">
          <div className="flex items-center gap-2 min-w-0">
            {isPlayingTrailer && (
              <button
                onClick={() => setIsPlayingTrailer(false)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-gray-200 hover:text-[#ffb800] transition cursor-pointer"
              >
                <ArrowLeft size={14} /> Quay lại Poster
              </button>
            )}
            <span className="text-xs font-mono text-[#ffb800] uppercase tracking-wider font-bold truncate">
              {isPlayingTrailer ? 'Đang phát Trailer' : 'Chi tiết tác phẩm'}
            </span>
          </div>

          {/* Nút đóng modal cố định góc phải */}
          <button
            onClick={onClose}
            className="p-1.5 rounded-full bg-white/5 hover:bg-white/15 border border-white/10 text-gray-300 hover:text-white transition cursor-pointer"
            title="Đóng (Esc)"
          >
            <X size={18} />
          </button>
        </div>

        {/*
            2. KHUNG VIDEO TRAILER HOẶC POSTER HERO
            */}
        {isPlayingTrailer ? (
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
            <div className="absolute inset-0 bg-gradient-to-t from-[#101014] via-[#101014]/50 to-transparent" />

            <div className="absolute bottom-0 left-0 right-0 p-6">
              <div className="flex items-center gap-2 mb-2">
                <BadgeTag icon={Star} variant="amber">{rating} / 10</BadgeTag>
                {movie.release_date && <BadgeTag icon={Calendar}>{movie.release_date.substring(0, 4)}</BadgeTag>}
                {movie.runtime && <span className="text-xs font-mono text-gray-400 bg-black/60 px-2 py-0.5 rounded-md border border-white/10">{movie.runtime}</span>}
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-white">{movie.title}</h2>
            </div>
          </div>
        )}

        {/* 
            3. THÔNG TIN CHI TIẾT & ACTION BUTTONS
            */}
        <div className="p-6 space-y-6 flex-1">

          {/* Action CTAs */}
          <div className="flex flex-wrap items-center gap-3">
            {!isPlayingTrailer && (
              <button
                onClick={() => setIsPlayingTrailer(true)}
                className="flex-1 py-3 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 bg-[#ffb800] hover:bg-[#ffc72c] text-[#0a0a0c] transition shadow-lg cursor-pointer"
              >
                <Play size={16} className="fill-current" /> Xem Trailer
              </button>
            )}

            <button
              onClick={() => setSaved(!saved)}
              className={`py-3 px-5 rounded-xl font-semibold text-sm flex items-center gap-2 border transition cursor-pointer ${saved
                  ? 'bg-[#ffb800]/15 border-[#ffb800]/60 text-[#ffd34d]'
                  : 'bg-white/5 border-white/10 text-gray-200 hover:bg-white/10'
                }`}
            >
              <Heart size={16} className={saved ? 'fill-[#ffb800] text-[#ffb800]' : ''} />
              {saved ? 'Đã lưu' : 'Lưu Watchlist'}
            </button>
          </div>

          {/* Thể loại */}
          <div className="flex flex-wrap gap-1.5">
            {genres.map((g, i) => <GenreChip key={i} label={g} />)}
          </div>

          {/* Đạo diễn & Diễn viên */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white/5 p-4 rounded-2xl border border-white/5 text-xs">
            <p><span className="text-[#ffb800] font-bold">Đạo diễn:</span> {movie.director || 'Đang cập nhật'}</p>
            <p><span className="text-[#ffb800] font-bold">Diễn viên:</span> {movie.top_cast || 'Đang cập nhật'}</p>
          </div>

          {/* Tóm tắt nội dung */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#ffb800] mb-2 font-mono">Tóm tắt cốt truyện</h4>
            <p className="text-sm text-gray-300 leading-relaxed">{movie.overview || 'Chưa có thông tin tóm tắt.'}</p>
          </div>
        </div>

      </div>
    </div>
  );
}