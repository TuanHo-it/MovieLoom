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
import ChatBot from "../components/ChatBot";
import { MovieCardSkeleton, WidescreenCardSkeleton } from "../components/skeleton/MovieSkeletons";
import { getPosterUrl, getBackdropOrYoutubeThumbnail, parseGenres } from "../utils/movieHelper";
import { apiUrl } from "../config/api";


/* ─────────── Constants ─────────── */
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
  { id: "popularity", label: "Độ Hot Nhất" },
  { id: "voteAverage", label: "Đánh Giá Cao Nhất" },
  { id: "releaseDate", label: "Mới Phát Hành" },
  { id: "title", label: "Tên Phim (A-Z)" }
];

/* ─────────── Accessibility hook ─────────── */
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

/* ─────────── Shared style objects ─────────── */
// Cards start at opacity:0 via CSS animation fill-mode:both — no JS frame gap
const CARD_BASE = {
  background: "rgba(13,17,23,0.88)",
  border: "1px solid rgba(255,255,255,0.06)",
  boxShadow: "0 4px 16px rgba(0,0,0,0.30), 0 20px 40px rgba(0,0,0,0.05)",
  transition: "transform 0.35s ease-out, box-shadow 0.35s ease-out, border-color 0.35s ease-out",
  willChange: "transform",
};
const WIDE_BASE = {
  ...CARD_BASE,
  boxShadow: "0 8px 24px rgba(0,0,0,0.25), 0 20px 40px rgba(0,0,0,0.05)",
};
const BTN_GHOST = {
  background: "rgba(255,255,255,0.03)",
  border: "1px solid rgba(255,255,255,0.08)",
  transition: "all 0.3s ease-out",
};
const GLASS_PANEL = {
  background: "rgba(13,17,23,0.94)",
  backdropFilter: "blur(24px)",
  WebkitBackdropFilter: "blur(24px)",
  border: "1px solid rgba(255,255,255,0.10)",
  boxShadow: "0 32px 64px rgba(0,0,0,0.65)",
};

