import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Search, X, User, ChevronDown, Menu } from 'lucide-react';
import { getValidToken, clearAuth } from '../utils/authHelper';

export default function Navbar() {
  const [searchQuery, setSearchQuery]   = useState('');
  const [searchOpen,  setSearchOpen]    = useState(false);
  const [mobileOpen,  setMobileOpen]    = useState(false);
  const [scrolled,    setScrolled]      = useState(false);
  const [user,        setUser]          = useState(null);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const navigate   = useNavigate();
  const location   = useLocation();
  const searchRef  = useRef(null);
  const userRef    = useRef(null);

  // Read auth on mount + route change + auth-change event
  useEffect(() => {
    const syncUser = () => {
      const token = getValidToken();
      if (!token) {
        setUser(null);
      } else {
        const raw = localStorage.getItem('authUser');
        setUser(raw ? JSON.parse(raw) : null);
      }
    };

    syncUser();
    window.addEventListener('auth-change', syncUser);
    return () => window.removeEventListener('auth-change', syncUser);
  }, [location.pathname]);

  // Shrink nav on scroll
  useEffect(() => {
    const handler = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', handler, { passive: true });
    return () => window.removeEventListener('scroll', handler);
  }, []);

  // Close dropdowns on outside click
  useEffect(() => {
    const handler = (e) => {
      if (searchRef.current && !searchRef.current.contains(e.target)) setSearchOpen(false);
      if (userRef.current   && !userRef.current.contains(e.target))   setUserMenuOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/movies?q=${encodeURIComponent(searchQuery.trim())}`);
      setSearchQuery('');
      setSearchOpen(false);
    }
  };

  const handleLogout = () => {
    clearAuth();
    setUser(null);
    setUserMenuOpen(false);
    navigate('/');
  };

  const isActive = (path) => location.pathname === path || location.pathname.startsWith(path + '?');

  const navLinks = [
    { label: 'Trang chủ',    to: '/' },
    { label: 'Tất cả phim',  to: '/movies' },
    { label: 'Đang chiếu',   to: '/movies?status=released' },
    { label: 'Sắp chiếu',    to: '/movies?status=upcoming' },
    { label: 'Top Rated',    to: '/movies?sortBy=voteAverage' },
  ];

  return (
    <header
      className={`sticky top-0 z-50 w-full transition-all duration-300 font-sans ${
        scrolled
          ? 'bg-[#07090E]/95 backdrop-blur-xl shadow-lg shadow-black/40 border-b border-white/[0.05]'
          : 'bg-gradient-to-b from-[#07090E] to-transparent backdrop-blur-sm border-b border-white/[0.04]'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 h-16 flex items-center gap-4">

        {/* ── Logo ── */}
        <Link to="/" className="flex items-center gap-2 shrink-0 group mr-2">
          <div className="w-7 h-7 rounded-md bg-[#ffb800] flex items-center justify-center shrink-0">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" className="group-hover:scale-110 transition-transform">
              <rect x="1" y="2" width="14" height="11" rx="1.5" fill="#0a0a0a"/>
              <rect x="3"  y="4" width="3" height="2" rx="0.5" fill="#ffb800"/>
              <rect x="7"  y="4" width="3" height="2" rx="0.5" fill="#ffb800"/>
              <rect x="11" y="4" width="2" height="2" rx="0.5" fill="#ffb800"/>
              <rect x="3"  y="7" width="10" height="4" rx="0.5" fill="#ffb800" opacity="0.6"/>
            </svg>
          </div>
          <span className="text-[17px] font-black tracking-tight text-white">
            Movie<span className="text-[#ffb800]">Loom</span>
          </span>
        </Link>

        {/* ── Desktop nav links ── */}
        <nav className="hidden lg:flex items-center gap-1 flex-1">
          {navLinks.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              className={`px-3 py-1.5 rounded-md text-[13px] font-medium transition-colors whitespace-nowrap ${
                location.pathname === link.to.split('?')[0] && !link.to.includes('?')
                  ? 'text-white bg-white/[0.07]'
                  : location.pathname === '/' && link.to === '/'
                  ? 'text-white bg-white/[0.07]'
                  : 'text-slate-400 hover:text-white hover:bg-white/[0.05]'
              }`}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        {/* ── Spacer (only on smaller screens where nav is hidden) ── */}
        <div className="flex-1 lg:hidden" />

        {/* ── Search (expandable on mobile, always visible on md+) ── */}
        <div className="hidden md:block flex-none w-56 lg:w-64" ref={searchRef}>
          <form onSubmit={handleSearchSubmit} className="relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm phim..."
              className="w-full bg-white/[0.06] text-sm text-white placeholder-slate-500 rounded-lg pl-9 pr-4 py-2 border border-white/[0.08] focus:outline-none focus:border-[#ffb800]/50 focus:bg-white/[0.09] transition"
            />
            <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-500" />
          </form>
        </div>

        {/* ── Mobile search toggle ── */}
        <button
          className="md:hidden p-2 text-slate-400 hover:text-white transition"
          onClick={() => setSearchOpen(!searchOpen)}
        >
          {searchOpen ? <X size={19} /> : <Search size={19} />}
        </button>

        {/* ── Auth area ── */}
        <div className="flex items-center gap-2 shrink-0">
          {user ? (
            /* Logged in — user avatar + dropdown */
            <div className="relative" ref={userRef}>
              <button
                onClick={() => setUserMenuOpen(!userMenuOpen)}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/[0.06] transition cursor-pointer"
              >
                <div className="w-7 h-7 rounded-full bg-[#ffb800] flex items-center justify-center text-black font-bold text-xs shrink-0">
                  {user.fullName?.[0]?.toUpperCase() || 'U'}
                </div>
                <span className="hidden sm:block text-sm text-white font-medium max-w-[100px] truncate">
                  {user.fullName?.split(' ').slice(-1)[0] || 'Tài khoản'}
                </span>
                <ChevronDown size={14} className={`text-slate-400 transition-transform ${userMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-48 rounded-xl bg-[#0d1117] border border-white/10 shadow-2xl overflow-hidden z-50">
                  <div className="px-4 py-3 border-b border-white/[0.06]">
                    <p className="text-xs font-semibold text-white truncate">{user.fullName}</p>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">{user.email}</p>
                  </div>
                  <div className="p-1">
                    <Link
                      to="/profile"
                      onClick={() => setUserMenuOpen(false)}
                      className="block px-3 py-2 text-sm text-slate-300 hover:text-white hover:bg-white/[0.05] rounded-lg transition"
                    >
                      Hồ sơ & Watchlist
                    </Link>
                    <Link
                      to="/my-tickets"
                      onClick={() => setUserMenuOpen(false)}
                      className="block px-3 py-2 text-sm text-slate-300 hover:text-white hover:bg-white/[0.05] rounded-lg transition flex items-center gap-2"
                    >
                      🎟 Vé của tôi
                    </Link>
                    {user.role === 'ADMIN' && (
                      <Link
                        to="/admin"
                        onClick={() => setUserMenuOpen(false)}
                        className="block px-3 py-2 text-sm text-[#ffb800] hover:bg-[#ffb800]/10 rounded-lg transition"
                      >
                        Quản trị
                      </Link>
                    )}
                    <button
                      onClick={handleLogout}
                      className="w-full text-left px-3 py-2 text-sm text-slate-400 hover:text-rose-400 hover:bg-rose-500/5 rounded-lg transition mt-1 border-t border-white/[0.05]"
                    >
                      Đăng xuất
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Not logged in */
            <>
              <Link
                to="/login"
                className="hidden sm:block text-sm font-medium text-slate-300 hover:text-white transition px-3 py-1.5 rounded-lg hover:bg-white/[0.05]"
              >
                Đăng nhập
              </Link>
              <Link
                to="/register"
                className="text-sm font-bold px-4 py-1.5 rounded-lg bg-[#ffb800] text-black hover:brightness-110 transition shadow-md shadow-[#ffb800]/20"
              >
                Đăng ký
              </Link>
            </>
          )}

          {/* Mobile menu toggle */}
          <button
            className="lg:hidden p-2 text-slate-400 hover:text-white transition ml-1"
            onClick={() => setMobileOpen(!mobileOpen)}
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {/* ── Mobile search bar (expandable) ── */}
      {searchOpen && (
        <div className="md:hidden px-4 pb-3 border-t border-white/[0.04]">
          <form onSubmit={handleSearchSubmit} className="relative mt-3">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoFocus
              placeholder="Tìm phim, diễn viên..."
              className="w-full bg-white/[0.06] text-sm text-white placeholder-slate-500 rounded-lg pl-9 pr-4 py-2.5 border border-white/[0.08] focus:outline-none focus:border-[#ffb800]/50 transition"
            />
            <Search className="absolute left-3 top-3 w-4 h-4 text-slate-500" />
          </form>
        </div>
      )}

      {/* ── Mobile nav drawer ── */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-white/[0.05] bg-[#07090E]/98 backdrop-blur-xl">
          <nav className="px-4 py-3 space-y-1">
            {navLinks.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                onClick={() => setMobileOpen(false)}
                className="block px-3 py-2.5 rounded-lg text-sm font-medium text-slate-300 hover:text-white hover:bg-white/[0.05] transition"
              >
                {link.label}
              </Link>
            ))}
            {!user && (
              <div className="pt-2 border-t border-white/[0.05] flex gap-2 mt-2">
                <Link to="/login"    onClick={() => setMobileOpen(false)} className="flex-1 text-center py-2 rounded-lg border border-white/10 text-sm text-slate-300">Đăng nhập</Link>
                <Link to="/register" onClick={() => setMobileOpen(false)} className="flex-1 text-center py-2 rounded-lg bg-[#ffb800] text-sm font-bold text-black">Đăng ký</Link>
              </div>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}