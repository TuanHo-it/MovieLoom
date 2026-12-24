import React, { useState, useEffect, useMemo, useRef } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import {
  Search, RotateCcw, ChevronLeft, ChevronRight,
  ChevronsLeft, ChevronsRight, Play, X,
  ArrowDownWideNarrow, ArrowUpWideNarrow, ChevronDown,
  LayoutGrid, StretchHorizontal, Star, Clock, Film
} from "lucide-react";
import { gsap } from "gsap";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import LiveSearchBox from "../components/LiveSearchBox";
import { MovieCardSkeleton, WidescreenCardSkeleton } from "../components/skeleton/MovieSkeletons";
import { getPosterUrl, getBackdropOrYoutubeThumbnail, parseGenres } from "../utils/movieHelper";
import { apiUrl } from "../config/api";
import { useTheme } from "../context/ThemeContext";


const GENRE_METADATA = {
  "all": { label: "Tất cả" },
  "Action": { label: "Hành Động" },
  "Adventure": { label: "Phiêu Lưu" },
  "Animation": { label: "Hoạt Hình" },
  "Comedy": { label: "Hài Hước" },
  "Crime": { label: "Tội Phạm" },
  "Documentary": { label: "Tài Liệu" },
  "Drama": { label: "Tâm Lý" },
  "Family": { label: "Gia Đình" },
  "Fantasy": { label: "Giả Tưởng" },
  "History": { label: "Lịch Sử" },
  "Horror": { label: "Kinh Dị" },
  "Music": { label: "Âm Nhạc" },
  "Mystery": { label: "Bí Ẩn" },
  "Romance": { label: "Lãng Mạn" },
  "Science Fiction": { label: "Khoa Học Viễn Tưởng" },
  "Thriller": { label: "Giật Gân" },
  "War": { label: "Chiến Tranh" },
  "Western": { label: "Miền Tây" }
};

const TOP_GENRES = [
  "all", "Action", "Science Fiction", "Animation",
  "Drama", "Adventure", "Comedy", "Horror", "Romance"
];

const SORT_OPTIONS = [
  { id: "relevance", label: "Độ Phù Hợp Nhất", searchOnly: true },
  { id: "popularity", label: "Độ Hot Nhất" },
  { id: "voteAverage", label: "Đánh Giá Cao Nhất" },
  { id: "releaseDate", label: "Mới Phát Hành" },
  { id: "title", label: "Tên Phim (A-Z)" }
];

// Kiem tra tuy chon giam hieu ung chuyen dong cua he thong
function useReducedMotion() {
  const [reduced, setReduced] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const handler = (e) => setReduced(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);
  return reduced;
}

