import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Film, Search, Bookmark, Sparkles, User, Bell } from 'lucide-react';

export default function Navbar({ onOpenAiChat }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [isAuthenticated] = useState(() => Boolean(localStorage.getItem('authToken')));
  const navigate = useNavigate();

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/movies?q=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  const handleProfileClick = () => {
    navigate(localStorage.getItem('authToken') ? '/profile' : '/login');
  };

  return (
    <header className="sticky top-0 z-50 w-full bg-[#0B0F17]/90 border-b border-slate-800/80 backdrop-blur-xl font-sans">
      <div className="max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 h-16 flex items-center justify-between gap-4">

        {/* Logo Neo-Cinema Gradient */}
        <div className="flex items-center gap-8 shrink-0">
          <Link to="/" className="flex items-center gap-2.5 group cursor-pointer">
            <div className="p-2 rounded-xl bg-gradient-to-tr from-cyan-500 to-blue-600 text-white shadow-lg shadow-cyan-500/20 group-hover:scale-105 transition-transform">
              <Film className="w-5 h-5" />
            </div>
            <span className="text-xl font-black tracking-wider uppercase font-display bg-gradient-to-r from-white via-slate-200 to-cyan-400 bg-clip-text text-transparent">
              Cine<span className="text-cyan-400">Pulse</span>
            </span>
          </Link>

          {/* Menu Điều hướng */}
          <nav className="hidden lg:flex items-center gap-6 text-xs font-semibold text-slate-300">
            <Link to="/" className="hover:text-cyan-400 transition-colors">
              Trang chủ
            </Link>
            <Link to="/movies" className="text-cyan-400 hover:text-white transition-colors">
              Tất cả phim
            </Link>
            <Link to="/movies?sortBy=voteAverage" className="hover:text-cyan-400 transition-colors">
              Bảng xếp hạng
            </Link>
            <Link to="/movies?status=released" className="hover:text-cyan-400 transition-colors">
              Đang chiếu rạp
            </Link>
            <Link to="/movies?status=upcoming" className="hover:text-cyan-400 transition-colors">
              Sắp chiếu
            </Link>
            <Link to="/profile" className="hover:text-cyan-400 transition-colors flex items-center gap-1.5">
              <Bookmark size={14} className="text-cyan-400" /> Watchlist
            </Link>
          </nav>
        </div>

        {/* Thanh tìm kiếm Glassmorphism */}
        <div className="hidden sm:flex flex-1 max-w-md mx-2">
          <form onSubmit={handleSearchSubmit} className="relative w-full">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm phim, thể loại, phong cách..."
              className="w-full bg-[#131B2A] text-xs text-white placeholder-slate-400 rounded-xl pl-9 pr-12 py-2 border border-slate-700/60 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500/50 transition shadow-inner"
            />
            <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
            <kbd className="absolute right-2.5 top-2 px-1.5 py-0.5 text-[9px] font-mono text-slate-400 bg-[#0B0F17] border border-slate-700 rounded">
              ⌘K
            </kbd>
          </form>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={onOpenAiChat}
            disabled={!onOpenAiChat}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500/20 to-blue-500/20 hover:from-cyan-500/30 hover:to-blue-500/30 border border-cyan-500/40 text-xs font-bold text-cyan-300 transition shadow-sm cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Sparkles size={14} className="text-cyan-400 animate-pulse" />
            <span className="hidden md:inline">Trợ lý AI</span>
          </button>

          {!isAuthenticated && (
            <>
              <Link
                to="/login"
                className="hidden sm:inline-flex items-center px-3 py-1.5 rounded-xl border border-white/20 text-xs font-bold text-slate-100 hover:border-cyan-400/60 hover:text-cyan-300 transition"
              >
                Đăng nhập
              </Link>

              <Link
                to="/register"
                className="hidden sm:inline-flex items-center px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#ffb800] to-[#ffc72c] text-xs font-black text-[#09090A] hover:brightness-105 transition shadow-[0_6px_18px_rgba(255,184,0,0.28)]"
              >
                Đăng ký
              </Link>
            </>
          )}

          <button className="p-2 text-slate-300 hover:text-white hover:bg-slate-800/50 rounded-lg transition relative">
            <Bell size={18} />
            <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-cyan-400 rounded-full shadow-[0_0_8px_#00f2fe]" />
          </button>

          <button
            type="button"
            onClick={handleProfileClick}
            className="w-8 h-8 rounded-full bg-gradient-to-tr from-cyan-500 to-blue-600 flex items-center justify-center text-white font-bold text-xs hover:scale-105 transition cursor-pointer shadow-md shadow-cyan-500/20"
          >
            <User className="w-4 h-4" />
          </button>
        </div>

      </div>
    </header>
  );
}