import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  Search, RotateCcw, ChevronLeft, ChevronRight,
  ChevronsLeft, ChevronsRight, Play, X,
  ArrowDownWideNarrow, ArrowUpWideNarrow, ChevronDown,
  LayoutGrid, StretchHorizontal, Star, Clock
} from 'lucide-react';
import Navbar from '../components/Navbar';
import ChatBot from '../components/ChatBot';
import { getPosterUrl, getBackdropOrYoutubeThumbnail } from '../utils/movieHelper';
import { apiUrl } from '../config/api';

const GENRE_METADATA = {
  'all': { label: 'Tất cả' },
  'Action': { label: 'Hành Động' },
  'Adventure': { label: 'Phiêu Lưu' },
  'Animation': { label: 'Hoạt Hình' },
  'Comedy': { label: 'Hài Hước' },
  'Crime': { label: 'Tội Phạm' },
  'Documentary': { label: 'Tài Liệu' },
  'Drama': { label: 'Tâm Lý' },
  'Family': { label: 'Gia Đình' },
  'Fantasy': { label: 'Giả Tưởng' },
  'History': { label: 'Lịch Sử' },
  'Horror': { label: 'Kinh Dị' },
  'Music': { label: 'Âm Nhạc' },
  'Mystery': { label: 'Bí Ẩn' },
  'Romance': { label: 'Lãng Mạn' },
  'Science Fiction': { label: 'Khoa Học Viễn Tưởng' },
  'Thriller': { label: 'Giật Gân' },
  'War': { label: 'Chiến Tranh' },
  'Western': { label: 'Miền Tây' }
};

const TOP_GENRES = [
  'all', 'Action', 'Science Fiction', 'Animation',
  'Drama', 'Adventure', 'Comedy', 'Horror', 'Romance'
];

const SORT_OPTIONS = [
  { id: 'popularity', label: 'Độ Hot Nhất' },
  { id: 'voteAverage', label: 'Đánh Giá Cao Nhất' },
  { id: 'releaseDate', label: 'Mới Phát Hành' },
  { id: 'title', label: 'Tên Phim (A-Z)' }
];

