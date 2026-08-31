import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  Search, Film, Sparkles, RotateCcw, ChevronLeft, ChevronRight,
  ChevronsLeft, ChevronsRight, Filter, Calendar, Star, Clock,
  LayoutGrid, StretchHorizontal, Play, X, Clapperboard,
  SlidersHorizontal, ArrowDownWideNarrow, ArrowUpWideNarrow, Check, ChevronDown
} from 'lucide-react';
import Navbar from '../components/Navbar';
import ChatBot from '../components/ChatBot';
import { getPosterUrl, getBackdropOrYoutubeThumbnail } from '../utils/movieHelper';
import { apiUrl } from '../config/api';

const GENRE_METADATA = {
  'all': { label: 'Tất cả thể loại', icon: '🎬' },
  'Action': { label: 'Hành Động', icon: '💥' },
  'Adventure': { label: 'Phiêu Lưu', icon: '🧭' },
  'Animation': { label: 'Hoạt Hình', icon: '🎨' },
  'Comedy': { label: 'Hài Hước', icon: '🎭' },
  'Crime': { label: 'Tội Phạm', icon: '🔍' },
  'Documentary': { label: 'Tài Liệu', icon: '📽️' },
  'Drama': { label: 'Tâm Lý - Kịch Tính', icon: '☕' },
  'Family': { label: 'Gia Đình', icon: '👨‍👩‍👧‍👦' },
  'Fantasy': { label: 'Giả Tưởng', icon: '✨' },
  'History': { label: 'Lịch Sử', icon: '🏛️' },
  'Horror': { label: 'Kinh Dị', icon: '🕯️' },
  'Music': { label: 'Âm Nhạc', icon: '🎵' },
  'Mystery': { label: 'Bí Ẩn', icon: '🗝️' },
  'Romance': { label: 'Lãng Mạn', icon: '🌹' },
  'Science Fiction': { label: 'Khoa Học Viễn Tưởng', icon: '🚀' },
  'Thriller': { label: 'Giật Gân', icon: '⚡' },
  'War': { label: 'Chiến Tranh', icon: '🛡️' },
  'Western': { label: 'Miền Tây', icon: '🤠' }
};

const TOP_GENRES = [
  'all',
  'Action',
  'Science Fiction',
  'Animation',
  'Drama',
  'Adventure',
  'Comedy',
  'Horror',
  'Romance'
];

const SORT_OPTIONS = [
  { id: 'popularity', label: 'Độ Hot Nhất', icon: Sparkles },
  { id: 'voteAverage', label: 'Đánh Giá Cao Nhất', icon: Star },
  { id: 'releaseDate', label: 'Mới Phát Hành', icon: Calendar },
  { id: 'title', label: 'Tên Phim (A-Z)', icon: Film }
];

