import React from 'react';
import Skeleton from '../ui/Skeleton';

/**
 * Skeleton cho từng thẻ phim đơn lẻ (Hỗ trợ cả dạng Grid đứng 2:3 lẫn dạng Row ngang)
 */
export function MovieCardSkeleton({ viewMode = 'grid' }) {
  if (viewMode === 'row') {
    return (
      <div className="flex gap-4 p-4 rounded-2xl bg-[#121215] border border-white/10 overflow-hidden">
        {/* Poster 2:3 */}
        <Skeleton className="w-28 sm:w-36 aspect-[2/3] shrink-0 rounded-xl" />

        {/* Nội dung bên phải */}
        <div className="flex-1 flex flex-col justify-between py-1 space-y-3">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <Skeleton className="h-4 w-12 rounded" />
              <Skeleton className="h-4 w-16 rounded" />
            </div>
            <Skeleton className="h-5 w-4/5 rounded mb-2" />
            <Skeleton className="h-3.5 w-1/2 rounded mb-3" />
            <div className="space-y-1.5 hidden sm:block">
              <Skeleton className="h-3 w-full rounded" />
              <Skeleton className="h-3 w-4/5 rounded" />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Skeleton className="h-8 w-24 rounded-lg" />
            <Skeleton className="h-8 w-8 rounded-full" />
          </div>
        </div>
      </div>
    );
  }

  // Dạng Grid 2:3 chuẩn theo MovieRowCard & MoviesPage
  return (
    <div className="w-full h-full flex flex-col justify-between rounded-2xl border border-white/10 bg-[#121215] overflow-hidden">
      {/* Poster */}
      <div className="relative aspect-[2/3] w-full">
        <Skeleton className="w-full h-full rounded-none" />
        {/* Giả lập badge góc trên */}
        <div className="absolute top-2.5 left-2.5">
          <Skeleton className="h-5 w-14 rounded-md" />
        </div>
      </div>

      {/* Thông tin bên dưới */}
      <div className="p-3 space-y-2">
        <Skeleton className="h-4 w-3/4 rounded" />
        <div className="flex items-center justify-between pt-1">
          <Skeleton className="h-3 w-1/2 rounded" />
          <Skeleton className="h-3 w-1/4 rounded" />
        </div>
      </div>
    </div>
  );
}

/**
 * Skeleton cho chế độ xem màn ảnh rộng (Widescreen / Backdrop 16:9) trong MoviesPage
 */
export function WidescreenCardSkeleton() {
  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-white/[0.06] bg-[#0d1117]">
      <Skeleton className="aspect-[16/9] w-full rounded-none" />
      <div className="p-4 space-y-3">
        <Skeleton className="h-4 w-3/4 rounded" />
        <Skeleton className="h-3 w-1/2 rounded" />
        <Skeleton className="h-3 w-full rounded" />
        <div className="pt-2 border-t border-white/[0.05] flex items-center justify-between">
          <Skeleton className="h-3 w-28 rounded" />
          <Skeleton className="h-3 w-16 rounded" />
        </div>
      </div>
    </div>
  );
}

/**
 * Skeleton cho HeroBanner billboard tại trang chủ
 */
