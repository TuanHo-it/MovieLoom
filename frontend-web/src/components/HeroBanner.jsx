import React, { useState } from 'react';
import { Play, ChevronLeft, ChevronRight, Plus, ThumbsUp } from 'lucide-react';
import { getPosterUrl, getBackdropOrYoutubeThumbnail } from '../utils/movieHelper';

export default function HeroBanner({ movies = [], onSelectMovie, onOpenTrailer }) {
  const [currentIndex, setCurrentIndex] = useState(0);

  const defaultList = [
    {
      id: 157336,
      title: 'Interstellar',
      subTitle: 'Watch the Official Trailer',
      duration: '2:45',
      likes: 8540,
      reactions: 320,
      backdrop_path: 'https://images.unsplash.com/photo-1534447677768-be436bb09401?q=80&w=1600&auto=format&fit=crop',
      poster_path: '/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg',
      trailer_youtube_key: 'zSWdZVtXT7E'
    },
    {
      id: 155,
      title: 'The Dark Knight',
      subTitle: 'Watch the Teaser Trailer',
      duration: '2:12',
      likes: 12400,
      reactions: 580,
      backdrop_path: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?q=80&w=1600&auto=format&fit=crop',
      poster_path: '/qJ2tW6WMUDux911r6m7haRef0WH.jpg',
      trailer_youtube_key: 'EXeTwQWrcwY'
    },
    {
      id: 27205,
      title: 'Inception',
      subTitle: 'Official Extended Trailer',
      duration: '2:30',
      likes: 9320,
      reactions: 410,
      backdrop_path: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?q=80&w=1600&auto=format&fit=crop',
      poster_path: '/oYuLEt3zVCKq57qu2F8dT7NIa6f.jpg',
      trailer_youtube_key: 'YoHD9XEInc0'
    }
  ];

  const displayList = movies.length > 0 ? movies : defaultList;
  const currentMovie = displayList[currentIndex];

  const handlePrev = () => {
    setCurrentIndex((prev) => (prev === 0 ? displayList.length - 1 : prev - 1));
  };

  const handleNext = () => {
    setCurrentIndex((prev) => (prev === displayList.length - 1 ? 0 : prev + 1));
  };

  return (
    <div className="w-full bg-[#000000] text-white px-4 sm:px-8 lg:px-12 pt-20 pb-6 sm:pt-24 sm:pb-8 font-sans select-none">
      <div className="max-w-7xl mx-auto flex flex-col lg:flex-row gap-6 items-stretch">
        {/* 
            CỘT TRÁI: MAIN TRAILER SPOTLIGHT (68%)
            */}
        <div className="w-full lg:w-[68%] relative rounded-2xl overflow-hidden bg-[#101014] border border-white/10 group aspect-[16/9] shadow-2xl flex flex-col justify-end shrink-0">

          {/* Ảnh nền Backdrop */}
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

          {/* Lớp Gradient */}
          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-r from-black/70 via-transparent to-transparent" />

          {/* Nút điều hướng Carousel */}
          <button
            onClick={handlePrev}
            className="absolute left-3 top-1/2 -translate-y-1/2 p-3 rounded-xl bg-black/60 hover:bg-black/90 border border-white/20 text-white backdrop-blur-md transition-all duration-200 hover:scale-110 cursor-pointer z-20"
          >
            <ChevronLeft size={22} />
          </button>
          <button
            onClick={handleNext}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-3 rounded-xl bg-black/60 hover:bg-black/90 border border-white/20 text-white backdrop-blur-md transition-all duration-200 hover:scale-110 cursor-pointer z-20"
          >
            <ChevronRight size={22} />
          </button>

          {/* Khối Thông Tin & Poster nổi */}
          <div className="relative z-10 p-4 sm:p-6 flex items-end gap-4">

            {/* Poster Thumbnail góc trái */}
            <div
              className="relative shrink-0 w-16 sm:w-24 aspect-[2/3] rounded-xl overflow-hidden shadow-2xl border border-white/20 group/poster cursor-pointer"
              onClick={() => onSelectMovie && onSelectMovie(currentMovie)}
            >
              <img
                src={getPosterUrl(currentMovie.posterPath || currentMovie.poster_path, 'w342')}
                alt={currentMovie.title}
                className="w-full h-full object-cover"
              />
              <button
                title="Thêm vào Watchlist"
                className="absolute top-0 left-0 p-1.5 bg-black/80 text-white hover:text-[#ffb800] rounded-br-lg transition"
                onClick={(e) => e.stopPropagation()}
              >
                <Plus size={14} />
              </button>
            </div>

            {/* Play Button & Tiêu đề */}
            <div className="flex-1 min-w-0 flex items-center gap-3.5">
              <button
                onClick={() => onOpenTrailer && onOpenTrailer(currentMovie)}
                className="shrink-0 w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-white/10 hover:bg-[#ffb800] text-white hover:text-[#0a0a0d] border border-white/30 hover:border-[#ffb800] flex items-center justify-center backdrop-blur-md transition-all duration-300 hover:scale-110 cursor-pointer shadow-lg"
              >
                <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-current translate-x-0.5" />
              </button>

              <div className="min-w-0">
                <h2 className="text-lg sm:text-2xl font-black tracking-tight text-white group-hover:text-[#ffd34d] transition-colors truncate">
                  "{currentMovie.title}"
                </h2>
                <p className="text-xs sm:text-sm text-gray-300 font-medium mt-0.5 flex items-center gap-2 truncate">
                  <span>{currentMovie.subTitle || 'Watch the Official Trailer'}</span>
                  {currentMovie.duration && <span className="font-mono text-gray-400">• {currentMovie.duration}</span>}
                </p>
                {currentMovie.likes && (
                  <div className="flex items-center gap-1.5 mt-1.5 text-[11px] font-mono text-gray-400">
                    <ThumbsUp size={12} className="text-[#ffb800]" />
                    <span>{currentMovie.likes.toLocaleString()} lượt thích</span>
                  </div>
                )}
              </div>
            </div>

          </div>
        </div>

        {/* 
            CỘT PHẢI: UP NEXT (32%)
            */}
        <div className="w-full lg:w-[32%] flex flex-col justify-between rounded-2xl bg-[#0d0d10] border border-white/10 p-4 shadow-xl shrink-0">

          {/* Header */}
          <div className="flex items-center justify-between mb-2 pb-2 border-b border-white/10">
            <h3 className="text-sm font-bold text-[#ffb800] tracking-wide flex items-center gap-2">
              <span className="w-1.5 h-3.5 bg-[#ffb800] rounded-sm" />
              Up next
            </h3>
            <span className="text-[10px] font-mono text-gray-500 uppercase tracking-widest">
              {displayList.length} trailers
            </span>
          </div>

          {/* Danh sách trailers */}
          <div className="flex-1 flex flex-col justify-between gap-2.5 py-1">
            {displayList.slice(0, 3).map((item, idx) => (
              <div
                key={item.id || idx}
                onClick={() => setCurrentIndex(idx)}
                className={`group/item flex items-start gap-3 p-2 rounded-xl border transition-all cursor-pointer ${currentIndex === idx
                  ? 'bg-[#1a1a1f] border-[#ffb800]/50 shadow-lg ring-1 ring-[#ffb800]/20'
                  : 'bg-[#121215]/80 border-white/5 hover:border-white/20 hover:bg-[#18181c]'
                  }`}
              >
                {/* Poster dọc 2:3 */}
                <div className="relative shrink-0 w-[58px] aspect-[2/3] rounded-lg overflow-hidden bg-black/60 border border-white/10 shadow-md">
                  <img
                    src={getPosterUrl(item.posterPath || item.poster_path, 'w185')}
                    alt={item.title}
                    className="w-full h-full object-cover group-hover/item:scale-105 transition-transform duration-300"
                  />
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0 flex flex-col justify-start py-0.5">
                  <div className="flex items-center gap-1.5 mb-1 text-gray-300">
                    <div className="w-5 h-5 rounded-full border border-white/40 flex items-center justify-center bg-black/40 group-hover/item:border-[#ffb800] group-hover/item:text-[#ffb800] transition-colors">
                      <Play className="w-2.5 h-2.5 fill-current translate-x-0.5" />
                    </div>
                    {item.duration && (
                      <span className="text-[11px] font-mono text-gray-300">
                        {item.duration}
                      </span>
                    )}
                  </div>

                  <h4 className="text-xs font-bold text-white leading-snug truncate group-hover/item:text-[#ffd34d] transition-colors">
                    "{item.title}"
                  </h4>

                  <p className="text-[10px] text-[#9494a0] truncate mt-0.5">
                    {item.subTitle || 'Watch the Official Trailer'}
                  </p>

                  <div className="flex items-center gap-2.5 mt-1.5 text-[10px] font-mono text-gray-400">
                    <span className="flex items-center gap-1">
                      <ThumbsUp size={11} className="text-gray-400 group-hover/item:text-[#ffb800]" />
                      {item.likes ? (item.likes > 999 ? `${(item.likes / 1000).toFixed(1)}k` : item.likes) : '240'}
                    </span>
                    <span className="flex items-center gap-1">
                      <span>💖</span>
                      {item.reactions || '180'}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Browse trailers Button */}
          <button className="w-full py-2 mt-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 hover:border-[#ffb800]/40 text-[11px] font-bold text-white transition flex items-center justify-center gap-1 font-mono cursor-pointer">
            Browse trailers <ChevronRight size={13} className="text-[#ffb800]" />
          </button>
        </div>

      </div>
    </div>
  );
}