export default function MoviesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  // Read URL params
  const initialKeyword = searchParams.get('q') || searchParams.get('keyword') || '';
  const initialGenre = searchParams.get('genre') || 'all';
  const initialStatus = searchParams.get('status') || 'all';
  const initialSortBy = searchParams.get('sortBy') || 'popularity';
  const initialOrder = searchParams.get('order') || 'desc';
  const initialPage = parseInt(searchParams.get('page') || '0', 10);
  const initialView = searchParams.get('view') || 'grid';

  // States
  const [keyword, setKeyword] = useState(initialKeyword);
  const [searchInput, setSearchInput] = useState(initialKeyword);
  const [selectedGenre, setSelectedGenre] = useState(initialGenre);
  const [selectedStatus, setSelectedStatus] = useState(initialStatus);
  const [sortBy, setSortBy] = useState(initialSortBy);
  const [order, setOrder] = useState(initialOrder);
  const [page, setPage] = useState(isNaN(initialPage) ? 0 : initialPage);
  const [viewMode, setViewMode] = useState(initialView); // 'grid' or 'widescreen'

  const [movies, setMovies] = useState([]);
  const [genresList, setGenresList] = useState([]);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Quick Trailer Modal state
  const [trailerMovie, setTrailerMovie] = useState(null);
  const [isGenreDrawerOpen, setIsGenreDrawerOpen] = useState(false);
  const [isSortDropdownOpen, setIsSortDropdownOpen] = useState(false);

  const sortDropdownRef = useRef(null);
  const pageSize = viewMode === 'widescreen' ? 12 : 18;

  // Sync state with URL params changes
  useEffect(() => {
    const qParam = searchParams.get('q') || searchParams.get('keyword') || '';
    const gParam = searchParams.get('genre') || 'all';
    const sParam = searchParams.get('status') || 'all';
    const sortParam = searchParams.get('sortBy') || 'popularity';
    const orderParam = searchParams.get('order') || 'desc';
    const pageParam = parseInt(searchParams.get('page') || '0', 10);
    const viewParam = searchParams.get('view') || 'grid';

    setKeyword(qParam);
    setSearchInput(qParam);
    setSelectedGenre(gParam);
    setSelectedStatus(sParam);
    setSortBy(sortParam);
    setOrder(orderParam);
    setPage(isNaN(pageParam) ? 0 : pageParam);
    setViewMode(viewParam);
  }, [searchParams]);

  // Click outside to close sort dropdown
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (sortDropdownRef.current && !sortDropdownRef.current.contains(e.target)) {
        setIsSortDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Fetch all genres from API
  useEffect(() => {
    const fetchGenres = async () => {
      try {
        const res = await fetch(apiUrl('/api/v1/movies/genres'));
        if (res.ok) {
          const data = await res.json();
          setGenresList(data);
        }
      } catch (err) {
        console.error('Fetch genres error:', err);
      }
    };
    fetchGenres();
  }, []);

  // Helper to update query params
  const updateUrlParams = (newParams) => {
    const params = new URLSearchParams(searchParams);
    Object.entries(newParams).forEach(([k, v]) => {
      if (
        v === null ||
        v === undefined ||
        v === '' ||
        (k === 'genre' && v === 'all') ||
        (k === 'status' && v === 'all') ||
        (k === 'page' && v === 0) ||
        (k === 'view' && v === 'grid')
      ) {
        params.delete(k);
      } else {
        params.set(k, v);
      }
    });
    setSearchParams(params);
  };

  // Fetch movies from Spring Boot
  useEffect(() => {
    let isMounted = true;
    const fetchMovies = async () => {
      try {
        setLoading(true);
        setError(null);

        const params = new URLSearchParams();
        if (keyword.trim()) params.append('keyword', keyword.trim());
        if (selectedGenre && selectedGenre !== 'all') params.append('genre', selectedGenre);
        if (selectedStatus && selectedStatus !== 'all') params.append('status', selectedStatus);
        params.append('sortBy', sortBy);
        params.append('order', order);
        params.append('page', page.toString());
        params.append('size', pageSize.toString());

        const res = await fetch(apiUrl(`/api/v1/movies?${params.toString()}`));
        if (!res.ok) throw new Error('Không thể kết nối đến máy chủ phim.');

        const data = await res.json();
        if (isMounted) {
          setMovies(data.content || []);
          setTotalPages(data.totalPages || 0);
          setTotalElements(data.totalElements || 0);
        }
      } catch (err) {
        console.error('Fetch movies error:', err);
        if (isMounted) setError(err.message);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchMovies();
    window.scrollTo({ top: 0, behavior: 'smooth' });

    return () => {
      isMounted = false;
    };
  }, [keyword, selectedGenre, selectedStatus, sortBy, order, page, pageSize]);

  // Actions
  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setKeyword(searchInput);
    setPage(0);
    updateUrlParams({ q: searchInput.trim(), page: 0 });
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setKeyword('');
    setPage(0);
    updateUrlParams({ q: '', page: 0 });
  };

  const handleGenreSelect = (g) => {
    setSelectedGenre(g);
    setIsGenreDrawerOpen(false);
    setPage(0);
    updateUrlParams({ genre: g, page: 0 });
  };

  const handleStatusSelect = (s) => {
    setSelectedStatus(s);
    setPage(0);
    updateUrlParams({ status: s, page: 0 });
  };

  const handleSortSelect = (sortId) => {
    setSortBy(sortId);
    setIsSortDropdownOpen(false);
    setPage(0);
    updateUrlParams({ sortBy: sortId, page: 0 });
  };

  const handleToggleOrder = () => {
    const next = order === 'asc' ? 'desc' : 'asc';
    setOrder(next);
    setPage(0);
    updateUrlParams({ order: next, page: 0 });
  };

  const handleToggleView = (mode) => {
    setViewMode(mode);
    setPage(0);
    updateUrlParams({ view: mode, page: 0 });
  };

  const handleResetAll = () => {
    setSearchInput('');
    setKeyword('');
    setSelectedGenre('all');
    setSelectedStatus('all');
    setSortBy('popularity');
    setOrder('desc');
    setPage(0);
    setSearchParams({});
  };

  const handleSelectMovie = (movie) => {
    const mId = movie.id || movie.movie_id;
    if (mId) {
      navigate(`/movie/${mId}`);
    }
  };

  const allGenresList = genresList.length > 0 ? genresList : Object.keys(GENRE_METADATA).filter(k => k !== 'all');
  const activeSort = SORT_OPTIONS.find(s => s.id === sortBy) || SORT_OPTIONS[0];

  // Pagination list
  const pageNumbers = useMemo(() => {
    const pages = [];
    const maxVisible = 5;
    let start = Math.max(0, page - 2);
    let end = Math.min(totalPages - 1, start + maxVisible - 1);
    if (end - start < maxVisible - 1) {
      start = Math.max(0, end - maxVisible + 1);
    }
    for (let i = start; i <= end; i++) {
      pages.push(i);
    }
    return pages;
  }, [page, totalPages]);

  const hasActiveFilters = Boolean(
    keyword ||
    selectedGenre !== 'all' ||
    selectedStatus !== 'all' ||
    sortBy !== 'popularity' ||
    order !== 'desc' ||
    page !== 0
  );

  return (
    <div className="min-h-screen bg-[#07090E] text-slate-100 font-sans selection:bg-[#ffb800] selection:text-[#07090E]">
      <Navbar />

      {/* 1. CINEMA STUDIO EDITORIAL HEADER */}
      <section className="relative border-b border-white/[0.06] bg-gradient-to-b from-[#0e131d] via-[#090c13] to-[#07090E] pt-8 pb-10 px-4 sm:px-8 lg:px-12 overflow-hidden">
        {/* Subtle Ambient Glow */}
        <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[800px] h-[300px] bg-gradient-to-r from-amber-500/10 via-cyan-500/10 to-transparent blur-3xl rounded-full" />

        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-end justify-between gap-6 relative z-10">
          <div>
            <div className="flex items-center gap-2.5 text-[11px] font-mono tracking-widest uppercase text-[#ffb800] font-bold mb-2">
              <span className="w-2 h-2 rounded-full bg-[#ffb800] animate-pulse" />
              CINELOCK ARCHIVE • TOÀN BỘ KHO PHIM
            </div>
            <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-white font-sans flex items-baseline gap-3">
              Thư Viện Điện Ảnh
              <span className="text-xs sm:text-sm font-mono font-normal text-slate-400 border border-white/10 px-2.5 py-1 rounded-full bg-white/[0.03]">
                {totalElements.toLocaleString()} tác phẩm
              </span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-2 max-w-xl leading-relaxed font-normal">
              Khám phá trọn bộ sưu tập điện ảnh tuyển chọn từ Hollywood, Châu Á và thế giới với chất lượng trailer 4K và thông tin đầy đủ.
            </p>
          </div>

          {/* Integrated Search Bar */}
          <div className="w-full md:w-80 lg:w-96 shrink-0">
            <form onSubmit={handleSearchSubmit} className="relative group">
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Tìm phim, đạo diễn, diễn viên..."
                className="w-full bg-[#111723] text-xs sm:text-sm text-white placeholder-slate-500 rounded-2xl pl-10 pr-10 py-3 border border-slate-700/60 focus:outline-none focus:border-[#ffb800] focus:ring-1 focus:ring-[#ffb800]/40 transition shadow-inner"
              />
              <Search className="absolute left-3.5 top-3.5 w-4 h-4 text-slate-400 group-focus-within:text-[#ffb800] transition-colors" />
              {searchInput && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="absolute right-3.5 top-3.5 text-slate-400 hover:text-white transition"
                  title="Xóa từ khóa"
                >
                  <X size={14} />
                </button>
              )}
            </form>
          </div>
        </div>
      </section>

      {/* 2. FLOATING STUDIO FILTER TOOLBAR (STICKY GLASS) */}
      <section className="sticky top-16 z-30 bg-[#07090E]/85 backdrop-blur-2xl border-b border-white/[0.08] py-3.5 px-4 sm:px-8 lg:px-12 transition-all">
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">

          {/* Left: Status Segmented Control + Quick Top Genre Pills */}
          <div className="flex items-center gap-3 overflow-x-auto no-scrollbar pb-1 lg:pb-0">
            {/* Status Segmented Pill */}
            <div className="flex items-center p-1 rounded-xl bg-[#111723] border border-slate-800 shrink-0">
              {[
                { id: 'all', label: 'Tất cả' },
                { id: 'released', label: 'Đang chiếu' },
                { id: 'upcoming', label: 'Sắp chiếu' }
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleStatusSelect(s.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    selectedStatus === s.id
                      ? 'bg-[#ffb800] text-[#07090E] shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="h-5 w-px bg-slate-800 shrink-0 hidden sm:block" />

            {/* Quick Top Genre Pills */}
            <div className="flex items-center gap-1.5 shrink-0">
              {TOP_GENRES.map((gKey) => {
                const isSelected = selectedGenre.toLowerCase() === gKey.toLowerCase();
                const meta = GENRE_METADATA[gKey] || { label: gKey, icon: '🎬' };
                return (
                  <button
                    key={gKey}
                    type="button"
                    onClick={() => handleGenreSelect(gKey)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/50 font-bold shadow-sm'
                        : 'bg-[#111723]/60 border border-slate-800/80 text-slate-300 hover:bg-[#151c2b] hover:text-white'
                    }`}
                  >
                    <span>{meta.icon}</span>
                    <span>{meta.label}</span>
                  </button>
                );
              })}

              {/* More Genres Button (Opens Drawer / Modal) */}
              <button
                type="button"
                onClick={() => setIsGenreDrawerOpen(true)}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-[#111723] border border-slate-700/80 text-[#ffb800] hover:bg-[#ffb800]/10 transition flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <SlidersHorizontal size={13} />
                <span>+ Khác ({allGenresList.length})</span>
              </button>
            </div>
          </div>

          {/* Right: Sort Dropdown, Order Toggle & View Mode */}
          <div className="flex items-center gap-2.5 shrink-0 justify-between lg:justify-end">
            {/* Custom Studio Sort Dropdown */}
            <div className="relative" ref={sortDropdownRef}>
              <button
                type="button"
                onClick={() => setIsSortDropdownOpen(!isSortDropdownOpen)}
                className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-[#111723] border border-slate-700/70 text-xs font-semibold text-white hover:border-[#ffb800]/50 transition cursor-pointer"
              >
                <activeSort.icon size={13} className="text-[#ffb800]" />
                <span className="text-slate-400 font-mono hidden sm:inline">Xếp:</span>
                <span>{activeSort.label}</span>
                <ChevronDown size={14} className="text-slate-400" />
              </button>

              {isSortDropdownOpen && (
                <div className="absolute right-0 mt-2 w-48 rounded-2xl bg-[#111723] border border-slate-700 shadow-2xl p-1.5 z-50 animate-in fade-in zoom-in-95 duration-150">
                  <div className="px-2.5 py-1.5 text-[10px] font-mono uppercase text-slate-400 font-bold border-b border-slate-800 mb-1">
                    Tiêu chí sắp xếp
                  </div>
                  {SORT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSortSelect(opt.id)}
                      className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-medium transition cursor-pointer ${
                        sortBy === opt.id
                          ? 'bg-[#ffb800]/15 text-[#ffb800] font-bold'
                          : 'text-slate-300 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <opt.icon size={14} />
                        {opt.label}
                      </span>
                      {sortBy === opt.id && <Check size={14} className="text-[#ffb800]" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Asc / Desc Toggle Button */}
            <button
              type="button"
              onClick={handleToggleOrder}
              className="p-2 rounded-xl bg-[#111723] border border-slate-700/70 text-slate-300 hover:text-[#ffb800] hover:border-[#ffb800]/50 transition cursor-pointer"
              title={`Thứ tự: ${order === 'desc' ? 'Giảm dần (Mặc định)' : 'Tăng dần'}`}
            >
              {order === 'desc' ? <ArrowDownWideNarrow size={15} /> : <ArrowUpWideNarrow size={15} />}
            </button>

            {/* View Mode: Grid vs Widescreen */}
            <div className="flex items-center p-1 rounded-xl bg-[#111723] border border-slate-800">
              <button
                type="button"
                onClick={() => handleToggleView('grid')}
                className={`p-1.5 rounded-lg transition cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-[#ffb800] text-[#07090E]'
                    : 'text-slate-400 hover:text-white'
                }`}
                title="Lưới Poster (High Density)"
              >
                <LayoutGrid size={15} />
              </button>
              <button
                type="button"
                onClick={() => handleToggleView('widescreen')}
                className={`p-1.5 rounded-lg transition cursor-pointer ${
                  viewMode === 'widescreen'
                    ? 'bg-[#ffb800] text-[#07090E]'
                    : 'text-slate-400 hover:text-white'
                }`}
                title="Góc nhìn Toàn cảnh (Widescreen Spotlight)"
              >
                <StretchHorizontal size={15} />
              </button>
            </div>
          </div>
        </div>

        {/* Active Filter Chips Bar */}
        {hasActiveFilters && (
          <div className="max-w-7xl mx-auto mt-2.5 pt-2 border-t border-white/5 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">
              Đang lọc:
            </span>

            {keyword && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#ffb800]/10 border border-[#ffb800]/30 text-[#ffd34d] text-xs font-mono">
                Từ khóa: &quot;{keyword}&quot;
                <button type="button" onClick={handleClearSearch} className="hover:text-white cursor-pointer">
                  <X size={12} />
                </button>
              </span>
            )}

            {selectedGenre !== 'all' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-xs font-mono">
                Thể loại: {GENRE_METADATA[selectedGenre]?.label || selectedGenre}
                <button type="button" onClick={() => handleGenreSelect('all')} className="hover:text-white cursor-pointer">
                  <X size={12} />
                </button>
              </span>
            )}

            {selectedStatus !== 'all' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-mono">
                Trạng thái: {selectedStatus === 'upcoming' ? 'Sắp chiếu' : 'Đang chiếu'}
                <button type="button" onClick={() => handleStatusSelect('all')} className="hover:text-white cursor-pointer">
                  <X size={12} />
                </button>
              </span>
            )}

            <button
              type="button"
              onClick={handleResetAll}
              className="text-[11px] font-bold text-rose-400 hover:text-rose-300 ml-auto flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw size={11} /> Đặt lại tất cả
            </button>
          </div>
        )}
      </section>

      {/* 3. MAIN CONTENT: MOVIE LIST */}
      <main className="max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 py-8 space-y-10">
        {loading ? (
          /* Sleek Skeleton Loading */
          viewMode === 'grid' ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-5">
              {Array.from({ length: pageSize }).map((_, i) => (
                <div
                  key={i}
                  className="aspect-[2/3] rounded-2xl bg-[#111723]/60 border border-white/5 animate-pulse flex flex-col justify-end p-3.5 space-y-2"
                >
                  <div className="h-3.5 bg-white/10 rounded-md w-3/4" />
                  <div className="h-2.5 bg-white/5 rounded-md w-1/2" />
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="aspect-[16/10] rounded-2xl bg-[#111723]/60 border border-white/5 animate-pulse flex flex-col justify-end p-5 space-y-3"
                >
                  <div className="h-5 bg-white/10 rounded-md w-2/3" />
                  <div className="h-3 bg-white/5 rounded-md w-1/3" />
                  <div className="h-10 bg-white/5 rounded-md w-full" />
                </div>
              ))}
            </div>
          )
        ) : error ? (
          /* Error State */
          <div className="rounded-3xl border border-red-500/30 bg-red-500/10 p-12 text-center text-red-300 max-w-md mx-auto">
            <p className="font-black text-lg">Lỗi tải dữ liệu</p>
            <p className="text-xs text-red-300/80 mt-2">{error}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 px-5 py-2.5 rounded-xl bg-red-500 text-white font-bold text-xs hover:bg-red-600 transition cursor-pointer"
            >
              Thử lại ngay
            </button>
          </div>
        ) : movies.length === 0 ? (
          /* Empty State */
          <div className="min-h-96 rounded-3xl border border-dashed border-white/10 bg-[#0d121c]/40 flex flex-col items-center justify-center text-center p-10 space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-[#ffb800]">
              <Clapperboard className="w-8 h-8" />
            </div>
            <div>
              <h3 className="text-xl font-bold text-white">Không tìm thấy tác phẩm phù hợp</h3>
              <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-md mx-auto">
                Rất tiếc, bộ lọc hiện tại chưa khớp với phim nào trong kho dữ liệu. Hãy thử từ khóa khác hoặc xóa bộ lọc thể loại.
              </p>
            </div>
            <button
              type="button"
              onClick={handleResetAll}
              className="px-6 py-2.5 rounded-xl bg-[#ffb800] text-[#07090E] font-black text-xs hover:brightness-105 transition cursor-pointer shadow-lg shadow-[#ffb800]/20"
            >
              Xem toàn bộ phim
            </button>
          </div>
        ) : (
          /* Render Movie Cards */
          <div>
            {viewMode === 'grid' ? (
              /* High-Density Poster Grid */
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 sm:gap-5">
                {movies.map((movie) => {
                  const poster = getPosterUrl(movie.posterPath || movie.poster_path, 'w342');
                  const isUpcoming = (movie.status || '').toLowerCase() === 'upcoming' || (movie.releaseDate && new Date(movie.releaseDate) > new Date());
                  const voteAvg = movie.voteAverage ?? movie.vote_average;
                  const rating = voteAvg && Number(voteAvg) > 0 ? Number(voteAvg).toFixed(1) : null;
                  const rawDate = movie.releaseDate || movie.release_date;
                  const year = rawDate ? String(rawDate).substring(0, 4) : '';
                  const genres = String(movie.genresText || movie.genres || '').split(' ').slice(0, 2).join(' • ');

                  return (
                    <div
                      key={movie.id}
                      onClick={() => handleSelectMovie(movie)}
                      className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0e131d] transition-all duration-300 hover:-translate-y-2 hover:border-[#ffb800]/60 hover:shadow-[0_20px_40px_-15px_rgba(255,184,0,0.25)] cursor-pointer select-none"
                    >
                      {/* Poster Area */}
                      <div className="relative aspect-[2/3] w-full overflow-hidden bg-black/80">
                        <img
                          src={poster}
                          alt={movie.title}
                          loading="lazy"
                          onError={(e) => {
                            e.target.src = 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?q=80&w=342&auto=format&fit=crop';
                          }}
                          className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                        />

                        {/* Dark Gradient Overlay */}
                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0e131d] via-black/20 to-transparent" />

                        {/* Top Badges */}
                        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between pointer-events-none">
                          {isUpcoming ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gradient-to-r from-sky-500 to-blue-600 text-[10px] font-black uppercase text-white tracking-wider shadow-md">
                              <Clock size={10} /> Sắp chiếu
                            </span>
                          ) : rating ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/80 border border-[#ffb800]/40 text-[#ffd34d] text-[11px] font-mono font-bold backdrop-blur-md shadow-md">
                              <Star size={10} className="fill-[#ffb800] text-[#ffb800]" /> {rating}
                            </span>
                          ) : <span />}

                          {/* Fast Trailer Trigger Button */}
                          {(movie.trailerYoutubeKey || movie.trailer_youtube_key) && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setTrailerMovie(movie);
                              }}
                              className="pointer-events-auto w-7 h-7 rounded-full bg-black/70 border border-white/20 text-white hover:bg-[#ffb800] hover:text-black hover:border-[#ffb800] flex items-center justify-center backdrop-blur-md opacity-0 group-hover:opacity-100 transition-all duration-200 transform scale-90 group-hover:scale-100 shadow-md"
                              title="Xem Trailer nhanh"
                            >
                              <Play size={12} className="ml-0.5 fill-current" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Info Area */}
                      <div className="p-3.5 pt-2 flex flex-col justify-between flex-1">
                        <div>
                          <h3 className="text-xs sm:text-sm font-bold text-white group-hover:text-[#ffd34d] transition-colors line-clamp-1 leading-snug">
                            {movie.title}
                          </h3>
                          <div className="mt-1 flex items-center justify-between text-[11px] font-mono text-slate-400">
                            <span className="truncate max-w-[70%] font-sans text-slate-400">{genres || 'Điện ảnh'}</span>
                            {year && <span className="text-[#ffb800]/90 font-bold">{year}</span>}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* Widescreen Spotlight View (3-Columns with Backdrops & Storylines) */
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {movies.map((movie) => {
                  const backdrop = getBackdropOrYoutubeThumbnail(movie);
                  const isUpcoming = (movie.status || '').toLowerCase() === 'upcoming';
                  const voteAvg = movie.voteAverage ?? movie.vote_average;
                  const rating = voteAvg && Number(voteAvg) > 0 ? Number(voteAvg).toFixed(1) : null;
                  const rawDate = movie.releaseDate || movie.release_date;
                  const year = rawDate ? String(rawDate).substring(0, 4) : '';

                  return (
                    <div
                      key={movie.id}
                      onClick={() => handleSelectMovie(movie)}
                      className="group relative flex flex-col justify-between overflow-hidden rounded-3xl border border-white/[0.08] bg-[#0e131d] transition-all duration-300 hover:-translate-y-1.5 hover:border-[#ffb800]/60 hover:shadow-2xl cursor-pointer"
                    >
                      {/* Widescreen Image */}
                      <div className="relative aspect-[16/9] w-full overflow-hidden bg-black">
                        <img
                          src={backdrop}
                          alt={movie.title}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#0e131d] via-black/40 to-transparent" />

                        {/* Badges */}
                        <div className="absolute top-3 left-3 flex items-center gap-2">
                          {isUpcoming ? (
                            <span className="px-2.5 py-1 rounded-lg bg-sky-500 text-[10px] font-black uppercase text-white tracking-wider shadow-md">
                              Sắp chiếu
                            </span>
                          ) : rating ? (
                            <span className="px-2.5 py-1 rounded-lg bg-black/80 border border-[#ffb800]/40 text-[#ffd34d] text-xs font-mono font-bold backdrop-blur-md flex items-center gap-1 shadow-md">
                              <Star size={11} className="fill-[#ffb800] text-[#ffb800]" /> {rating}
                            </span>
                          ) : null}
                          {year && (
                            <span className="px-2 py-0.5 rounded-lg bg-black/60 border border-white/10 text-slate-300 text-xs font-mono">
                              {year}
                            </span>
                          )}
                        </div>

                        {/* Center Play Button */}
                        {(movie.trailerYoutubeKey || movie.trailer_youtube_key) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setTrailerMovie(movie);
                            }}
                            className="absolute inset-0 m-auto w-12 h-12 rounded-full bg-[#ffb800] text-[#07090E] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all duration-300 transform scale-75 group-hover:scale-100 shadow-xl"
                            title="Phát Trailer"
                          >
                            <Play size={18} className="ml-1 fill-current" />
                          </button>
                        )}
                      </div>

                      {/* Content Area */}
                      <div className="p-5 space-y-3 flex-1 flex flex-col justify-between">
                        <div>
                          <h3 className="text-lg font-bold text-white group-hover:text-[#ffd34d] transition-colors line-clamp-1">
                            {movie.title}
                          </h3>
                          <p className="text-xs text-[#ffb800] font-mono mt-0.5">
                            {movie.genresText || movie.genres || 'Điện ảnh chất lượng cao'}
                          </p>
                          {movie.overview && (
                            <p className="text-xs text-slate-400 line-clamp-2 mt-2 leading-relaxed">
                              {movie.overview}
                            </p>
                          )}
                        </div>

                        <div className="pt-3 border-t border-white/5 flex items-center justify-between text-xs text-slate-400 font-mono">
                          <span>Đạo diễn: <strong className="text-slate-200">{movie.director || 'Đang cập nhật'}</strong></span>
                          <span className="text-[#ffb800] group-hover:translate-x-1 transition-transform font-bold">
                            Chi tiết →
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 4. STREAMLINED CINEMA PAGINATION */}
        {!loading && totalPages > 1 && (
          <nav className="flex flex-wrap items-center justify-center gap-2 pt-6 pb-12 font-mono text-xs">
            <button
              type="button"
              onClick={() => {
                setPage(0);
                updateUrlParams({ page: 0 });
              }}
              disabled={page === 0}
              className="p-2.5 rounded-xl border border-slate-800 bg-[#111723] text-slate-300 hover:bg-[#ffb800] hover:text-black hover:border-[#ffb800] disabled:opacity-20 disabled:pointer-events-none transition cursor-pointer"
              title="Trang đầu"
            >
              <ChevronsLeft size={16} />
            </button>

            <button
              type="button"
              onClick={() => {
                const prev = Math.max(0, page - 1);
                setPage(prev);
                updateUrlParams({ page: prev });
              }}
              disabled={page === 0}
              className="p-2.5 rounded-xl border border-slate-800 bg-[#111723] text-slate-300 hover:bg-[#ffb800] hover:text-black hover:border-[#ffb800] disabled:opacity-20 disabled:pointer-events-none transition cursor-pointer"
              title="Trang trước"
            >
              <ChevronLeft size={16} />
            </button>

            {pageNumbers[0] > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setPage(0);
                    updateUrlParams({ page: 0 });
                  }}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-800 bg-[#111723] text-slate-300 hover:bg-white/10 hover:text-white transition cursor-pointer"
                >
                  1
                </button>
                {pageNumbers[0] > 1 && <span className="px-1 text-slate-600">...</span>}
              </>
            )}

            {pageNumbers.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => {
                  setPage(p);
                  updateUrlParams({ page: p });
                }}
                className={`px-4 py-2.5 rounded-xl font-bold transition cursor-pointer ${
                  page === p
                    ? 'bg-[#ffb800] text-[#07090E] border border-[#ffb800] shadow-lg shadow-[#ffb800]/25 scale-105'
                    : 'border border-slate-800 bg-[#111723] text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                {p + 1}
              </button>
            ))}

            {pageNumbers[pageNumbers.length - 1] < totalPages - 1 && (
              <>
                {pageNumbers[pageNumbers.length - 1] < totalPages - 2 && (
                  <span className="px-1 text-slate-600">...</span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setPage(totalPages - 1);
                    updateUrlParams({ page: totalPages - 1 });
                  }}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-800 bg-[#111723] text-slate-300 hover:bg-white/10 hover:text-white transition cursor-pointer"
                >
                  {totalPages}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                const next = Math.min(totalPages - 1, page + 1);
                setPage(next);
                updateUrlParams({ page: next });
              }}
              disabled={page >= totalPages - 1}
              className="p-2.5 rounded-xl border border-slate-800 bg-[#111723] text-slate-300 hover:bg-[#ffb800] hover:text-black hover:border-[#ffb800] disabled:opacity-20 disabled:pointer-events-none transition cursor-pointer"
              title="Trang sau"
            >
              <ChevronRight size={16} />
            </button>

            <button
              type="button"
              onClick={() => {
                setPage(totalPages - 1);
                updateUrlParams({ page: totalPages - 1 });
              }}
              disabled={page >= totalPages - 1}
              className="p-2.5 rounded-xl border border-slate-800 bg-[#111723] text-slate-300 hover:bg-[#ffb800] hover:text-black hover:border-[#ffb800] disabled:opacity-20 disabled:pointer-events-none transition cursor-pointer"
              title="Trang cuối"
            >
              <ChevronsRight size={16} />
            </button>
          </nav>
        )}
      </main>

      {/* 5. ALL GENRES POPUP MODAL DRAWER */}
      {isGenreDrawerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
          <div className="relative w-full max-w-xl rounded-3xl bg-[#0e131d] border border-slate-700 shadow-2xl p-6 sm:p-8 space-y-6 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-[#ffb800]/10 border border-[#ffb800]/30 flex items-center justify-center text-[#ffb800]">
                  <Film size={16} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Toàn Bộ Thể Loại Phim</h3>
                  <p className="text-xs text-slate-400">Chọn một thể loại để lọc danh mục tác phẩm</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsGenreDrawerOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => handleGenreSelect('all')}
                className={`p-3 rounded-2xl border text-left text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
                  selectedGenre === 'all'
                    ? 'bg-[#ffb800] text-[#07090E] border-[#ffb800] font-black'
                    : 'bg-[#111723] border-slate-800 text-slate-300 hover:border-slate-600 hover:text-white'
                }`}
              >
                <span className="text-base">🎬</span>
                <span>Tất cả thể loại</span>
              </button>

              {allGenresList.map((g) => {
                const isSelected = selectedGenre.toLowerCase() === g.toLowerCase();
                const meta = GENRE_METADATA[g] || { label: g, icon: '🎬' };
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => handleGenreSelect(g)}
                    className={`p-3 rounded-2xl border text-left text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
                      isSelected
                        ? 'bg-[#ffb800] text-[#07090E] border-[#ffb800] font-black shadow-md'
                        : 'bg-[#111723] border-slate-800 text-slate-300 hover:border-slate-600 hover:text-white'
                    }`}
                  >
                    <span className="text-base">{meta.icon}</span>
                    <span className="truncate">{meta.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 6. QUICK TRAILER POPUP MODAL */}
      {trailerMovie && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/90 backdrop-blur-xl animate-in fade-in duration-200">
          <div className="relative w-full max-w-4xl rounded-3xl bg-[#0e131d] border border-slate-700 shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between p-4 px-6 border-b border-slate-800 bg-[#090c13]">
              <div className="flex items-center gap-2.5">
                <span className="px-2 py-0.5 rounded bg-[#ffb800] text-black text-[10px] font-black font-mono">
                  TRAILER CHÍNH THỨC
                </span>
                <h3 className="text-sm sm:text-base font-bold text-white truncate max-w-lg">
                  {trailerMovie.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setTrailerMovie(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            {/* Video Iframe */}
            <div className="relative aspect-[16/9] w-full bg-black">
              {(trailerMovie.trailerYoutubeKey || trailerMovie.trailer_youtube_key) ? (
                <iframe
                  src={`https://www.youtube-nocookie.com/embed/${trailerMovie.trailerYoutubeKey || trailerMovie.trailer_youtube_key}?autoplay=1&rel=0`}
                  title={trailerMovie.title}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="w-full h-full border-0"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 gap-2">
                  <Film size={32} />
                  <p className="text-xs">Chưa có trailer trực tiếp cho tác phẩm này.</p>
                </div>
              )}
            </div>

            {/* Modal Bottom Info */}
            <div className="p-4 px-6 flex items-center justify-between bg-[#090c13] text-xs">
              <div className="text-slate-400">
                Thể loại: <strong className="text-white">{trailerMovie.genresText || trailerMovie.genres || 'Điện ảnh'}</strong>
              </div>
              <button
                type="button"
                onClick={() => {
                  const mId = trailerMovie.id || trailerMovie.movie_id;
                  setTrailerMovie(null);
                  navigate(`/movie/${mId}`);
                }}
                className="px-4 py-2 rounded-xl bg-[#ffb800] text-black font-bold text-xs hover:brightness-105 transition cursor-pointer"
              >
                Xem đầy đủ thông tin phim →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ChatBot AI Assistant */}
      <ChatBot onSelectMovie={handleSelectMovie} />

      {/* Footer */}
      <footer className="border-t border-white/[0.06] bg-[#07090E] py-8 px-6 text-center">
        <p className="font-mono text-xs tracking-wider text-slate-500 uppercase">
          © 2026 MOVIESTREAM — THE CINEMA COLLECTION · ALL RIGHTS RESERVED
        </p>
      </footer>
    </div>
  );
}