export function HeroBannerSkeleton() {
  return (
    <div className="w-full bg-[#000000] text-white px-4 sm:px-8 lg:px-12 pt-20 pb-6 sm:pt-24 sm:pb-8 font-sans select-none">
      <div className="max-w-7xl mx-auto flex flex-col lg:flex-row gap-6 items-stretch">
        {/* Cột trái: Main Banner 68% */}
        <div className="w-full lg:w-[68%] relative rounded-2xl overflow-hidden bg-[#101014] border border-white/10 aspect-[16/9] shadow-2xl flex flex-col justify-end p-4 sm:p-6 shrink-0">
          <Skeleton className="absolute inset-0 w-full h-full rounded-none" />
          {/* Lớp phủ mờ */}
          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent pointer-events-none" />

          {/* Nội dung bên dưới của Hero */}
          <div className="relative z-10 flex items-end gap-4">
            {/* Poster nổi nhỏ */}
            <Skeleton className="hidden sm:block w-24 sm:w-28 aspect-[2/3] rounded-xl border border-white/20 shrink-0" />
            
            {/* Tiêu đề và nút bấm */}
            <div className="flex-1 space-y-3">
              <Skeleton className="h-4 w-32 rounded" />
              <Skeleton className="h-7 sm:h-9 w-3/4 rounded" />
              <div className="flex items-center gap-3 pt-1">
                <Skeleton className="h-10 w-32 rounded-xl" />
                <Skeleton className="h-10 w-28 rounded-xl" />
              </div>
            </div>
          </div>
        </div>

        {/* Cột phải: Up next 32% */}
        <div className="w-full lg:w-[32%] flex flex-col justify-between rounded-2xl bg-[#0d0d10] border border-white/10 p-4 shadow-xl shrink-0 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-white/10">
            <Skeleton className="h-4 w-24 rounded" />
            <Skeleton className="h-3 w-16 rounded" />
          </div>

          <div className="flex-1 flex flex-col justify-between gap-2.5 py-1">
            {[1, 2, 3].map((i) => (
              <div key={i} className="flex items-start gap-3 p-2 rounded-xl bg-[#121215] border border-white/5">
                <Skeleton className="w-[58px] aspect-[2/3] rounded-lg shrink-0" />
                <div className="flex-1 space-y-2 py-1">
                  <Skeleton className="h-3.5 w-4/5 rounded" />
                  <Skeleton className="h-3 w-1/2 rounded" />
                  <Skeleton className="h-3 w-1/3 rounded" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Skeleton cho cả một hàng phim MovieRow (Header + 6 thẻ phim)
 */
export function MovieRowSkeleton({ titleWidth = 'w-56', subtitleWidth = 'w-72', count = 6 }) {
  return (
    <section className="font-sans bg-[#09090A]">
      {/* Header Row */}
      <div className="flex items-end justify-between mb-3">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <div className="w-1.5 h-4 bg-[#ffb800]/40 rounded-sm" />
            <Skeleton className={`h-6 ${titleWidth} rounded`} />
            <Skeleton className="h-4 w-14 rounded ml-2" />
          </div>
          <Skeleton className={`h-3 ${subtitleWidth} rounded ml-3.5`} />
        </div>

        {/* Nút điều hướng giả */}
        <div className="flex items-center gap-2">
          <Skeleton className="h-7 w-7 rounded-lg" />
          <Skeleton className="h-7 w-7 rounded-lg" />
        </div>
      </div>

      <div className="h-[1px] bg-gradient-to-r from-[#FFB800]/20 via-white/5 to-transparent mb-4" />

      {/* Grid 6 phim */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
        {Array.from({ length: count }).map((_, i) => (
          <MovieCardSkeleton key={i} />
        ))}
      </div>
    </section>
  );
}

/**
 * Skeleton cho hàng Top 10 thịnh hành (Top 3 thẻ lớn + Top 4-10 thẻ nhỏ)
 */
export function Top10RowSkeleton() {
  return (
    <section className="font-sans bg-[#09090A]">
      {/* Header */}
      <div className="flex items-end justify-between mb-3">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <div className="w-1.5 h-4 bg-[#0066cc]/50 rounded-sm" />
            <Skeleton className="h-6 w-64 rounded" />
          </div>
          <Skeleton className="h-3 w-80 rounded ml-3.5" />
        </div>
      </div>

      {/* Top 1, 2, 3 thẻ to */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-5">
        {[1, 2, 3].map((i) => (
          <div key={i} className="flex gap-4 p-4 rounded-2xl bg-[#121215] border border-white/10 min-h-[260px]">
            <Skeleton className="w-36 sm:w-40 aspect-[2/3] rounded-xl shrink-0" />
            <div className="flex-1 flex flex-col justify-between py-1 space-y-2">
              <div>
                <Skeleton className="h-4 w-8 rounded mb-2" />
                <Skeleton className="h-5 w-4/5 rounded mb-2" />
                <Skeleton className="h-3 w-3/4 rounded" />
              </div>
              <Skeleton className="h-4 w-28 rounded" />
            </div>
          </div>
        ))}
      </div>

      {/* Top 4 đến 10 thẻ nhỏ */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="rounded-xl overflow-hidden bg-[#121215] border border-white/10 flex flex-col justify-between shadow-md">
            <Skeleton className="aspect-[2/3] w-full rounded-none" />
            <div className="p-2.5">
              <Skeleton className="h-3.5 w-4/5 rounded" />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * Skeleton hoàn chỉnh cho trang MovieDetailPage
 */
export function MovieDetailSkeleton() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 pt-6 pb-16 space-y-8 animate-fade-in">
      {/* Back button */}
      <Skeleton className="h-4 w-32 rounded mb-4" />

      {/* Header Info & Scoreboard */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-white/10">
        <div className="space-y-3">
          <Skeleton className="h-9 sm:h-12 w-80 sm:w-96 rounded-xl" />
          <div className="flex items-center gap-3">
            <Skeleton className="h-4 w-12 rounded" />
            <Skeleton className="h-4 w-16 rounded" />
            <Skeleton className="h-4 w-20 rounded" />
          </div>
        </div>

        {/* Scoreboard blocks */}
        <div className="flex items-center gap-4">
          <Skeleton className="h-14 w-28 rounded-xl" />
          <Skeleton className="h-14 w-28 rounded-xl" />
        </div>
      </div>

      {/* Media Hero: Poster (left) + Trailer/Backdrop (right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Poster + Buttons (4 cols) */}
        <div className="lg:col-span-4 space-y-4">
          <Skeleton className="aspect-[2/3] w-full rounded-2xl border border-white/10" />
          <div className="grid grid-cols-2 gap-3">
            <Skeleton className="h-11 rounded-xl" />
            <Skeleton className="h-11 rounded-xl" />
          </div>
        </div>

        {/* Right Backdrop / Video player (8 cols) */}
        <div className="lg:col-span-8 space-y-6">
          <Skeleton className="aspect-[16/9] w-full rounded-2xl border border-white/10" />
          
          {/* Genre chips */}
          <div className="flex items-center gap-2">
            <Skeleton className="h-7 w-20 rounded-full" />
            <Skeleton className="h-7 w-24 rounded-full" />
            <Skeleton className="h-7 w-18 rounded-full" />
          </div>

          {/* Storyline paragraphs */}
          <div className="space-y-2 pt-2">
            <Skeleton className="h-5 w-40 rounded mb-2" />
            <Skeleton className="h-4 w-full rounded" />
            <Skeleton className="h-4 w-11/12 rounded" />
            <Skeleton className="h-4 w-4/5 rounded" />
          </div>

          {/* Cast row */}
          <div className="pt-4 space-y-3">
            <Skeleton className="h-5 w-32 rounded" />
            <div className="flex items-center gap-4 overflow-hidden">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex flex-col items-center gap-2 shrink-0">
                  <Skeleton className="w-16 h-16 rounded-full" />
                  <Skeleton className="h-3 w-14 rounded" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const MovieSkeletons = {
  MovieCardSkeleton,
  WidescreenCardSkeleton,
  HeroBannerSkeleton,
  MovieRowSkeleton,
  Top10RowSkeleton,
  MovieDetailSkeleton
};

export default MovieSkeletons;