export default function MoviesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const initialKeyword = searchParams.get('q') || searchParams.get('keyword') || '';
  const initialGenre = searchParams.get('genre') || 'all';
  const initialStatus = searchParams.get('status') || 'all';
  const initialSortBy = searchParams.get('sortBy') || 'popularity';
  const initialOrder = searchParams.get('order') || 'desc';
  const initialPage = parseInt(searchParams.get('page') || '0', 10);
  const initialView = searchParams.get('view') || 'grid';

  const [keyword, setKeyword] = useState(initialKeyword);
  const [searchInput, setSearchInput] = useState(initialKeyword);
  const [selectedGenre, setSelectedGenre] = useState(initialGenre);
  const [selectedStatus, setSelectedStatus] = useState(initialStatus);
  const [sortBy, setSortBy] = useState(initialSortBy);
  const [order, setOrder] = useState(initialOrder);
  const [page, setPage] = useState(isNaN(initialPage) ? 0 : initialPage);
  const [viewMode, setViewMode] = useState(initialView);

  const [movies, setMovies] = useState([]);
  const [genresList, setGenresList] = useState([]);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [trailerMovie, setTrailerMovie] = useState(null);
  const [isGenreDrawerOpen, setIsGenreDrawerOpen] = useState(false);
  const [isSortDropdownOpen, setIsSortDropdownOpen] = useState(false);

  const sortDropdownRef = useRef(null);
  const pageSize = viewMode === 'widescreen' ? 12 : 18;

  useEffect(() => {
    const qParam = searchParams.get('q') || searchParams.get('keyword') || '';
    const gParam = searchParams.get('genre') || 'all';
    const sParam = searchParams.get('status') || 'all';
    const sortParam = searchParams.get('sortBy') || 'popularity';
    const orderParam = searchParams.get('order') || 'desc';
    const pageParam = parseInt(searchParams.get('page') || '0', 10);
    const viewParam = searchParams.get('view') || 'grid';
    setKeyword(qParam); setSearchInput(qParam); setSelectedGenre(gParam);
    setSelectedStatus(sParam); setSortBy(sortParam); setOrder(orderParam);
    setPage(isNaN(pageParam) ? 0 : pageParam); setViewMode(viewParam);
  }, [searchParams]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (sortDropdownRef.current && !sortDropdownRef.current.contains(e.target)) {
        setIsSortDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const fetchGenres = async () => {
      try {
        const res = await fetch(apiUrl('/api/v1/movies/genres'));
        if (res.ok) { const data = await res.json(); setGenresList(data); }
      } catch (err) { console.error('Fetch genres error:', err); }
    };
    fetchGenres();
  }, []);

  const updateUrlParams = (newParams) => {
    const params = new URLSearchParams(searchParams);
    Object.entries(newParams).forEach(([k, v]) => {
      if (
        v === null || v === undefined || v === '' ||
        (k === 'genre' && v === 'all') ||
        (k === 'status' && v === 'all') ||
        (k === 'page' && v === 0) ||
        (k === 'view' && v === 'grid')
      ) { params.delete(k); } else { params.set(k, v); }
    });
    setSearchParams(params);
  };

  useEffect(() => {
    let isMounted = true;
    const fetchMovies = async () => {
      try {
        setLoading(true); setError(null);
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
    return () => { isMounted = false; };
  }, [keyword, selectedGenre, selectedStatus, sortBy, order, page, pageSize]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setKeyword(searchInput); setPage(0);
    updateUrlParams({ q: searchInput.trim(), page: 0 });
  };
  const handleClearSearch = () => {
    setSearchInput(''); setKeyword(''); setPage(0);
    updateUrlParams({ q: '', page: 0 });
  };
  const handleGenreSelect = (g) => {
    setSelectedGenre(g); setIsGenreDrawerOpen(false); setPage(0);
    updateUrlParams({ genre: g, page: 0 });
  };
  const handleStatusSelect = (s) => {
    setSelectedStatus(s); setPage(0);
    updateUrlParams({ status: s, page: 0 });
  };
  const handleSortSelect = (sortId) => {
    setSortBy(sortId); setIsSortDropdownOpen(false); setPage(0);
    updateUrlParams({ sortBy: sortId, page: 0 });
  };
  const handleToggleOrder = () => {
    const next = order === 'asc' ? 'desc' : 'asc';
    setOrder(next); setPage(0);
    updateUrlParams({ order: next, page: 0 });
  };
  const handleToggleView = (mode) => {
    setViewMode(mode); setPage(0);
    updateUrlParams({ view: mode, page: 0 });
  };
  const handleResetAll = () => {
    setSearchInput(''); setKeyword(''); setSelectedGenre('all');
    setSelectedStatus('all'); setSortBy('popularity'); setOrder('desc');
    setPage(0); setSearchParams({});
  };
  const handleSelectMovie = (movie) => {
    const mId = movie.id || movie.movie_id;
    if (mId) navigate(`/movie/${mId}`);
  };

  const allGenresList = genresList.length > 0
    ? genresList
    : Object.keys(GENRE_METADATA).filter(k => k !== 'all');
  const activeSort = SORT_OPTIONS.find(s => s.id === sortBy) || SORT_OPTIONS[0];

  const pageNumbers = useMemo(() => {
    const pages = []; const maxVisible = 5;
    let start = Math.max(0, page - 2);
    let end = Math.min(totalPages - 1, start + maxVisible - 1);
    if (end - start < maxVisible - 1) start = Math.max(0, end - maxVisible + 1);
    for (let i = start; i <= end; i++) pages.push(i);
    return pages;
  }, [page, totalPages]);

  const hasActiveFilters = Boolean(
    keyword || selectedGenre !== 'all' || selectedStatus !== 'all' ||
    sortBy !== 'popularity' || order !== 'desc' || page !== 0
  );

  return (
    <div className="min-h-screen bg-[#07090E] text-slate-100 font-sans selection:bg-[#ffb800] selection:text-[#07090E]">
      <Navbar />

      {/* ── HEADER ── */}
      <section className="relative border-b border-white/[0.06] bg-gradient-to-b from-[#0d1117] to-[#07090E] pt-10 pb-8 px-4 sm:px-8 lg:px-12 overflow-hidden">
        <div className="pointer-events-none absolute -top-20 left-1/2 -translate-x-1/2 w-[600px] h-[200px] bg-[#ffb800]/8 blur-3xl rounded-full" />

        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-end justify-between gap-6 relative z-10">
          <div>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
              Thư Viện Phim
              <span className="ml-3 text-sm font-mono font-normal text-slate-500 border border-white/10 px-2.5 py-1 rounded-full">
                {totalElements.toLocaleString()} phim
              </span>
            </h1>
            <p className="text-sm text-slate-500 mt-2 max-w-lg">
              Khám phá kho phim chất lượng cao từ Hollywood, Châu Á và khắp nơi trên thế giới.
            </p>
          </div>

          {/* Search */}
          <div className="w-full md:w-80 lg:w-96 shrink-0">
            <form onSubmit={handleSearchSubmit} className="relative group">
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Tìm phim, đạo diễn, diễn viên..."
                className="w-full bg-white/[0.04] text-sm text-white placeholder-slate-500 rounded-xl pl-10 pr-10 py-2.5 border border-white/10 focus:outline-none focus:border-[#ffb800]/60 focus:bg-white/[0.06] transition"
              />
              <Search className="absolute left-3.5 top-3 w-4 h-4 text-slate-500 group-focus-within:text-[#ffb800] transition-colors" />
              {searchInput && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="absolute right-3.5 top-3 text-slate-500 hover:text-white transition"
                >
                  <X size={14} />
                </button>
              )}
            </form>
          </div>
        </div>
      </section>

      {/* ── FILTER BAR ── */}
      <section className="sticky top-16 z-30 bg-[#07090E]/90 backdrop-blur-xl border-b border-white/[0.06] py-3 px-4 sm:px-8 lg:px-12">
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-3">

          {/* Left: Status + Genre pills */}
          <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar">
            {/* Status */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-white/[0.04] border border-white/[0.08] shrink-0">
              {[
                { id: 'all', label: 'Tất cả' },
                { id: 'released', label: 'Đang chiếu' },
                { id: 'upcoming', label: 'Sắp chiếu' }
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleStatusSelect(s.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${selectedStatus === s.id
                    ? 'bg-[#ffb800] text-[#07090E]'
                    : 'text-slate-400 hover:text-white'
                    }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="h-4 w-px bg-white/10 shrink-0 hidden sm:block" />

            {/* Genre pills */}
            <div className="flex items-center gap-1.5">
              {TOP_GENRES.map((gKey) => {
                const isSelected = selectedGenre.toLowerCase() === gKey.toLowerCase();
                const meta = GENRE_METADATA[gKey] || { label: gKey };
                return (
                  <button
                    key={gKey}
                    type="button"
                    onClick={() => handleGenreSelect(gKey)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer whitespace-nowrap ${isSelected
                      ? 'bg-white/10 text-white border border-white/20 font-semibold'
                      : 'text-slate-400 hover:text-white border border-transparent hover:border-white/10'
                      }`}
                  >
                    {meta.label}
                  </button>
                );
              })}

              {/* More genres */}
              <button
                type="button"
                onClick={() => setIsGenreDrawerOpen(true)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#ffb800] border border-[#ffb800]/20 hover:bg-[#ffb800]/10 transition cursor-pointer whitespace-nowrap"
              >
                + Khác
              </button>
            </div>
          </div>

          {/* Right: Sort + Order + View */}
          <div className="flex items-center gap-2 shrink-0 justify-between lg:justify-end">

            {/* Sort dropdown */}
            <div className="relative" ref={sortDropdownRef}>
              <button
                type="button"
                onClick={() => setIsSortDropdownOpen(!isSortDropdownOpen)}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.08] text-xs font-medium text-slate-300 hover:text-white hover:border-white/20 transition cursor-pointer"
              >
                <span className="text-slate-500 hidden sm:inline">Xếp theo:</span>
                <span>{activeSort.label}</span>
                <ChevronDown size={13} className="text-slate-500" />
              </button>

              {isSortDropdownOpen && (
                <div className="absolute right-0 mt-1.5 w-48 rounded-xl bg-[#0d1117] border border-white/10 shadow-2xl p-1 z-50">
                  {SORT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSortSelect(opt.id)}
                      className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium transition cursor-pointer ${sortBy === opt.id
                        ? 'bg-[#ffb800]/10 text-[#ffb800] font-semibold'
                        : 'text-slate-400 hover:bg-white/5 hover:text-white'
                        }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Order toggle */}
            <button
              type="button"
              onClick={handleToggleOrder}
              className="p-1.5 rounded-lg bg-white/[0.04] border border-white/[0.08] text-slate-400 hover:text-white hover:border-white/20 transition cursor-pointer"
              title={order === 'desc' ? 'Giảm dần' : 'Tăng dần'}
            >
              {order === 'desc'
                ? <ArrowDownWideNarrow size={14} />
                : <ArrowUpWideNarrow size={14} />}
            </button>

            {/* View mode */}
            <div className="flex items-center gap-0.5 p-1 rounded-lg bg-white/[0.04] border border-white/[0.08]">
              <button
                type="button"
                onClick={() => handleToggleView('grid')}
                className={`p-1.5 rounded-md transition cursor-pointer ${viewMode === 'grid' ? 'bg-[#ffb800] text-[#07090E]' : 'text-slate-400 hover:text-white'
                  }`}
                title="Dạng lưới"
              >
                <LayoutGrid size={14} />
              </button>
              <button
                type="button"
                onClick={() => handleToggleView('widescreen')}
                className={`p-1.5 rounded-md transition cursor-pointer ${viewMode === 'widescreen' ? 'bg-[#ffb800] text-[#07090E]' : 'text-slate-400 hover:text-white'
                  }`}
                title="Dạng toàn cảnh"
              >
                <StretchHorizontal size={14} />
              </button>
            </div>
          </div>
        </div>

        {/* Active filter chips */}
        {hasActiveFilters && (
          <div className="max-w-7xl mx-auto mt-2.5 pt-2 border-t border-white/[0.05] flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-600 uppercase tracking-wider text-[10px] font-mono">Lọc:</span>

            {keyword && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#ffb800]/10 border border-[#ffb800]/20 text-[#ffb800] text-xs">
                &ldquo;{keyword}&rdquo;
                <button type="button" onClick={handleClearSearch} className="hover:text-white cursor-pointer"><X size={11} /></button>
              </span>
            )}
            {selectedGenre !== 'all' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/5 border border-white/10 text-slate-300 text-xs">
                {GENRE_METADATA[selectedGenre]?.label || selectedGenre}
                <button type="button" onClick={() => handleGenreSelect('all')} className="hover:text-white cursor-pointer"><X size={11} /></button>
              </span>
            )}
            {selectedStatus !== 'all' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/5 border border-white/10 text-slate-300 text-xs">
                {selectedStatus === 'upcoming' ? 'Sắp chiếu' : 'Đang chiếu'}
                <button type="button" onClick={() => handleStatusSelect('all')} className="hover:text-white cursor-pointer"><X size={11} /></button>
              </span>
            )}

            <button
              type="button"
              onClick={handleResetAll}
              className="ml-auto flex items-center gap-1 text-[11px] text-slate-500 hover:text-rose-400 transition cursor-pointer"
            >
              <RotateCcw size={11} /> Đặt lại
            </button>
          </div>
        )}
      </section>

      {/* ── MAIN CONTENT ── */}
      <main className="max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 py-8">
        {loading ? (
          viewMode === 'grid' ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
              {Array.from({ length: pageSize }).map((_, i) => (
                <div key={i} className="aspect-[2/3] rounded-xl bg-white/[0.04] animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="aspect-[16/10] rounded-xl bg-white/[0.04] animate-pulse" />
              ))}
            </div>
          )
        ) : error ? (
          <div className="rounded-2xl border border-red-500/20 bg-red-500/5 p-12 text-center text-red-300 max-w-md mx-auto">
            <p className="font-bold text-lg">Lỗi tải dữ liệu</p>
            <p className="text-xs text-red-300/70 mt-2">{error}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 px-5 py-2 rounded-lg bg-red-500 text-white font-bold text-xs hover:bg-red-600 transition cursor-pointer"
            >
              Thử lại
            </button>
          </div>
        ) : movies.length === 0 ? (
          <div className="min-h-96 rounded-2xl border border-dashed border-white/[0.08] flex flex-col items-center justify-center text-center p-10 space-y-4">
            <p className="text-4xl">🎬</p>
            <div>
              <h3 className="text-lg font-bold text-white">Không tìm thấy phim phù hợp</h3>
              <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                Hãy thử từ khóa khác hoặc xóa bộ lọc đang áp dụng.
              </p>
            </div>
            <button
              type="button"
              onClick={handleResetAll}
              className="px-5 py-2 rounded-lg bg-[#ffb800] text-[#07090E] font-bold text-xs hover:brightness-105 transition cursor-pointer"
            >
              Xem tất cả phim
            </button>
          </div>
        ) : (
          <div>
            {viewMode === 'grid' ? (
              /* Poster Grid */
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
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
                      className="group relative flex flex-col overflow-hidden rounded-xl border border-white/[0.06] bg-[#0d1117] hover:border-white/20 hover:-translate-y-1.5 hover:shadow-xl transition-all duration-300 cursor-pointer"
                    >
                      {/* Poster */}
                      <div className="relative aspect-[2/3] w-full overflow-hidden bg-black/60">
                        <img
                          src={poster}
                          alt={movie.title}
                          loading="lazy"
                          onError={(e) => {
                            e.target.src = 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?q=80&w=342&auto=format&fit=crop';
                          }}
                          className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                        />
                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0d1117] via-transparent to-transparent" />

                        {/* Top badges */}
                        <div className="absolute top-2 left-2 right-2 flex items-center justify-between pointer-events-none">
                          {isUpcoming ? (
                            <span className="px-1.5 py-0.5 rounded bg-sky-500 text-[10px] font-bold text-white tracking-wide flex items-center gap-1">
                              <Clock size={9} /> Sắp chiếu
                            </span>
                          ) : rating ? (
                            <span className="px-1.5 py-0.5 rounded bg-black/70 text-[#ffd34d] text-[11px] font-mono font-bold backdrop-blur-sm flex items-center gap-0.5">
                              <Star size={9} className="fill-[#ffb800] text-[#ffb800]" /> {rating}
                            </span>
                          ) : <span />}

                          {/* Trailer play button */}
                          {(movie.trailerYoutubeKey || movie.trailer_youtube_key) && (
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); setTrailerMovie(movie); }}
                              className="pointer-events-auto w-7 h-7 rounded-full bg-black/60 backdrop-blur-sm text-white hover:bg-[#ffb800] hover:text-black flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all duration-200"
                              title="Xem Trailer"
                            >
                              <Play size={11} className="ml-0.5 fill-current" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Info */}
                      <div className="p-3 flex flex-col gap-0.5">
                        <h3 className="text-xs font-semibold text-white group-hover:text-[#ffd34d] transition-colors line-clamp-1 leading-snug">
                          {movie.title}
                        </h3>
                        <div className="flex items-center justify-between text-[10px] text-slate-500">
                          <span className="truncate max-w-[70%]">{genres || 'Điện ảnh'}</span>
                          {year && <span className="text-slate-400">{year}</span>}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* Widescreen view */
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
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
                      className="group relative flex flex-col overflow-hidden rounded-xl border border-white/[0.06] bg-[#0d1117] hover:border-white/20 hover:-translate-y-1 hover:shadow-xl transition-all duration-300 cursor-pointer"
                    >
                      {/* Backdrop */}
                      <div className="relative aspect-[16/9] w-full overflow-hidden bg-black">
                        <img
                          src={backdrop}
                          alt={movie.title}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#0d1117] via-black/30 to-transparent" />

                        {/* Badges */}
                        <div className="absolute top-3 left-3 flex items-center gap-1.5">
                          {isUpcoming ? (
                            <span className="px-2 py-0.5 rounded bg-sky-500 text-[10px] font-bold text-white">Sắp chiếu</span>
                          ) : rating ? (
                            <span className="px-2 py-0.5 rounded bg-black/70 text-[#ffd34d] text-xs font-mono font-bold backdrop-blur-sm flex items-center gap-1">
                              <Star size={10} className="fill-[#ffb800] text-[#ffb800]" /> {rating}
                            </span>
                          ) : null}
                          {year && (
                            <span className="px-2 py-0.5 rounded bg-black/50 text-slate-300 text-xs font-mono">{year}</span>
                          )}
                        </div>

                        {/* Play button */}
                        {(movie.trailerYoutubeKey || movie.trailer_youtube_key) && (
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setTrailerMovie(movie); }}
                            className="absolute inset-0 m-auto w-11 h-11 rounded-full bg-[#ffb800] text-[#07090E] flex items-center justify-center opacity-0 group-hover:opacity-100 scale-75 group-hover:scale-100 transition-all duration-300 shadow-lg"
                            title="Phát Trailer"
                          >
                            <Play size={16} className="ml-0.5 fill-current" />
                          </button>
                        )}
                      </div>

                      {/* Info */}
                      <div className="p-4 flex flex-col gap-2 flex-1">
                        <div>
                          <h3 className="text-sm font-bold text-white group-hover:text-[#ffd34d] transition-colors line-clamp-1">
                            {movie.title}
                          </h3>
                          <p className="text-xs text-[#ffb800]/80 mt-0.5">
                            {movie.genresText || movie.genres || 'Điện ảnh'}
                          </p>
                          {movie.overview && (
                            <p className="text-xs text-slate-500 line-clamp-2 mt-1.5 leading-relaxed">
                              {movie.overview}
                            </p>
                          )}
                        </div>
                        <div className="pt-2.5 border-t border-white/[0.05] flex items-center justify-between text-xs text-slate-500">
                          <span>Đạo diễn: <strong className="text-slate-300">{movie.director || 'Đang cập nhật'}</strong></span>
                          <span className="text-[#ffb800] group-hover:translate-x-1 transition-transform font-medium">Chi tiết →</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Pagination */}
        {!loading && totalPages > 1 && (
          <nav className="flex flex-wrap items-center justify-center gap-1.5 pt-8 pb-12 font-mono text-xs">
            <button
              type="button"
              onClick={() => { setPage(0); updateUrlParams({ page: 0 }); }}
              disabled={page === 0}
              className="p-2 rounded-lg border border-white/[0.08] bg-white/[0.03] text-slate-400 hover:bg-white/[0.08] hover:text-white disabled:opacity-20 disabled:pointer-events-none transition cursor-pointer"
            >
              <ChevronsLeft size={15} />
            </button>
            <button
              type="button"
              onClick={() => { const p = Math.max(0, page - 1); setPage(p); updateUrlParams({ page: p }); }}
              disabled={page === 0}
              className="p-2 rounded-lg border border-white/[0.08] bg-white/[0.03] text-slate-400 hover:bg-white/[0.08] hover:text-white disabled:opacity-20 disabled:pointer-events-none transition cursor-pointer"
            >
              <ChevronLeft size={15} />
            </button>

            {pageNumbers[0] > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => { setPage(0); updateUrlParams({ page: 0 }); }}
                  className="px-3.5 py-2 rounded-lg border border-white/[0.08] bg-white/[0.03] text-slate-400 hover:bg-white/[0.08] hover:text-white transition cursor-pointer"
                >1</button>
                {pageNumbers[0] > 1 && <span className="px-1 text-slate-700">…</span>}
              </>
            )}

            {pageNumbers.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => { setPage(p); updateUrlParams({ page: p }); }}
                className={`px-3.5 py-2 rounded-lg font-semibold transition cursor-pointer ${page === p
                  ? 'bg-[#ffb800] text-[#07090E] border border-[#ffb800]'
                  : 'border border-white/[0.08] bg-white/[0.03] text-slate-400 hover:bg-white/[0.08] hover:text-white'
                  }`}
              >
                {p + 1}
              </button>
            ))}

            {pageNumbers[pageNumbers.length - 1] < totalPages - 1 && (
              <>
                {pageNumbers[pageNumbers.length - 1] < totalPages - 2 && (
                  <span className="px-1 text-slate-700">…</span>
                )}
                <button
                  type="button"
                  onClick={() => { setPage(totalPages - 1); updateUrlParams({ page: totalPages - 1 }); }}
                  className="px-3.5 py-2 rounded-lg border border-white/[0.08] bg-white/[0.03] text-slate-400 hover:bg-white/[0.08] hover:text-white transition cursor-pointer"
                >
                  {totalPages}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => { const n = Math.min(totalPages - 1, page + 1); setPage(n); updateUrlParams({ page: n }); }}
              disabled={page >= totalPages - 1}
              className="p-2 rounded-lg border border-white/[0.08] bg-white/[0.03] text-slate-400 hover:bg-white/[0.08] hover:text-white disabled:opacity-20 disabled:pointer-events-none transition cursor-pointer"
            >
              <ChevronRight size={15} />
            </button>
            <button
              type="button"
              onClick={() => { setPage(totalPages - 1); updateUrlParams({ page: totalPages - 1 }); }}
              disabled={page >= totalPages - 1}
              className="p-2 rounded-lg border border-white/[0.08] bg-white/[0.03] text-slate-400 hover:bg-white/[0.08] hover:text-white disabled:opacity-20 disabled:pointer-events-none transition cursor-pointer"
            >
              <ChevronsRight size={15} />
            </button>
          </nav>
        )}
      </main>

      {/* ── GENRE MODAL ── */}
      {isGenreDrawerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
          <div className="relative w-full max-w-lg rounded-2xl bg-[#0d1117] border border-white/10 shadow-2xl p-6 space-y-5 max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-white">Tất Cả Thể Loại</h3>
                <p className="text-xs text-slate-500 mt-0.5">Chọn thể loại để lọc phim</p>
              </div>
              <button
                type="button"
                onClick={() => setIsGenreDrawerOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-white hover:bg-white/5 transition cursor-pointer"
              >
                <X size={17} />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleGenreSelect('all')}
                className={`p-2.5 rounded-xl border text-left text-xs font-medium transition cursor-pointer ${selectedGenre === 'all'
                  ? 'bg-[#ffb800] text-[#07090E] border-[#ffb800] font-bold'
                  : 'bg-white/[0.03] border-white/[0.08] text-slate-300 hover:border-white/20 hover:text-white'
                  }`}
              >
                Tất cả thể loại
              </button>
              {allGenresList.map((g) => {
                const isSelected = selectedGenre.toLowerCase() === g.toLowerCase();
                const meta = GENRE_METADATA[g] || { label: g };
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => handleGenreSelect(g)}
                    className={`p-2.5 rounded-xl border text-left text-xs font-medium transition cursor-pointer ${isSelected
                      ? 'bg-[#ffb800] text-[#07090E] border-[#ffb800] font-bold'
                      : 'bg-white/[0.03] border-white/[0.08] text-slate-300 hover:border-white/20 hover:text-white'
                      }`}
                  >
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ── TRAILER MODAL ── */}
      {trailerMovie && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/85 backdrop-blur-xl">
          <div className="relative w-full max-w-4xl rounded-2xl bg-[#0d1117] border border-white/10 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between p-4 px-5 border-b border-white/[0.06]">
              <div className="flex items-center gap-2.5">
                <span className="px-2 py-0.5 rounded bg-[#ffb800] text-black text-[10px] font-black">TRAILER</span>
                <h3 className="text-sm font-bold text-white truncate max-w-lg">{trailerMovie.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setTrailerMovie(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-white hover:bg-white/5 transition cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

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
                <div className="w-full h-full flex flex-col items-center justify-center text-slate-500 gap-2">
                  <span className="text-4xl">🎬</span>
                  <p className="text-xs">Chưa có trailer cho phim này.</p>
                </div>
              )}
            </div>

            <div className="p-4 px-5 flex items-center justify-between border-t border-white/[0.06]">
              <span className="text-xs text-slate-500">
                {trailerMovie.genresText || trailerMovie.genres || 'Điện ảnh'}
              </span>
              <button
                type="button"
                onClick={() => { const mId = trailerMovie.id || trailerMovie.movie_id; setTrailerMovie(null); navigate(`/movie/${mId}`); }}
                className="px-4 py-1.5 rounded-lg bg-[#ffb800] text-black font-bold text-xs hover:brightness-105 transition cursor-pointer"
              >
                Xem chi tiết →
              </button>
            </div>
          </div>
        </div>
      )}

      <ChatBot onSelectMovie={handleSelectMovie} />

      <footer className="border-t border-white/[0.05] py-8 px-6 text-center">
        <p className="text-xs tracking-wider text-slate-700 uppercase font-mono">
          © 2026 MovieStream — All Rights Reserved
        </p>
      </footer>
    </div>
  );
}