export default function MoviesPage() {
  const { isDark } = useTheme();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const reducedMotion = useReducedMotion();

  const initialKeyword = searchParams.get("q") || searchParams.get("keyword") || "";
  const initialGenre = searchParams.get("genre") || "all";
  const initialStatus = searchParams.get("status") || "all";
  const initialSortBy = searchParams.get("sortBy") || (initialKeyword ? "relevance" : "popularity");
  const initialOrder = searchParams.get("order") || "desc";
  const initialPage = parseInt(searchParams.get("page") || "0", 10);
  const initialView = searchParams.get("view") || "grid";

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
  const gridRef = useRef(null);
  const orbRef = useRef(null);
  const headerRef = useRef(null);
  const pageSize = viewMode === "widescreen" ? 12 : 18;

  // Hieu ung parallax cho nen anh sang
  useEffect(() => {
    if (reducedMotion || !orbRef.current) return;
    const onScroll = () => gsap.set(orbRef.current, { y: window.scrollY * 0.35 });
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [reducedMotion]);

  // Hieu ung hien thi phan dau trang
  useEffect(() => {
    if (reducedMotion || !headerRef.current) return;
    gsap.fromTo(headerRef.current,
      { opacity: 0, y: -24 },
      { opacity: 1, y: 0, duration: 0.7, ease: "power3.out" }
    );
  }, [reducedMotion]);

  // Dong bo tham so URL vao state
  useEffect(() => {
    const qParam = searchParams.get("q") || searchParams.get("keyword") || "";
    const gParam = searchParams.get("genre") || "all";
    const sParam = searchParams.get("status") || "all";
    const sortParam = searchParams.get("sortBy") || (qParam ? "relevance" : "popularity");
    const orderParam = searchParams.get("order") || "desc";
    const pageParam = parseInt(searchParams.get("page") || "0", 10);
    const viewParam = searchParams.get("view") || "grid";
    setKeyword(qParam); setSearchInput(qParam); setSelectedGenre(gParam);
    setSelectedStatus(sParam); setSortBy(sortParam); setOrder(orderParam);
    setPage(isNaN(pageParam) ? 0 : pageParam); setViewMode(viewParam);
  }, [searchParams]);

  // Tu dong loc danh sach phim muot ma sau 320ms khi nguoi dung go tren trang Thu vien
  useEffect(() => {
    const trimmedInput = searchInput.trim();
    const trimmedKeyword = keyword.trim();
    if (trimmedInput === trimmedKeyword) return;

    const timer = setTimeout(() => {
      const nextSort = trimmedInput
        ? (sortBy === "popularity" && !searchParams.get("sortBy") ? "relevance" : sortBy)
        : (sortBy === "relevance" ? "popularity" : sortBy);
      setKeyword(trimmedInput);
      setSortBy(nextSort);
      setPage(0);
      updateUrlParams({
        q: trimmedInput,
        keyword: "",
        sortBy: nextSort === "popularity" && !trimmedInput ? "" : nextSort,
        page: 0
      });
    }, 320);

    return () => clearTimeout(timer);
  }, [searchInput]);

  // Dong menu sap xep khi bam ra ngoai
  useEffect(() => {
    const h = (e) => {
      if (sortDropdownRef.current && !sortDropdownRef.current.contains(e.target))
        setIsSortDropdownOpen(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  useEffect(() => {
    fetch(apiUrl("/api/v1/movies/genres"))
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (data) setGenresList(data); })
      .catch(err => console.error("Fetch genres error:", err));
  }, []);

  const updateUrlParams = (newParams) => {
    const params = new URLSearchParams(searchParams);
    Object.entries(newParams).forEach(([k, v]) => {
      if (!v || v === "" || (k === "genre" && v === "all") || (k === "status" && v === "all") || (k === "page" && v === 0) || (k === "view" && v === "grid"))
        params.delete(k);
      else params.set(k, v);
    });
    setSearchParams(params);
  };

  // Tai danh sach phim theo bo loc hien tai
  useEffect(() => {
    let live = true;
    setLoading(true); setError(null);
    const p = new URLSearchParams();
    if (keyword.trim()) p.append("keyword", keyword.trim());
    if (selectedGenre && selectedGenre !== "all") p.append("genre", selectedGenre);
    if (selectedStatus && selectedStatus !== "all") p.append("status", selectedStatus);
    p.append("sortBy", sortBy);
    p.append("order", order);
    p.append("page", page.toString());
    p.append("size", pageSize.toString());

    fetch(apiUrl(`/api/v1/movies?${p.toString()}`))
      .then(r => { if (!r.ok) throw new Error("Không thể kết nối đến máy chủ phim."); return r.json(); })
      .then(data => {
        if (live) {
          setMovies(data.content || []);
          setTotalPages(data.totalPages || 0);
          setTotalElements(data.totalElements || 0);
        }
      })
      .catch(err => { if (live) setError(err.message); })
      .finally(() => { if (live) setLoading(false); });

    window.scrollTo({ top: 0, behavior: "smooth" });
    return () => { live = false; };
  }, [keyword, selectedGenre, selectedStatus, sortBy, order, page, pageSize]);

  const handleSearchValueSubmit = (cleanTerm) => {
    const trimmed = (cleanTerm || "").trim();
    const nextSort = trimmed ? "relevance" : (sortBy === "relevance" ? "popularity" : sortBy);
    setSearchInput(trimmed);
    setKeyword(trimmed);
    setSortBy(nextSort);
    setPage(0);
    updateUrlParams({ q: trimmed, keyword: "", sortBy: trimmed ? "relevance" : "", page: 0 });
  };
  const handleClearSearch = () => {
    const nextSort = sortBy === "relevance" ? "popularity" : sortBy;
    setSearchInput("");
    setKeyword("");
    setSortBy(nextSort);
    setPage(0);
    updateUrlParams({ q: "", keyword: "", sortBy: nextSort === "popularity" ? "" : nextSort, page: 0 });
  };
  const handleGenreSelect = (g) => { setSelectedGenre(g); setIsGenreDrawerOpen(false); setPage(0); updateUrlParams({ genre: g, page: 0 }); };
  const handleStatusSelect = (s) => { setSelectedStatus(s); setPage(0); updateUrlParams({ status: s, page: 0 }); };
  const handleSortSelect = (id) => { setSortBy(id); setIsSortDropdownOpen(false); setPage(0); updateUrlParams({ sortBy: id, page: 0 }); };
  const handleToggleOrder = () => { const n = order === "asc" ? "desc" : "asc"; setOrder(n); setPage(0); updateUrlParams({ order: n, page: 0 }); };
  const handleToggleView = (m) => { setViewMode(m); setPage(0); updateUrlParams({ view: m, page: 0 }); };
  const handleResetAll = () => { setSearchInput(""); setKeyword(""); setSelectedGenre("all"); setSelectedStatus("all"); setSortBy("popularity"); setOrder("desc"); setPage(0); setSearchParams({}); };
  const handleSelectMovie = (movie) => { const id = movie.id || movie.movie_id; if (id) navigate(`/movie/${id}`); };

  const allGenresList = genresList.length > 0 ? genresList : Object.keys(GENRE_METADATA).filter(k => k !== "all");
  const visibleSortOptions = SORT_OPTIONS.filter(opt => !opt.searchOnly || Boolean(keyword.trim()));
  const activeSort = visibleSortOptions.find(s => s.id === sortBy) || SORT_OPTIONS[1];

  const pageNumbers = useMemo(() => {
    const pages = []; const maxVisible = 5;
    let start = Math.max(0, page - 2);
    let end = Math.min(totalPages - 1, start + maxVisible - 1);
    if (end - start < maxVisible - 1) start = Math.max(0, end - maxVisible + 1);
    for (let i = start; i <= end; i++) pages.push(i);
    return pages;
  }, [page, totalPages]);

  const hasActiveFilters = Boolean(
    keyword || selectedGenre !== "all" || selectedStatus !== "all" ||
    (sortBy !== "popularity" && !(keyword && sortBy === "relevance")) || order !== "desc" || page !== 0
  );

  const pageBgStyle = isDark
    ? {
        background: [
          "radial-gradient(ellipse 180% 50% at 50% -8%, hsl(265,45%,14%) 0%, transparent 65%)",
          "radial-gradient(ellipse 70% 55% at -8% 50%, hsl(240,40%,10%) 0%, transparent 60%)",
          "radial-gradient(ellipse 65% 45% at 108% 95%, hsl(32,50%,10%) 0%, transparent 60%)",
          "linear-gradient(180deg, hsl(226,28%,7%) 0%, hsl(223,24%,6%) 60%, hsl(220,20%,5%) 100%)",
        ].join(","),
        backgroundAttachment: "fixed",
      }
    : {
        background: [
          "radial-gradient(ellipse 160% 45% at 50% -10%, rgba(255,184,0,0.12) 0%, transparent 65%)",
          "radial-gradient(ellipse 70% 55% at 105% 95%, rgba(217,119,6,0.07) 0%, transparent 60%)",
          "linear-gradient(180deg, #f8f8f5 0%, #f4f4ef 100%)",
        ].join(","),
        backgroundAttachment: "fixed",
      };

  return (
    <div
      className="noise-bg min-h-screen flex flex-col text-ink-primary font-sans selection:bg-[#ffb800] selection:text-[#07090E] overflow-x-hidden"
      style={pageBgStyle}
    >
      <Navbar />

      {/* Phan dau trang va tim kiem */}
      <section
        ref={headerRef}
        className="relative z-40 border-b border-line-subtle pt-10 pb-8 px-4 sm:px-8 lg:px-12"
        style={{ opacity: reducedMotion ? 1 : 0 }}
      >
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div ref={orbRef} className="absolute -top-32 left-1/2 -translate-x-1/2 w-[700px] h-[260px] rounded-full"
            style={{ background: "radial-gradient(ellipse at center, hsla(43,100%,50%,0.13) 0%, transparent 70%)", filter: "blur(60px)", willChange: "transform" }}
          />
          <div className="absolute top-0 right-[-10%] w-[400px] h-[200px] rounded-full"
            style={{ background: "radial-gradient(ellipse at center, hsla(210,80%,55%,0.07) 0%, transparent 70%)", filter: "blur(48px)" }}
          />
        </div>

        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-end justify-between gap-6 relative z-10">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Film size={18} className="text-brand-text" />
              <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-ink-muted">MovieLoom</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-ink-primary">
              Thư Viện Phim
              <span className="ml-3 text-sm font-mono font-normal text-ink-muted border border-line-subtle bg-surface-subtle backdrop-blur-sm px-2.5 py-1 rounded-full align-middle">
                {totalElements.toLocaleString()} phim
              </span>
            </h1>

          </div>

          {/* Thanh tim kiem kem goi y truc tiep */}
          <div className="w-full md:w-80 lg:w-96 shrink-0">
            <LiveSearchBox
              value={searchInput}
              onChange={setSearchInput}
              onSubmitSearch={handleSearchValueSubmit}
              onClearSearch={handleClearSearch}
              placeholder="Tìm phim, đạo diễn, diễn viên, thể loại..."
              variant="catalog"
            />
          </div>
        </div>
      </section>

      {/* Thanh loc va sap xep */}
      <section
        className="sticky top-16 z-30 border-b border-line-subtle py-3 px-4 sm:px-8 lg:px-12 backdrop-blur-xl shadow-sm dark:shadow-black/30"
        style={{ backgroundColor: "var(--bg-header)" }}
      >
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-3">

          <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-1 p-1 rounded-lg shrink-0 bg-surface-subtle border border-line-subtle">
              {[{ id: "all", label: "Tất cả" }, { id: "released", label: "Đang chiếu" }, { id: "upcoming", label: "Sắp chiếu" }].map((s) => (
                <button key={s.id} type="button" onClick={() => handleStatusSelect(s.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition ${
                    selectedStatus === s.id
                      ? "bg-[#ffb800] text-[#07090E]"
                      : "text-ink-muted hover:text-ink-primary"
                  }`}
                >{s.label}</button>
              ))}
            </div>

            <div className="h-4 w-px bg-line-subtle shrink-0 hidden sm:block" />

            <div className="flex items-center gap-1.5">
              {TOP_GENRES.map((gKey) => {
                const isSel = selectedGenre.toLowerCase() === gKey.toLowerCase();
                const meta = GENRE_METADATA[gKey] || { label: gKey };
                return (
                  <button key={gKey} type="button" onClick={() => handleGenreSelect(gKey)}
                    className={`px-3 py-1.5 rounded-lg text-xs cursor-pointer whitespace-nowrap transition border ${
                      isSel
                        ? "bg-surface-subtle-hover text-ink-primary border-line-strong font-semibold"
                        : "bg-transparent text-ink-muted border-transparent hover:text-ink-primary hover:bg-surface-subtle font-normal"
                    }`}
                  >{meta.label}</button>
                );
              })}
              <button type="button" onClick={() => setIsGenreDrawerOpen(true)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-brand-text border border-brand-border hover:bg-brand-soft cursor-pointer whitespace-nowrap transition"
              >+ Khác</button>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 justify-between lg:justify-end">
            <div className="relative" ref={sortDropdownRef}>
              <button type="button" onClick={() => setIsSortDropdownOpen(!isSortDropdownOpen)}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium text-ink-secondary hover:text-ink-primary bg-surface-subtle border border-line-subtle hover:border-line-strong cursor-pointer transition"
              >
                <span className="text-ink-muted hidden sm:inline">Xếp theo:</span>
                <span>{activeSort.label}</span>
                <ChevronDown size={13} className="text-ink-muted" style={{ transform: isSortDropdownOpen ? "rotate(180deg)" : "rotate(0)", transition: "transform 0.3s ease-out" }} />
              </button>
              {isSortDropdownOpen && (
                <div className="absolute right-0 mt-1.5 w-48 rounded-xl p-1 z-50 bg-surface-elevated border border-line-strong shadow-2xl">
                  {visibleSortOptions.map((opt) => (
                    <button key={opt.id} type="button" onClick={() => handleSortSelect(opt.id)}
                      className={`w-full text-left px-3 py-2 rounded-lg text-xs cursor-pointer transition ${
                        sortBy === opt.id
                          ? "bg-brand-soft text-brand-text font-semibold"
                          : "text-ink-muted hover:text-ink-primary hover:bg-surface-subtle font-medium"
                      }`}
                    >{opt.label}</button>
                  ))}
                </div>
              )}
            </div>

            <button type="button" onClick={handleToggleOrder}
              className="p-1.5 rounded-lg text-ink-muted hover:text-ink-primary bg-surface-subtle border border-line-subtle hover:border-line-strong cursor-pointer transition"
              title={order === "desc" ? "Giảm dần" : "Tăng dần"}
            >
              {order === "desc" ? <ArrowDownWideNarrow size={14} /> : <ArrowUpWideNarrow size={14} />}
            </button>

            <div className="flex items-center gap-0.5 p-1 rounded-lg bg-surface-subtle border border-line-subtle">
              {[{ mode: "grid", Icon: LayoutGrid, title: "Dạng lưới" }, { mode: "widescreen", Icon: StretchHorizontal, title: "Dạng toàn cảnh" }].map(({ mode, Icon, title }) => (
                <button key={mode} type="button" onClick={() => handleToggleView(mode)} title={title}
                  className={`p-1.5 rounded-md cursor-pointer transition ${
                    viewMode === mode
                      ? "bg-[#ffb800] text-[#07090E]"
                      : "text-ink-muted hover:text-ink-primary"
                  }`}
                ><Icon size={14} /></button>
              ))}
            </div>
          </div>
        </div>

        {hasActiveFilters && (
          <div className="max-w-7xl mx-auto mt-2.5 pt-2 border-t border-line-subtle flex flex-wrap items-center gap-2 text-xs">
            <span className="text-ink-muted uppercase tracking-wider text-[10px] font-mono">Lọc:</span>
            {keyword && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-brand-text bg-brand-soft border border-brand-border text-xs">
                &ldquo;{keyword}&rdquo;
                <button type="button" onClick={handleClearSearch} className="hover:text-ink-primary cursor-pointer"><X size={11} /></button>
              </span>
            )}
            {selectedGenre !== "all" && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-ink-secondary bg-surface-subtle border border-line-subtle text-xs">
                {GENRE_METADATA[selectedGenre]?.label || selectedGenre}
                <button type="button" onClick={() => handleGenreSelect("all")} className="hover:text-ink-primary cursor-pointer"><X size={11} /></button>
              </span>
            )}
            {selectedStatus !== "all" && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-ink-secondary bg-surface-subtle border border-line-subtle text-xs">
                {selectedStatus === "upcoming" ? "Sắp chiếu" : "Đang chiếu"}
                <button type="button" onClick={() => handleStatusSelect("all")} className="hover:text-ink-primary cursor-pointer"><X size={11} /></button>
              </span>
            )}
            <button type="button" onClick={handleResetAll} className="ml-auto flex items-center gap-1 text-[11px] text-ink-muted hover:text-rose-500 cursor-pointer transition-colors">
              <RotateCcw size={11} /> Đặt lại
            </button>
          </div>
        )}
      </section>

      {/* Danh sach phim */}
      <main className="w-full flex-1 max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 py-8">
        {loading ? (
          viewMode === "grid"
            ? <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">{Array.from({ length: pageSize }).map((_, i) => <MovieCardSkeleton key={i} />)}</div>
            : <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">{Array.from({ length: 6 }).map((_, i) => <WidescreenCardSkeleton key={i} />)}</div>
        ) : error ? (
          <div className="rounded-2xl p-12 text-center text-red-600 dark:text-red-300 max-w-md mx-auto bg-red-500/5 border border-red-500/20 shadow-xl">
            <p className="font-bold text-lg">Lỗi tải dữ liệu</p>
            <p className="text-xs opacity-80 mt-2">{error}</p>
            <button type="button" onClick={() => window.location.reload()} className="mt-5 px-5 py-2 rounded-lg bg-red-500 text-white font-bold text-xs cursor-pointer transition">Thử lại</button>
          </div>
        ) : movies.length === 0 ? (
          <div className="min-h-96 rounded-2xl flex flex-col items-center justify-center text-center p-10 space-y-4 border border-dashed border-line-strong bg-surface-elevated/50">
            <p className="text-5xl">🎬</p>
            <div>
              <h3 className="text-lg font-bold text-ink-primary">Không tìm thấy phim phù hợp</h3>
              <p className="text-sm text-ink-muted mt-1 max-w-md mx-auto">Hãy thử từ khóa khác hoặc xóa bộ lọc đang áp dụng.</p>
            </div>
            <button type="button" onClick={handleResetAll} className="px-5 py-2 rounded-lg bg-[#ffb800] text-[#07090E] font-bold text-xs cursor-pointer transition">Xem tất cả phim</button>
          </div>
        ) : (
          <div ref={gridRef}>
            {viewMode === "grid" ? (
              /* Hien thi dang luoi poster */
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
                {movies.map((movie, index) => {
                  const poster = getPosterUrl(movie.posterPath || movie.poster_path, "w342");
                  const rawDate = movie.releaseDate || movie.release_date;
                  const isUpcoming = (movie.status || "").toLowerCase() === "upcoming" || Boolean(rawDate && new Date(rawDate) > new Date());
                  const voteAvg = movie.voteAverage ?? movie.vote_average;
                  const rating = voteAvg && Number(voteAvg) > 0 ? Number(voteAvg).toFixed(1) : null;
                  const year = rawDate ? String(rawDate).substring(0, 4) : "";
                  const genres = parseGenres(movie.genresText || movie.genres).slice(0, 2).join(" • ");
                  return (
                    <div key={movie.id} onClick={() => handleSelectMovie(movie)}
                      className="movie-card group relative flex flex-col overflow-hidden rounded-xl cursor-pointer bg-surface-elevated border border-line-subtle shadow-sm hover:-translate-y-1.5 hover:scale-[1.01] hover:border-brand-border hover:shadow-xl transition-all duration-300"
                      style={{
                        animation: reducedMotion
                          ? "none"
                          : `cardIn 0.45s cubic-bezier(0.16,1,0.3,1) ${index * 0.055}s both`,
                      }}
                    >
                      <div className="relative aspect-[2/3] w-full overflow-hidden bg-black/60">
                        <img src={poster} alt={movie.title} loading="lazy"
                          onError={(e) => { e.target.src = "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?q=80&w=342&auto=format&fit=crop"; }}
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent dark:from-[#0d1117]" />
                        <div className="absolute top-2 left-2 right-2 flex items-center justify-between pointer-events-none">
                          {isUpcoming ? (
                            <span className="px-1.5 py-0.5 rounded bg-sky-500 text-[10px] font-bold text-white flex items-center gap-1"><Clock size={9} /> Sắp chiếu</span>
                          ) : rating ? (
                            <span className="px-1.5 py-0.5 rounded text-[#ffd34d] text-[11px] font-mono font-bold flex items-center gap-0.5 bg-black/75 backdrop-blur-sm">
                              <Star size={9} className="fill-[#ffb800] text-[#ffb800]" /> {rating}
                            </span>
                          ) : <span />}
                          {(movie.trailerYoutubeKey || movie.trailer_youtube_key) && (
                            <button type="button" onClick={(e) => { e.stopPropagation(); setTrailerMovie(movie); }}
                              className="pointer-events-auto w-7 h-7 rounded-full bg-black/65 hover:bg-[#ffb800] text-white hover:text-[#07090E] flex items-center justify-center opacity-0 group-hover:opacity-100 backdrop-blur-sm transition"
                              title="Xem Trailer"
                            ><Play size={11} className="ml-0.5 fill-current" /></button>
                          )}
                        </div>
                      </div>
                      <div className="p-3 flex flex-col gap-0.5">
                        <h3 className="text-xs font-semibold text-ink-primary group-hover:text-brand-text line-clamp-1 leading-snug transition-colors">{movie.title}</h3>
                        <div className="flex items-center justify-between text-[10px] text-ink-muted">
                          <span className="truncate max-w-[70%]">{genres || "Điện ảnh"}</span>
                          {year && <span className="text-ink-secondary">{year}</span>}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* Hien thi dang toan canh */
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {movies.map((movie, index) => {
                  const backdrop = getBackdropOrYoutubeThumbnail(movie);
                  const rawDate = movie.releaseDate || movie.release_date;
                  const isUpcoming = (movie.status || "").toLowerCase() === "upcoming" || Boolean(rawDate && new Date(rawDate) > new Date());
                  const voteAvg = movie.voteAverage ?? movie.vote_average;
                  const rating = voteAvg && Number(voteAvg) > 0 ? Number(voteAvg).toFixed(1) : null;
                  const year = rawDate ? String(rawDate).substring(0, 4) : "";
                  const wideGenres = parseGenres(movie.genresText || movie.genres).join(" • ") || "Điện ảnh";
                  return (
                    <div key={movie.id} onClick={() => handleSelectMovie(movie)}
                      className="movie-card group relative flex flex-col overflow-hidden rounded-xl cursor-pointer bg-surface-elevated border border-line-subtle shadow-sm hover:-translate-y-1.5 hover:border-brand-border hover:shadow-xl transition-all duration-300"
                      style={{
                        animation: reducedMotion
                          ? "none"
                          : `cardIn 0.45s cubic-bezier(0.16,1,0.3,1) ${index * 0.07}s both`,
                      }}
                    >
                      <div className="relative aspect-[16/9] w-full overflow-hidden bg-black">
                        <img src={backdrop} alt={movie.title} loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                        <div className="absolute top-3 left-3 flex items-center gap-1.5">
                          {isUpcoming ? (
                            <span className="px-2 py-0.5 rounded bg-sky-500 text-[10px] font-bold text-white">Sắp chiếu</span>
                          ) : rating ? (
                            <span className="px-2 py-0.5 rounded text-[#ffd34d] text-xs font-mono font-bold flex items-center gap-1 bg-black/75 backdrop-blur-sm">
                              <Star size={10} className="fill-[#ffb800] text-[#ffb800]" /> {rating}
                            </span>
                          ) : null}
                          {year && <span className="px-2 py-0.5 rounded text-slate-200 text-xs font-mono bg-black/55">{year}</span>}
                        </div>
                        {(movie.trailerYoutubeKey || movie.trailer_youtube_key) && (
                          <button type="button" onClick={(e) => { e.stopPropagation(); setTrailerMovie(movie); }}
                            className="absolute inset-0 m-auto w-11 h-11 rounded-full bg-[#ffb800] text-[#07090E] flex items-center justify-center opacity-0 group-hover:opacity-100 scale-75 group-hover:scale-100 hover:scale-110 shadow-lg transition-all duration-300"
                            title="Phát Trailer"
                          ><Play size={16} className="ml-0.5 fill-current" /></button>
                        )}
                      </div>
                      <div className="p-4 flex flex-col gap-2 flex-1">
                        <div>
                          <h3 className="text-sm font-bold text-ink-primary group-hover:text-brand-text line-clamp-1 transition-colors">{movie.title}</h3>
                          <p className="text-xs text-brand-text mt-0.5">{wideGenres}</p>
                          {movie.overview && <p className="text-xs text-ink-muted line-clamp-2 mt-1.5 leading-relaxed">{movie.overview}</p>}
                        </div>
                        <div className="pt-2.5 flex items-center justify-between text-xs text-ink-muted border-t border-line-subtle">
                          <span>Đạo diễn: <strong className="text-ink-secondary">{movie.director || "Đang cập nhật"}</strong></span>
                          <span className="text-brand-text font-medium group-hover:translate-x-1 transition-transform">Chi tiết →</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Phan trang */}
        {!loading && totalPages > 1 && (
          <nav className="flex flex-wrap items-center justify-center gap-1.5 pt-8 pb-12 font-mono text-xs">
            {[
              { onClick: () => { setPage(0); updateUrlParams({ page: 0 }); }, disabled: page === 0, icon: <ChevronsLeft size={15} /> },
              { onClick: () => { const p = Math.max(0, page - 1); setPage(p); updateUrlParams({ page: p }); }, disabled: page === 0, icon: <ChevronLeft size={15} /> },
            ].map((btn, i) => (
              <button key={i} type="button" onClick={btn.onClick} disabled={btn.disabled}
                className="p-2 rounded-lg text-ink-muted hover:text-ink-primary bg-surface-subtle hover:bg-surface-subtle-hover border border-line-subtle disabled:opacity-25 disabled:pointer-events-none cursor-pointer transition"
              >{btn.icon}</button>
            ))}

            {pageNumbers[0] > 0 && (
              <>
                <button type="button" onClick={() => { setPage(0); updateUrlParams({ page: 0 }); }}
                  className="px-3.5 py-2 rounded-lg text-ink-muted hover:text-ink-primary bg-surface-subtle hover:bg-surface-subtle-hover border border-line-subtle cursor-pointer transition"
                >1</button>
                {pageNumbers[0] > 1 && <span className="px-1 text-ink-muted">…</span>}
              </>
            )}

            {pageNumbers.map((p) => (
              <button key={p} type="button" onClick={() => { setPage(p); updateUrlParams({ page: p }); }}
                className={`px-3.5 py-2 rounded-lg font-semibold cursor-pointer transition border ${
                  page === p
                    ? "bg-[#ffb800] border-[#ffb800] text-[#07090E] shadow-md shadow-[#ffb800]/25"
                    : "bg-surface-subtle border-line-subtle text-ink-muted hover:bg-surface-subtle-hover hover:text-ink-primary"
                }`}
              >{p + 1}</button>
            ))}

            {pageNumbers[pageNumbers.length - 1] < totalPages - 1 && (
              <>
                {pageNumbers[pageNumbers.length - 1] < totalPages - 2 && <span className="px-1 text-ink-muted">…</span>}
                <button type="button" onClick={() => { setPage(totalPages - 1); updateUrlParams({ page: totalPages - 1 }); }}
                  className="px-3.5 py-2 rounded-lg text-ink-muted hover:text-ink-primary bg-surface-subtle hover:bg-surface-subtle-hover border border-line-subtle cursor-pointer transition"
                >{totalPages}</button>
              </>
            )}

            {[
              { onClick: () => { const n = Math.min(totalPages - 1, page + 1); setPage(n); updateUrlParams({ page: n }); }, disabled: page >= totalPages - 1, icon: <ChevronRight size={15} /> },
              { onClick: () => { setPage(totalPages - 1); updateUrlParams({ page: totalPages - 1 }); }, disabled: page >= totalPages - 1, icon: <ChevronsRight size={15} /> },
            ].map((btn, i) => (
              <button key={i} type="button" onClick={btn.onClick} disabled={btn.disabled}
                className="p-2 rounded-lg text-ink-muted hover:text-ink-primary bg-surface-subtle hover:bg-surface-subtle-hover border border-line-subtle disabled:opacity-25 disabled:pointer-events-none cursor-pointer transition"
              >{btn.icon}</button>
            ))}
          </nav>
        )}
      </main>

      {/* Hop thoai chon the loai */}
      {isGenreDrawerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-md"
          onClick={() => setIsGenreDrawerOpen(false)}
        >
          <div className="relative w-full max-w-lg rounded-2xl p-6 space-y-5 max-h-[80vh] overflow-y-auto bg-surface-elevated border border-line-strong shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-ink-primary">Tất Cả Thể Loại</h3>
                <p className="text-xs text-ink-muted mt-0.5">Chọn thể loại để lọc phim</p>
              </div>
              <button type="button" onClick={() => setIsGenreDrawerOpen(false)} className="p-1.5 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-surface-subtle cursor-pointer transition">
                <X size={17} />
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {[{ key: "all", label: "Tất cả thể loại" }, ...allGenresList.map(g => ({ key: g, label: (GENRE_METADATA[g] || { label: g }).label }))].map(({ key, label }) => {
                const isSel = selectedGenre.toLowerCase() === key.toLowerCase();
                return (
                  <button key={key} type="button" onClick={() => handleGenreSelect(key)}
                    className={`p-2.5 rounded-xl text-left text-xs cursor-pointer transition border ${
                      isSel
                        ? "bg-[#ffb800] border-[#ffb800] text-[#07090E] font-bold"
                        : "bg-surface-subtle border-line-subtle text-ink-secondary hover:border-line-strong hover:text-ink-primary font-medium"
                    }`}
                  >{label}</button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Hop thoai xem trailer */}
      {trailerMovie && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/80 backdrop-blur-xl"
          onClick={() => setTrailerMovie(null)}
        >
          <div className="relative w-full max-w-4xl rounded-2xl overflow-hidden bg-surface-elevated border border-line-strong shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 px-5 border-b border-line-subtle">
              <div className="flex items-center gap-2.5">
                <span className="px-2 py-0.5 rounded bg-[#ffb800] text-black text-[10px] font-black">TRAILER</span>
                <h3 className="text-sm font-bold text-ink-primary truncate max-w-lg">{trailerMovie.title}</h3>
              </div>
              <button type="button" onClick={() => setTrailerMovie(null)} className="p-1.5 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-surface-subtle cursor-pointer transition">
                <X size={18} />
              </button>
            </div>

            <div className="relative aspect-[16/9] w-full bg-black">
              {(trailerMovie.trailerYoutubeKey || trailerMovie.trailer_youtube_key) ? (
                <iframe
                  src={`https://www.youtube-nocookie.com/embed/${trailerMovie.trailerYoutubeKey || trailerMovie.trailer_youtube_key}?autoplay=1&rel=0`}
                  title={trailerMovie.title}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen className="w-full h-full border-0"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 gap-2">
                  <span className="text-4xl">🎬</span>
                  <p className="text-xs">Chưa có trailer cho phim này.</p>
                </div>
              )}
            </div>

            <div className="p-4 px-5 flex items-center justify-between border-t border-line-subtle">
              <span className="text-xs text-ink-muted">{trailerMovie.genresText || trailerMovie.genres || "Điện ảnh"}</span>
              <button type="button"
                onClick={() => { const mId = trailerMovie.id || trailerMovie.movie_id; setTrailerMovie(null); navigate(`/movie/${mId}`); }}
                className="px-4 py-1.5 rounded-lg bg-[#ffb800] hover:bg-[#ffd34d] text-black font-bold text-xs cursor-pointer transition"
              >Xem chi tiết →</button>
            </div>
          </div>
        </div>
      )}

      <Footer />
    </div>
  );
}
