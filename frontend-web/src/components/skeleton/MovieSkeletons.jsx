import React from 'react';
import Skeleton from '../ui/Skeleton';

// Skeleton cho the phim dang luoi hoac hang ngang
export function MovieCardSkeleton({ viewMode = 'grid' }) {
  if (viewMode === 'row') {
    return (
      <div className="flex gap-4 p-4 rounded-2xl bg-surface-elevated border border-line-subtle overflow-hidden">
        <Skeleton className="w-28 sm:w-36 aspect-[2/3] shrink-0 rounded-xl" />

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

  // Dang luoi 2:3
  return (
    <div className="w-full h-full flex flex-col justify-between rounded-2xl border border-line-subtle bg-surface-elevated overflow-hidden">
      <div className="relative aspect-[2/3] w-full">
        <Skeleton className="w-full h-full rounded-none" />
        <div className="absolute top-2.5 left-2.5">
          <Skeleton className="h-5 w-14 rounded-md" />
        </div>
      </div>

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

// Skeleton cho che do xem man anh rong 16:9
export function WidescreenCardSkeleton() {
  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-line-subtle bg-surface-elevated">
      <Skeleton className="aspect-[16/9] w-full rounded-none" />
      <div className="p-4 space-y-3">
        <Skeleton className="h-4 w-3/4 rounded" />
        <Skeleton className="h-3 w-1/2 rounded" />
        <Skeleton className="h-3 w-full rounded" />
        <div className="pt-2 border-t border-line-subtle flex items-center justify-between">
          <Skeleton className="h-3 w-28 rounded" />
          <Skeleton className="h-3 w-16 rounded" />
        </div>
      </div>
    </div>
  );
}

// Skeleton cho banner chinh trang chu
export function HeroBannerSkeleton() {
  return (
    <div className="w-full bg-surface-base text-ink-primary px-4 sm:px-6 lg:px-8 pt-4 pb-6 sm:pt-6 sm:pb-8 font-sans select-none">
      <div className="max-w-7xl mx-auto flex flex-col lg:flex-row gap-6 items-stretch">
        {/* Cot trai: banner chinh */}
        <div className="w-full lg:w-[68%] relative rounded-2xl overflow-hidden bg-surface-elevated border border-line-subtle aspect-[16/9] shadow-2xl flex flex-col justify-end p-4 sm:p-6 shrink-0">
          <Skeleton className="absolute inset-0 w-full h-full rounded-none" />
          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent pointer-events-none" />

          <div className="relative z-10 flex items-end gap-4">
            <Skeleton className="w-16 sm:w-24 aspect-[2/3] rounded-xl border border-white/20 shrink-0" />

            <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="space-y-2 flex-1 min-w-0">
                <Skeleton className="h-6 sm:h-8 w-3/4 sm:w-2/3 rounded-lg" />
                <Skeleton className="h-3.5 w-44 sm:w-56 rounded" />
              </div>
              <Skeleton className="h-9 sm:h-10 w-28 sm:w-32 rounded-xl shrink-0" />
            </div>
          </div>
        </div>

        {/* Cot phai: danh sach tiep theo */}
        <div className="w-full lg:w-[32%] flex flex-col rounded-2xl bg-surface-elevated border border-line-subtle p-4 shadow-xl shrink-0">
          <div className="flex items-center justify-between mb-3 pb-2 border-b border-line-subtle shrink-0">
            <Skeleton className="h-4 w-24 rounded" />
            <Skeleton className="h-3 w-12 rounded" />
          </div>

          <div className="flex-1 flex flex-col gap-3 min-h-0">
            {[1, 2, 3].map((i) => (
              <div key={i} className="flex-1 flex items-center gap-3.5 px-3 py-2.5 rounded-xl bg-surface-overlay/70 border border-line-subtle">
                <Skeleton className="w-[64px] lg:w-[68px] aspect-[2/3] rounded-lg shrink-0" />
                <div className="flex-1 space-y-2 py-1">
                  <Skeleton className="h-3.5 w-4/5 rounded" />
                  <Skeleton className="h-3 w-1/2 rounded" />
                  <Skeleton className="h-3 w-1/3 rounded" />
                </div>
              </div>
            ))}
          </div>

          <Skeleton className="h-9 w-full mt-3 rounded-xl shrink-0" />
        </div>
      </div>
    </div>
  );
}

// Skeleton cho mot hang phim
export function MovieRowSkeleton({ titleWidth = 'w-56', subtitleWidth = 'w-72', count = 6 }) {
  return (
    <section className="font-sans bg-surface-base">
      <div className="flex items-end justify-between mb-3">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <div className="w-1.5 h-4 bg-[#ffb800]/40 rounded-sm" />
            <Skeleton className={`h-6 ${titleWidth} rounded`} />
            <Skeleton className="h-4 w-14 rounded ml-2" />
          </div>
          {subtitleWidth ? (
            <Skeleton className={`h-3 ${subtitleWidth} rounded ml-3.5`} />
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <Skeleton className="h-7 w-7 rounded-lg" />
          <Skeleton className="h-7 w-7 rounded-lg" />
        </div>
      </div>

      <div className="h-[1px] bg-gradient-to-r from-[#FFB800]/20 via-line-subtle to-transparent mb-4" />

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        {Array.from({ length: count }).map((_, i) => (
          <MovieCardSkeleton key={i} />
        ))}
      </div>
    </section>
  );
}

// Skeleton cho hang top 10 thinh hanh
export function Top10RowSkeleton() {
  return (
    <section className="font-sans bg-surface-base">
      <div className="flex items-end justify-between mb-3">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <div className="w-1.5 h-4 bg-[#ffb800]/40 rounded-sm" />
            <Skeleton className="h-6 w-64 rounded" />
          </div>
          <Skeleton className="h-3 w-80 rounded ml-3.5" />
        </div>
      </div>

      {/* Top 1 den 3 */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-5">
        {[1, 2, 3].map((i) => (
          <div key={i} className="flex gap-4 p-4 rounded-2xl bg-surface-elevated border border-line-subtle min-h-[260px]">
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

      {/* Top 4 den 10 */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="rounded-xl overflow-hidden bg-surface-elevated border border-line-subtle flex flex-col justify-between shadow-md">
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

// Skeleton cho trang chi tiet phim & xem trailer
export function MovieDetailSkeleton() {
  return (
    <div className="w-full animate-fade-in">
      {/* Tieu de va bang diem danh gia */}
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 pt-6">
        <Skeleton className="h-4 w-36 rounded mb-4" />

        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-line-subtle">
          <div className="space-y-2.5">
            <Skeleton className="h-9 sm:h-12 w-64 sm:w-96 max-w-full rounded-xl" />
            <div className="flex flex-wrap items-center gap-3">
              <Skeleton className="h-4 w-12 rounded" />
              <Skeleton className="h-5 w-20 rounded" />
              <Skeleton className="h-4 w-16 rounded" />
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex flex-col items-start bg-surface-elevated border border-line-subtle px-3.5 py-2 rounded-xl">
              <Skeleton className="h-2.5 w-20 rounded" />
              <div className="flex items-center gap-1.5 mt-1.5">
                <Skeleton className="h-5 w-5 rounded" />
                <Skeleton className="h-6 w-14 rounded" />
              </div>
            </div>

            <div className="flex flex-col items-start bg-surface-elevated border border-line-subtle px-3.5 py-2 rounded-xl">
              <Skeleton className="h-2.5 w-20 rounded" />
              <div className="flex items-center gap-1 mt-2">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-5 w-5 rounded" />
                ))}
              </div>
              <Skeleton className="h-2.5 w-24 rounded mt-1.5" />
            </div>
          </div>
        </div>
      </div>

      {/* Khung phat trailer (70% trai) va Official Media poster (30% phai) */}
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 py-6">
        <div className="w-full rounded-2xl overflow-hidden bg-surface-elevated border border-line-subtle shadow-2xl light:shadow-black/10 flex flex-col lg:flex-row items-stretch">
          <div className="w-full lg:w-[70%] relative aspect-[16/9] flex items-center justify-center shrink-0 border-b lg:border-b-0 lg:border-r border-line-subtle overflow-hidden">
            <Skeleton className="absolute inset-0 w-full h-full rounded-none" />
            <div className="relative z-10 w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-surface-overlay/80 border border-line-strong flex items-center justify-center">
              <Skeleton className="w-6 h-6 sm:w-7 sm:h-7 rounded-md" />
            </div>
          </div>

          <div className="w-full lg:w-[30%] bg-surface-elevated p-4 sm:p-5 flex flex-col justify-between">
            <div>
              <Skeleton className="h-3.5 w-28 rounded mb-3" />
              <Skeleton className="w-full aspect-[16/9] sm:aspect-[2/1] lg:aspect-[16/10] rounded-xl border border-line-subtle" />
              <div className="mt-3.5 space-y-1.5">
                <Skeleton className="h-4 w-4/5 rounded" />
              </div>
            </div>

            <div className="pt-3 mt-3 border-t border-line-subtle space-y-2">
              <div className="flex items-center justify-between">
                <Skeleton className="h-3.5 w-20 rounded" />
                <Skeleton className="h-3.5 w-12 rounded" />
              </div>
              <div className="flex items-center justify-between">
                <Skeleton className="h-3.5 w-24 rounded" />
                <Skeleton className="h-3.5 w-14 rounded" />
              </div>
              <Skeleton className="h-9 w-full mt-2 rounded-xl" />
            </div>
          </div>
        </div>
      </div>

      {/* Noi dung chi tiet (8 cot trai) va khu vuc dat ve / thong tin phu (4 cot phai) */}
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-8 space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap gap-2">
              <Skeleton className="h-7 w-20 rounded-lg" />
              <Skeleton className="h-7 w-24 rounded-lg" />
              <Skeleton className="h-7 w-16 rounded-lg" />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Skeleton className="h-9 w-36 rounded-xl" />
              <Skeleton className="h-9 w-36 rounded-xl" />
              <Skeleton className="h-9 w-28 rounded-xl" />
            </div>
          </div>

          <div className="space-y-2.5">
            <Skeleton className="h-5 w-44 rounded mb-2.5" />
            <Skeleton className="h-4 w-full rounded" />
            <Skeleton className="h-4 w-11/12 rounded" />
            <Skeleton className="h-4 w-4/5 rounded" />
          </div>

          <div>
            <Skeleton className="h-5 w-40 rounded mb-4" />
            <div className="flex flex-wrap gap-4 sm:gap-5">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex flex-col items-center gap-2 w-16 sm:w-[72px]">
                  <Skeleton className="w-12 h-12 sm:w-[60px] sm:h-[60px] rounded-full" />
                  <Skeleton className="h-3 w-14 rounded" />
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-4 space-y-5">
          <div className="p-5 rounded-2xl bg-surface-elevated border border-line-subtle space-y-3.5 shadow-sm dark:shadow-none">
            <div className="border-b border-line-subtle pb-2">
              <Skeleton className="h-4 w-36 rounded" />
            </div>
            <Skeleton className="h-11 w-full rounded-xl" />
            <Skeleton className="h-3.5 w-4/5 rounded" />
            <div className="flex flex-col gap-2 pt-1">
              <Skeleton className="h-10 w-full rounded-xl" />
              <Skeleton className="h-10 w-full rounded-xl" />
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-surface-elevated border border-line-subtle space-y-4 shadow-sm dark:shadow-none">
            <div className="border-b border-line-subtle pb-2">
              <Skeleton className="h-4 w-32 rounded" />
            </div>
            <div className="space-y-3">
              <div className="flex justify-between">
                <Skeleton className="h-3.5 w-20 rounded" />
                <Skeleton className="h-3.5 w-28 rounded" />
              </div>
              <div className="flex justify-between">
                <Skeleton className="h-3.5 w-24 rounded" />
                <Skeleton className="h-3.5 w-24 rounded" />
              </div>
              <div className="flex justify-between">
                <Skeleton className="h-3.5 w-32 rounded" />
                <Skeleton className="h-3.5 w-16 rounded" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Khu vuc nhan xet ve phim */}
      <div className="w-full mx-auto max-w-7xl px-4 pb-10 sm:px-8 lg:px-12">
        <div className="mb-5 flex items-baseline gap-3">
          <Skeleton className="h-7 w-48 rounded-lg" />
          <Skeleton className="h-4 w-20 rounded" />
        </div>
        <div className="rounded-xl border border-line-subtle bg-surface-elevated p-4 sm:p-5 space-y-3 shadow-sm dark:shadow-none">
          <Skeleton className="h-4 w-36 rounded" />
          <Skeleton className="h-24 w-full rounded-lg" />
          <Skeleton className="h-9 w-32 rounded-lg" />
        </div>
      </div>

      {/* Cac hang phim de xuat ben duoi */}
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 py-10 border-t border-line-subtle space-y-12">
        <MovieRowSkeleton titleWidth="w-40" subtitleWidth="" />
        <div className="h-px bg-gradient-to-r from-transparent via-line-subtle to-transparent" />
        <Top10RowSkeleton />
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