/* ─────────── Component ─────────── */
export default function MoviesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const reducedMotion = useReducedMotion();

  const initialKeyword = searchParams.get("q") || searchParams.get("keyword") || "";
  const initialGenre = searchParams.get("genre") || "all";
  const initialStatus = searchParams.get("status") || "all";
  const initialSortBy = searchParams.get("sortBy") || "popularity";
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

  /* ── Parallax orb (transform only — no expensive props) ── */
  useEffect(() => {
    if (reducedMotion || !orbRef.current) return;
    const onScroll = () => gsap.set(orbRef.current, { y: window.scrollY * 0.35 });
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [reducedMotion]);

  /* ── Header entrance ── */
  useEffect(() => {
    if (reducedMotion || !headerRef.current) return;
    gsap.fromTo(headerRef.current,
      { opacity: 0, y: -24 },
      { opacity: 1, y: 0, duration: 0.7, ease: "power3.out" }
    );
  }, [reducedMotion]);

  // NOTE: stagger is handled via CSS animationDelay per card — no GSAP needed here.

  /* ── Sync URL → state ── */
  useEffect(() => {
    const qParam = searchParams.get("q") || searchParams.get("keyword") || "";
    const gParam = searchParams.get("genre") || "all";
    const sParam = searchParams.get("status") || "all";
    const sortParam = searchParams.get("sortBy") || "popularity";
    const orderParam = searchParams.get("order") || "desc";
    const pageParam = parseInt(searchParams.get("page") || "0", 10);
    const viewParam = searchParams.get("view") || "grid";
    setKeyword(qParam); setSearchInput(qParam); setSelectedGenre(gParam);
    setSelectedStatus(sParam); setSortBy(sortParam); setOrder(orderParam);
    setPage(isNaN(pageParam) ? 0 : pageParam); setViewMode(viewParam);
  }, [searchParams]);

  /* ── Close dropdown on outside click ── */
  useEffect(() => {
    const h = (e) => {
      if (sortDropdownRef.current && !sortDropdownRef.current.contains(e.target))
        setIsSortDropdownOpen(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  /* ── Fetch genres ── */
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

  /* ── Fetch movies ── */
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

  /* ── Handlers ── */
  const handleSearchSubmit = (e) => { e.preventDefault(); setKeyword(searchInput); setPage(0); updateUrlParams({ q: searchInput.trim(), page: 0 }); };
  const handleClearSearch = () => { setSearchInput(""); setKeyword(""); setPage(0); updateUrlParams({ q: "", page: 0 }); };
  const handleGenreSelect = (g) => { setSelectedGenre(g); setIsGenreDrawerOpen(false); setPage(0); updateUrlParams({ genre: g, page: 0 }); };
  const handleStatusSelect = (s) => { setSelectedStatus(s); setPage(0); updateUrlParams({ status: s, page: 0 }); };
  const handleSortSelect = (id) => { setSortBy(id); setIsSortDropdownOpen(false); setPage(0); updateUrlParams({ sortBy: id, page: 0 }); };
  const handleToggleOrder = () => { const n = order === "asc" ? "desc" : "asc"; setOrder(n); setPage(0); updateUrlParams({ order: n, page: 0 }); };
  const handleToggleView = (m) => { setViewMode(m); setPage(0); updateUrlParams({ view: m, page: 0 }); };
  const handleResetAll = () => { setSearchInput(""); setKeyword(""); setSelectedGenre("all"); setSelectedStatus("all"); setSortBy("popularity"); setOrder("desc"); setPage(0); setSearchParams({}); };
  const handleSelectMovie = (movie) => { const id = movie.id || movie.movie_id; if (id) navigate(`/movie/${id}`); };

  const allGenresList = genresList.length > 0 ? genresList : Object.keys(GENRE_METADATA).filter(k => k !== "all");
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
    keyword || selectedGenre !== "all" || selectedStatus !== "all" ||
    sortBy !== "popularity" || order !== "desc" || page !== 0
  );

  /* ── Card hover helpers — only transition transform & shadow, never filter ── */
  const cardIn = (e) => {
    if (reducedMotion) return;
    e.currentTarget.style.transform = "translateY(-8px) scale(1.02)";
    e.currentTarget.style.boxShadow = "0 24px 48px rgba(0,0,0,0.52), 0 0 0 1px rgba(255,255,255,0.14)";
    e.currentTarget.style.borderColor = "rgba(255,255,255,0.18)";
  };
  const cardOut = (e) => {
    e.currentTarget.style.transform = "translateY(0) scale(1)";
    e.currentTarget.style.boxShadow = CARD_BASE.boxShadow;
    e.currentTarget.style.borderColor = "rgba(255,255,255,0.06)";
  };
  const wideIn = (e) => {
    if (reducedMotion) return;
    e.currentTarget.style.transform = "translateY(-6px)";
    e.currentTarget.style.boxShadow = "0 28px 56px rgba(0,0,0,0.56), 0 0 0 1px rgba(255,255,255,0.12)";
    e.currentTarget.style.borderColor = "rgba(255,255,255,0.16)";
  };
  const wideOut = (e) => {
    e.currentTarget.style.transform = "translateY(0)";
    e.currentTarget.style.boxShadow = WIDE_BASE.boxShadow;
    e.currentTarget.style.borderColor = "rgba(255,255,255,0.06)";
  };
  const btnIn = (e) => { e.currentTarget.style.background = "rgba(255,255,255,0.08)"; e.currentTarget.style.color = "white"; };
  const btnOut = (e) => { e.currentTarget.style.background = "rgba(255,255,255,0.03)"; e.currentTarget.style.color = "rgba(148,163,184,1)"; };

  /* ─────────────────── JSX ─────────────────── */
  return (
    <div
      className="noise-bg min-h-screen text-slate-100 font-sans selection:bg-[#ffb800] selection:text-[#07090E] overflow-x-hidden"
      style={{
        background: [
          // Top: purple-violet bloom — rạp phim, vũ trụ
          "radial-gradient(ellipse 180% 50% at 50% -8%, hsl(265,45%,14%) 0%, transparent 65%)",
          // Mid-left: indigo wash
          "radial-gradient(ellipse 70% 55% at -8% 50%, hsl(240,40%,10%) 0%, transparent 60%)",
          // Bottom-right: warm amber ember — ánh đèn rạp
          "radial-gradient(ellipse 65% 45% at 108% 95%, hsl(32,50%,10%) 0%, transparent 60%)",
          // Base: midnight navy — không full đen như trước
          "linear-gradient(180deg, hsl(226,28%,7%) 0%, hsl(223,24%,6%) 60%, hsl(220,20%,5%) 100%)",
        ].join(","),
        // fixed = gradient render theo VIEWPORT, không phải document height
        // → màu luôn thấy ở đúng vị trí dù scroll đến đâu
        backgroundAttachment: "fixed",
      }}
    >
      <Navbar />

      {/* ── HEADER ── */}
      <section
        ref={headerRef}
        className="relative border-b border-white/[0.06] pt-10 pb-8 px-4 sm:px-8 lg:px-12 overflow-hidden"
        style={{ opacity: reducedMotion ? 1 : 0 }}
      >
        {/* Parallax ambient orb */}
        <div ref={orbRef} className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[700px] h-[260px] rounded-full"
          style={{ background: "radial-gradient(ellipse at center, hsla(43,100%,50%,0.13) 0%, transparent 70%)", filter: "blur(60px)", willChange: "transform" }}
        />
        <div className="pointer-events-none absolute top-0 right-[-10%] w-[400px] h-[200px] rounded-full"
          style={{ background: "radial-gradient(ellipse at center, hsla(210,80%,55%,0.07) 0%, transparent 70%)", filter: "blur(48px)" }}
        />

        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-end justify-between gap-6 relative z-10">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Film size={18} className="text-[#ffb800]" />
              <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-slate-500">MovieLoom</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
              Thư Viện Phim
              <span className="ml-3 text-sm font-mono font-normal text-slate-500 border border-white/10 px-2.5 py-1 rounded-full align-middle"
                style={{ background: "rgba(255,255,255,0.04)", backdropFilter: "blur(8px)" }}
              >
                {totalElements.toLocaleString()} phim
              </span>
            </h1>

          </div>

          {/* Glass search bar */}
          <div className="w-full md:w-80 lg:w-96 shrink-0">
            <form onSubmit={handleSearchSubmit} className="relative">
              <input
                type="text" value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Tìm phim, đạo diễn, diễn viên..."
                className="w-full text-sm text-white placeholder-slate-500 rounded-xl pl-10 pr-10 py-2.5 focus:outline-none"
                style={{ background: "rgba(255,255,255,0.04)", backdropFilter: "blur(12px)", border: "1px solid rgba(255,255,255,0.10)", boxShadow: "0 8px 24px rgba(0,0,0,0.15)", transition: "all 0.3s ease-out" }}
                onFocus={(e) => { e.target.style.border = "1px solid rgba(255,184,0,0.50)"; e.target.style.background = "rgba(255,255,255,0.06)"; e.target.style.boxShadow = "0 0 0 3px rgba(255,184,0,0.09), 0 8px 24px rgba(0,0,0,0.2)"; }}
                onBlur={(e) => { e.target.style.border = "1px solid rgba(255,255,255,0.10)"; e.target.style.background = "rgba(255,255,255,0.04)"; e.target.style.boxShadow = "0 8px 24px rgba(0,0,0,0.15)"; }}
              />
              <Search className="absolute left-3.5 top-3 w-4 h-4 text-slate-500 pointer-events-none" />
              {searchInput && (
                <button type="button" onClick={handleClearSearch} className="absolute right-3.5 top-3 text-slate-500 hover:text-white cursor-pointer" style={{ transition: "color 0.3s ease-out" }}>
                  <X size={14} />
                </button>
              )}
            </form>
          </div>
        </div>
      </section>

      {/* ── FILTER BAR — Glassmorphism ── */}
      <section
        className="sticky top-16 z-30 border-b border-white/[0.06] py-3 px-4 sm:px-8 lg:px-12"
        style={{ background: "rgba(12,9,26,0.55)", backdropFilter: "blur(20px)", WebkitBackdropFilter: "blur(20px)", boxShadow: "0 4px 32px rgba(0,0,0,0.25)" }}
      >
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-3">

          <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar">
            {/* Status */}
            <div className="flex items-center gap-1 p-1 rounded-lg shrink-0" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
              {[{ id: "all", label: "Tất cả" }, { id: "released", label: "Đang chiếu" }, { id: "upcoming", label: "Sắp chiếu" }].map((s) => (
                <button key={s.id} type="button" onClick={() => handleStatusSelect(s.id)}
                  className="px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer"
                  style={{ transition: "all 0.3s ease-out", background: selectedStatus === s.id ? "#ffb800" : "transparent", color: selectedStatus === s.id ? "#07090E" : "rgba(148,163,184,1)" }}
                >{s.label}</button>
              ))}
            </div>

            <div className="h-4 w-px bg-white/10 shrink-0 hidden sm:block" />

            {/* Genre pills */}
            <div className="flex items-center gap-1.5">
              {TOP_GENRES.map((gKey) => {
                const isSel = selectedGenre.toLowerCase() === gKey.toLowerCase();
                const meta = GENRE_METADATA[gKey] || { label: gKey };
                return (
                  <button key={gKey} type="button" onClick={() => handleGenreSelect(gKey)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap"
                    style={{ transition: "all 0.3s ease-out", background: isSel ? "rgba(255,255,255,0.10)" : "transparent", color: isSel ? "white" : "rgba(148,163,184,1)", border: isSel ? "1px solid rgba(255,255,255,0.20)" : "1px solid transparent", fontWeight: isSel ? 600 : 400 }}
                  >{meta.label}</button>
                );
              })}
              <button type="button" onClick={() => setIsGenreDrawerOpen(true)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#ffb800] cursor-pointer whitespace-nowrap"
                style={{ border: "1px solid rgba(255,184,0,0.20)", transition: "all 0.3s ease-out", background: "transparent" }}
                onMouseEnter={(e) => { e.currentTarget.style.background = "rgba(255,184,0,0.10)"; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
              >+ Khác</button>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 justify-between lg:justify-end">
            {/* Sort */}
            <div className="relative" ref={sortDropdownRef}>
              <button type="button" onClick={() => setIsSortDropdownOpen(!isSortDropdownOpen)}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 cursor-pointer"
                style={BTN_GHOST}
                onMouseEnter={(e) => { e.currentTarget.style.color = "white"; e.currentTarget.style.borderColor = "rgba(255,255,255,0.20)"; }}
                onMouseLeave={(e) => { e.currentTarget.style.color = "rgba(203,213,225,1)"; e.currentTarget.style.borderColor = "rgba(255,255,255,0.08)"; }}
              >
                <span className="text-slate-500 hidden sm:inline">Xếp theo:</span>
                <span>{activeSort.label}</span>
                <ChevronDown size={13} className="text-slate-500" style={{ transform: isSortDropdownOpen ? "rotate(180deg)" : "rotate(0)", transition: "transform 0.3s ease-out" }} />
              </button>
              {isSortDropdownOpen && (
                <div className="absolute right-0 mt-1.5 w-48 rounded-xl p-1 z-50"
                  style={{ background: "rgba(13,17,23,0.95)", backdropFilter: "blur(16px)", border: "1px solid rgba(255,255,255,0.10)", boxShadow: "0 20px 40px rgba(0,0,0,0.55)" }}
                >
                  {SORT_OPTIONS.map((opt) => (
                    <button key={opt.id} type="button" onClick={() => handleSortSelect(opt.id)}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs font-medium cursor-pointer"
                      style={{ transition: "all 0.2s ease-out", background: sortBy === opt.id ? "rgba(255,184,0,0.10)" : "transparent", color: sortBy === opt.id ? "#ffb800" : "rgba(148,163,184,1)", fontWeight: sortBy === opt.id ? 600 : 400 }}
                      onMouseEnter={(e) => { if (sortBy !== opt.id) { e.currentTarget.style.background = "rgba(255,255,255,0.05)"; e.currentTarget.style.color = "white"; } }}
                      onMouseLeave={(e) => { if (sortBy !== opt.id) { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = "rgba(148,163,184,1)"; } }}
                    >{opt.label}</button>
                  ))}
                </div>
              )}
            </div>

            {/* Order */}
            <button type="button" onClick={handleToggleOrder} className="p-1.5 rounded-lg text-slate-400 cursor-pointer" style={BTN_GHOST} title={order === "desc" ? "Giảm dần" : "Tăng dần"}
              onMouseEnter={(e) => { e.currentTarget.style.color = "white"; e.currentTarget.style.borderColor = "rgba(255,255,255,0.20)"; }}
              onMouseLeave={(e) => { e.currentTarget.style.color = "rgba(148,163,184,1)"; e.currentTarget.style.borderColor = "rgba(255,255,255,0.08)"; }}
            >
              {order === "desc" ? <ArrowDownWideNarrow size={14} /> : <ArrowUpWideNarrow size={14} />}
            </button>

            {/* View mode */}
            <div className="flex items-center gap-0.5 p-1 rounded-lg" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
              {[{ mode: "grid", Icon: LayoutGrid, title: "Dạng lưới" }, { mode: "widescreen", Icon: StretchHorizontal, title: "Dạng toàn cảnh" }].map(({ mode, Icon, title }) => (
                <button key={mode} type="button" onClick={() => handleToggleView(mode)} title={title}
                  className="p-1.5 rounded-md cursor-pointer"
                  style={{ transition: "all 0.3s ease-out", background: viewMode === mode ? "#ffb800" : "transparent", color: viewMode === mode ? "#07090E" : "rgba(148,163,184,1)" }}
                ><Icon size={14} /></button>
              ))}
            </div>
          </div>
        </div>

        {hasActiveFilters && (
          <div className="max-w-7xl mx-auto mt-2.5 pt-2 border-t border-white/[0.05] flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-600 uppercase tracking-wider text-[10px] font-mono">Lọc:</span>
            {keyword && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[#ffb800] text-xs" style={{ background: "rgba(255,184,0,0.10)", border: "1px solid rgba(255,184,0,0.20)" }}>
                &ldquo;{keyword}&rdquo;
                <button type="button" onClick={handleClearSearch} className="hover:text-white cursor-pointer"><X size={11} /></button>
              </span>
            )}
            {selectedGenre !== "all" && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-slate-300 text-xs" style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.10)" }}>
                {GENRE_METADATA[selectedGenre]?.label || selectedGenre}
                <button type="button" onClick={() => handleGenreSelect("all")} className="hover:text-white cursor-pointer"><X size={11} /></button>
              </span>
            )}
            {selectedStatus !== "all" && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-slate-300 text-xs" style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.10)" }}>
                {selectedStatus === "upcoming" ? "Sắp chiếu" : "Đang chiếu"}
                <button type="button" onClick={() => handleStatusSelect("all")} className="hover:text-white cursor-pointer"><X size={11} /></button>
              </span>
            )}
            <button type="button" onClick={handleResetAll} className="ml-auto flex items-center gap-1 text-[11px] text-slate-500 hover:text-rose-400 cursor-pointer" style={{ transition: "color 0.3s ease-out" }}>
              <RotateCcw size={11} /> Đặt lại
            </button>
          </div>
        )}
      </section>

      {/* ── MAIN CONTENT ── */}
      <main className="max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 py-8">
        {loading ? (
          viewMode === "grid"
            ? <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">{Array.from({ length: pageSize }).map((_, i) => <MovieCardSkeleton key={i} />)}</div>
            : <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">{Array.from({ length: 6 }).map((_, i) => <WidescreenCardSkeleton key={i} />)}</div>
        ) : error ? (
          <div className="rounded-2xl p-12 text-center text-red-300 max-w-md mx-auto"
            style={{ background: "rgba(239,68,68,0.05)", border: "1px solid rgba(239,68,68,0.20)", boxShadow: "0 20px 40px rgba(0,0,0,0.20)" }}>
            <p className="font-bold text-lg">Lỗi tải dữ liệu</p>
            <p className="text-xs text-red-300/70 mt-2">{error}</p>
            <button type="button" onClick={() => window.location.reload()} className="mt-5 px-5 py-2 rounded-lg bg-red-500 text-white font-bold text-xs cursor-pointer" style={{ transition: "all 0.3s ease-out" }}>Thử lại</button>
          </div>
        ) : movies.length === 0 ? (
          <div className="min-h-96 rounded-2xl flex flex-col items-center justify-center text-center p-10 space-y-4" style={{ border: "1px dashed rgba(255,255,255,0.08)", background: "rgba(255,255,255,0.01)" }}>
            <p className="text-5xl">🎬</p>
            <div>
              <h3 className="text-lg font-bold text-white">Không tìm thấy phim phù hợp</h3>
              <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">Hãy thử từ khóa khác hoặc xóa bộ lọc đang áp dụng.</p>
            </div>
            <button type="button" onClick={handleResetAll} className="px-5 py-2 rounded-lg bg-[#ffb800] text-[#07090E] font-bold text-xs cursor-pointer" style={{ transition: "all 0.3s ease-out" }}>Xem tất cả phim</button>
          </div>
        ) : (
          <div ref={gridRef}>
            {viewMode === "grid" ? (
              /* ── Poster Grid ── */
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
                      className="movie-card group relative flex flex-col overflow-hidden rounded-xl cursor-pointer"
                      style={{
                        ...CARD_BASE,
                        // CSS animation handles stagger — browser applies before paint, no flash
                        animation: reducedMotion
                          ? "none"
                          : `cardIn 0.45s cubic-bezier(0.16,1,0.3,1) ${index * 0.055}s both`,
                      }}
                      onMouseEnter={cardIn} onMouseLeave={cardOut}
                    >
                      <div className="relative aspect-[2/3] w-full overflow-hidden bg-black/60">
                        <img src={poster} alt={movie.title} loading="lazy"
                          onError={(e) => { e.target.src = "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?q=80&w=342&auto=format&fit=crop"; }}
                          className="h-full w-full object-cover"
                          style={{ transition: "transform 0.55s ease-out", willChange: "transform" }}
                          onMouseEnter={(e) => { if (!reducedMotion) e.currentTarget.style.transform = "scale(1.08)"; }}
                          onMouseLeave={(e) => { e.currentTarget.style.transform = "scale(1)"; }}
                        />
                        <div className="pointer-events-none absolute inset-0" style={{ background: "linear-gradient(to top,rgba(13,17,23,1) 0%,transparent 55%)" }} />
                        <div className="absolute top-2 left-2 right-2 flex items-center justify-between pointer-events-none">
                          {isUpcoming ? (
                            <span className="px-1.5 py-0.5 rounded bg-sky-500 text-[10px] font-bold text-white flex items-center gap-1"><Clock size={9} /> Sắp chiếu</span>
                          ) : rating ? (
                            <span className="px-1.5 py-0.5 rounded text-[#ffd34d] text-[11px] font-mono font-bold flex items-center gap-0.5" style={{ background: "rgba(0,0,0,0.72)", backdropFilter: "blur(6px)" }}>
                              <Star size={9} className="fill-[#ffb800] text-[#ffb800]" /> {rating}
                            </span>
                          ) : <span />}
                          {(movie.trailerYoutubeKey || movie.trailer_youtube_key) && (
                            <button type="button" onClick={(e) => { e.stopPropagation(); setTrailerMovie(movie); }}
                              className="pointer-events-auto w-7 h-7 rounded-full text-white flex items-center justify-center opacity-0 group-hover:opacity-100"
                              style={{ background: "rgba(0,0,0,0.62)", backdropFilter: "blur(6px)", transition: "all 0.3s ease-out", willChange: "transform,opacity" }}
                              onMouseEnter={(e) => { e.currentTarget.style.background = "#ffb800"; e.currentTarget.style.color = "#07090E"; }}
                              onMouseLeave={(e) => { e.currentTarget.style.background = "rgba(0,0,0,0.62)"; e.currentTarget.style.color = "white"; }}
                              title="Xem Trailer"
                            ><Play size={11} className="ml-0.5 fill-current" /></button>
                          )}
                        </div>
                      </div>
                      <div className="p-3 flex flex-col gap-0.5">
                        <h3 className="text-xs font-semibold text-white group-hover:text-[#ffd34d] line-clamp-1 leading-snug" style={{ transition: "color 0.3s ease-out" }}>{movie.title}</h3>
                        <div className="flex items-center justify-between text-[10px] text-slate-500">
                          <span className="truncate max-w-[70%]">{genres || "Điện ảnh"}</span>
                          {year && <span className="text-slate-400">{year}</span>}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* ── Widescreen Grid ── */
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
                      className="movie-card group relative flex flex-col overflow-hidden rounded-xl cursor-pointer"
                      style={{
                        ...WIDE_BASE,
                        animation: reducedMotion
                          ? "none"
                          : `cardIn 0.45s cubic-bezier(0.16,1,0.3,1) ${index * 0.07}s both`,
                      }}
                      onMouseEnter={wideIn} onMouseLeave={wideOut}
                    >
                      <div className="relative aspect-[16/9] w-full overflow-hidden bg-black">
                        <img src={backdrop} alt={movie.title} loading="lazy"
                          className="h-full w-full object-cover"
                          style={{ transition: "transform 0.55s ease-out", willChange: "transform" }}
                          onMouseEnter={(e) => { if (!reducedMotion) e.currentTarget.style.transform = "scale(1.06)"; }}
                          onMouseLeave={(e) => { e.currentTarget.style.transform = "scale(1)"; }}
                        />
                        <div className="absolute inset-0" style={{ background: "linear-gradient(to top,rgba(13,17,23,1) 0%,rgba(0,0,0,0.3) 50%,transparent 100%)" }} />
                        <div className="absolute top-3 left-3 flex items-center gap-1.5">
                          {isUpcoming ? (
                            <span className="px-2 py-0.5 rounded bg-sky-500 text-[10px] font-bold text-white">Sắp chiếu</span>
                          ) : rating ? (
                            <span className="px-2 py-0.5 rounded text-[#ffd34d] text-xs font-mono font-bold flex items-center gap-1" style={{ background: "rgba(0,0,0,0.72)", backdropFilter: "blur(6px)" }}>
                              <Star size={10} className="fill-[#ffb800] text-[#ffb800]" /> {rating}
                            </span>
                          ) : null}
                          {year && <span className="px-2 py-0.5 rounded text-slate-300 text-xs font-mono" style={{ background: "rgba(0,0,0,0.50)" }}>{year}</span>}
                        </div>
                        {(movie.trailerYoutubeKey || movie.trailer_youtube_key) && (
                          <button type="button" onClick={(e) => { e.stopPropagation(); setTrailerMovie(movie); }}
                            className="absolute inset-0 m-auto w-11 h-11 rounded-full text-[#07090E] flex items-center justify-center opacity-0 group-hover:opacity-100"
                            style={{ background: "#ffb800", transform: "scale(0.75)", transition: "opacity 0.3s ease-out,transform 0.3s ease-out", boxShadow: "0 8px 24px rgba(255,184,0,0.35)", willChange: "transform,opacity" }}
                            onMouseEnter={(e) => { e.currentTarget.style.transform = "scale(1.12)"; }}
                            onMouseLeave={(e) => { e.currentTarget.style.transform = "scale(1)"; }}
                            title="Phát Trailer"
                          ><Play size={16} className="ml-0.5 fill-current" /></button>
                        )}
                      </div>
                      <div className="p-4 flex flex-col gap-2 flex-1">
                        <div>
                          <h3 className="text-sm font-bold text-white group-hover:text-[#ffd34d] line-clamp-1" style={{ transition: "color 0.3s ease-out" }}>{movie.title}</h3>
                          <p className="text-xs text-[#ffb800]/80 mt-0.5">{wideGenres}</p>
                          {movie.overview && <p className="text-xs text-slate-500 line-clamp-2 mt-1.5 leading-relaxed">{movie.overview}</p>}
                        </div>
                        <div className="pt-2.5 flex items-center justify-between text-xs text-slate-500" style={{ borderTop: "1px solid rgba(255,255,255,0.05)" }}>
                          <span>Đạo diễn: <strong className="text-slate-300">{movie.director || "Đang cập nhật"}</strong></span>
                          <span className="text-[#ffb800] font-medium group-hover:translate-x-1" style={{ transition: "transform 0.3s ease-out" }}>Chi tiết →</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── Pagination ── */}
        {!loading && totalPages > 1 && (
          <nav className="flex flex-wrap items-center justify-center gap-1.5 pt-8 pb-12 font-mono text-xs">
            {[
              { onClick: () => { setPage(0); updateUrlParams({ page: 0 }); }, disabled: page === 0, icon: <ChevronsLeft size={15} /> },
              { onClick: () => { const p = Math.max(0, page - 1); setPage(p); updateUrlParams({ page: p }); }, disabled: page === 0, icon: <ChevronLeft size={15} /> },
            ].map((btn, i) => (
              <button key={i} type="button" onClick={btn.onClick} disabled={btn.disabled}
                className="p-2 rounded-lg text-slate-400 disabled:opacity-20 disabled:pointer-events-none cursor-pointer"
                style={BTN_GHOST} onMouseEnter={btnIn} onMouseLeave={btnOut}
              >{btn.icon}</button>
            ))}

            {pageNumbers[0] > 0 && (
              <>
                <button type="button" onClick={() => { setPage(0); updateUrlParams({ page: 0 }); }}
                  className="px-3.5 py-2 rounded-lg text-slate-400 cursor-pointer" style={BTN_GHOST} onMouseEnter={btnIn} onMouseLeave={btnOut}
                >1</button>
                {pageNumbers[0] > 1 && <span className="px-1 text-slate-700">…</span>}
              </>
            )}

            {pageNumbers.map((p) => (
              <button key={p} type="button" onClick={() => { setPage(p); updateUrlParams({ page: p }); }}
                className="px-3.5 py-2 rounded-lg font-semibold cursor-pointer"
                style={{ background: page === p ? "#ffb800" : "rgba(255,255,255,0.03)", border: page === p ? "1px solid #ffb800" : "1px solid rgba(255,255,255,0.08)", color: page === p ? "#07090E" : "rgba(148,163,184,1)", transition: "all 0.3s ease-out", boxShadow: page === p ? "0 4px 16px rgba(255,184,0,0.28)" : "none" }}
                onMouseEnter={(e) => { if (page !== p) { e.currentTarget.style.background = "rgba(255,255,255,0.08)"; e.currentTarget.style.color = "white"; } }}
                onMouseLeave={(e) => { if (page !== p) { e.currentTarget.style.background = "rgba(255,255,255,0.03)"; e.currentTarget.style.color = "rgba(148,163,184,1)"; } }}
              >{p + 1}</button>
            ))}

            {pageNumbers[pageNumbers.length - 1] < totalPages - 1 && (
              <>
                {pageNumbers[pageNumbers.length - 1] < totalPages - 2 && <span className="px-1 text-slate-700">…</span>}
                <button type="button" onClick={() => { setPage(totalPages - 1); updateUrlParams({ page: totalPages - 1 }); }}
                  className="px-3.5 py-2 rounded-lg text-slate-400 cursor-pointer" style={BTN_GHOST} onMouseEnter={btnIn} onMouseLeave={btnOut}
                >{totalPages}</button>
              </>
            )}

            {[
              { onClick: () => { const n = Math.min(totalPages - 1, page + 1); setPage(n); updateUrlParams({ page: n }); }, disabled: page >= totalPages - 1, icon: <ChevronRight size={15} /> },
              { onClick: () => { setPage(totalPages - 1); updateUrlParams({ page: totalPages - 1 }); }, disabled: page >= totalPages - 1, icon: <ChevronsRight size={15} /> },
            ].map((btn, i) => (
              <button key={i} type="button" onClick={btn.onClick} disabled={btn.disabled}
                className="p-2 rounded-lg text-slate-400 disabled:opacity-20 disabled:pointer-events-none cursor-pointer"
                style={BTN_GHOST} onMouseEnter={btnIn} onMouseLeave={btnOut}
              >{btn.icon}</button>
            ))}
          </nav>
        )}
      </main>

      {/* ── GENRE MODAL — Glassmorphism ── */}
      {isGenreDrawerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: "rgba(0,0,0,0.72)", backdropFilter: "blur(16px)" }}
          onClick={() => setIsGenreDrawerOpen(false)}
        >
          <div className="relative w-full max-w-lg rounded-2xl p-6 space-y-5 max-h-[80vh] overflow-y-auto" style={GLASS_PANEL} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-white">Tất Cả Thể Loại</h3>
                <p className="text-xs text-slate-500 mt-0.5">Chọn thể loại để lọc phim</p>
              </div>
              <button type="button" onClick={() => setIsGenreDrawerOpen(false)} className="p-1.5 rounded-lg text-slate-500 cursor-pointer" style={{ transition: "all 0.3s ease-out" }}
                onMouseEnter={(e) => { e.currentTarget.style.color = "white"; e.currentTarget.style.background = "rgba(255,255,255,0.05)"; }}
                onMouseLeave={(e) => { e.currentTarget.style.color = "rgba(100,116,139,1)"; e.currentTarget.style.background = "transparent"; }}
              ><X size={17} /></button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {[{ key: "all", label: "Tất cả thể loại" }, ...allGenresList.map(g => ({ key: g, label: (GENRE_METADATA[g] || { label: g }).label }))].map(({ key, label }) => {
                const isSel = selectedGenre.toLowerCase() === key.toLowerCase();
                return (
                  <button key={key} type="button" onClick={() => handleGenreSelect(key)}
                    className="p-2.5 rounded-xl text-left text-xs font-medium cursor-pointer"
                    style={{ background: isSel ? "#ffb800" : "rgba(255,255,255,0.03)", border: isSel ? "1px solid #ffb800" : "1px solid rgba(255,255,255,0.08)", color: isSel ? "#07090E" : "rgba(203,213,225,1)", fontWeight: isSel ? 700 : 500, transition: "all 0.3s ease-out" }}
                    onMouseEnter={(e) => { if (!isSel) { e.currentTarget.style.borderColor = "rgba(255,255,255,0.20)"; e.currentTarget.style.color = "white"; } }}
                    onMouseLeave={(e) => { if (!isSel) { e.currentTarget.style.borderColor = "rgba(255,255,255,0.08)"; e.currentTarget.style.color = "rgba(203,213,225,1)"; } }}
                  >{label}</button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ── TRAILER MODAL — Glassmorphism ── */}
      {trailerMovie && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
          style={{ background: "rgba(0,0,0,0.88)", backdropFilter: "blur(24px)" }}
          onClick={() => setTrailerMovie(null)}
        >
          <div className="relative w-full max-w-4xl rounded-2xl overflow-hidden"
            style={{ background: "rgba(13,17,23,0.96)", border: "1px solid rgba(255,255,255,0.10)", boxShadow: "0 40px 80px rgba(0,0,0,0.72)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 px-5" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
              <div className="flex items-center gap-2.5">
                <span className="px-2 py-0.5 rounded text-black text-[10px] font-black" style={{ background: "#ffb800" }}>TRAILER</span>
                <h3 className="text-sm font-bold text-white truncate max-w-lg">{trailerMovie.title}</h3>
              </div>
              <button type="button" onClick={() => setTrailerMovie(null)} className="p-1.5 rounded-lg text-slate-500 cursor-pointer" style={{ transition: "all 0.3s ease-out" }}
                onMouseEnter={(e) => { e.currentTarget.style.color = "white"; e.currentTarget.style.background = "rgba(255,255,255,0.05)"; }}
                onMouseLeave={(e) => { e.currentTarget.style.color = "rgba(100,116,139,1)"; e.currentTarget.style.background = "transparent"; }}
              ><X size={18} /></button>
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
                <div className="w-full h-full flex flex-col items-center justify-center text-slate-500 gap-2">
                  <span className="text-4xl">🎬</span>
                  <p className="text-xs">Chưa có trailer cho phim này.</p>
                </div>
              )}
            </div>

            <div className="p-4 px-5 flex items-center justify-between" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
              <span className="text-xs text-slate-500">{trailerMovie.genresText || trailerMovie.genres || "Điện ảnh"}</span>
              <button type="button"
                onClick={() => { const mId = trailerMovie.id || trailerMovie.movie_id; setTrailerMovie(null); navigate(`/movie/${mId}`); }}
                className="px-4 py-1.5 rounded-lg bg-[#ffb800] text-black font-bold text-xs cursor-pointer"
                style={{ transition: "all 0.3s ease-out" }}
                onMouseEnter={(e) => { e.currentTarget.style.filter = "brightness(1.10)"; }}
                onMouseLeave={(e) => { e.currentTarget.style.filter = "brightness(1)"; }}
              >Xem chi tiết →</button>
            </div>
          </div>
        </div>
      )}

      <ChatBot onSelectMovie={handleSelectMovie} />

      <footer style={{ borderTop: "1px solid rgba(255,255,255,0.05)" }} className="py-8 px-6 text-center">
        <p className="text-xs tracking-wider text-slate-700 uppercase font-mono">
          © 2026 MovieStream — All Rights Reserved
        </p>
      </footer>
    </div>
  );
}
