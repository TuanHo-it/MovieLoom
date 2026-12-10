import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Search, X, User, ChevronDown, Menu, Ticket } from 'lucide-react';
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

  // Dong bo trang thai dang nhap khi doi trang hoac phat su kien auth-change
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

  // Doi kieu thanh dieu huong khi cuon trang
  useEffect(() => {
    const handler = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', handler, { passive: true });
    return () => window.removeEventListener('scroll', handler);
  }, []);

  // Dong menu tha xuong khi bam ra ngoai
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

  const isLinkActive = (to) => {
    const [targetPath, targetQuery] = to.split('?');
    if (location.pathname !== targetPath) return false;
    if (!targetQuery) {
      return !location.search;
    }
    const currentParams = new URLSearchParams(location.search);
    const targetParams = new URLSearchParams(targetQuery);
    for (const [key, val] of targetParams.entries()) {
      if (currentParams.get(key) !== val) return false;
    }
    return true;
  };

  const navLinks = [
    { label: 'Trang chủ',    to: '/' },
    { label: 'Tất cả phim',  to: '/movies' },
    { label: 'Đang chiếu',   to: '/movies?status=released' },
    { label: 'Sắp chiếu',    to: '/movies?status=upcoming' },
    { label: 'Đánh giá cao', to: '/movies?sortBy=voteAverage' },
  ];

  return (
    <header
      className={`sticky top-0 z-50 w-full transition-all duration-300 font-sans ${
        scrolled
          ? 'bg-[#09090A]/95 backdrop-blur-xl shadow-lg shadow-black/40 border-b border-white/[0.06]'
          : 'bg-[#09090A]/85 backdrop-blur-md border-b border-white/[0.04]'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center gap-4">

        {/* Logo */}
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
          <span className="font-display text-[17px] font-black tracking-tight text-white">
            Movie<span className="text-[#ffb800]">Loom</span>
          </span>
        </Link>

        {/* Lien ket dieu huong desktop */}
        <nav className="hidden lg:flex items-center gap-1 flex-1">
          {navLinks.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              className={`px-3 py-1.5 rounded-md text-[13px] font-medium transition-colors whitespace-nowrap ${
                isLinkActive(link.to)
                  ? 'text-white bg-white/[0.08]'
                  : 'text-[#9a9aa6] hover:text-white hover:bg-white/[0.05]'
              }`}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="flex-1 lg:hidden" />

        {/* O tim kiem tren desktop */}
        <div className="hidden md:block flex-none w-56 lg:w-64" ref={searchRef}>
          <form onSubmit={handleSearchSubmit} className="relative">
            <input
              type="text"
              aria-label="Tìm kiếm phim"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm phim..."
              className="w-full bg-white/[0.06] text-sm text-white placeholder-[#9a9aa6] rounded-lg pl-9 pr-4 py-2 border border-white/[0.08] focus:outline-none focus:border-[#ffb800]/50 focus:bg-white/[0.09] transition"
            />
            <Search className="absolute left-3 top-2.5 w-4 h-4 text-[#9a9aa6]" />
          </form>
        </div>

        {/* Nut bat tat tim kiem mobile */}
        <button
          type="button"
          aria-label={searchOpen ? 'Đóng tìm kiếm' : 'Mở tìm kiếm'}
          aria-expanded={searchOpen}
          className="md:hidden p-2 text-slate-400 hover:text-white transition"
          onClick={() => setSearchOpen(!searchOpen)}
        >
          {searchOpen ? <X size={19} /> : <Search size={19} />}
        </button>

        {/* Khu vuc tai khoan */}
        <div className="flex items-center gap-2 shrink-0">
          {user ? (
            /* Da dang nhap */
            <div className="relative" ref={userRef}>
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={userMenuOpen}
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
                <div className="absolute right-0 top-full mt-2 w-48 rounded-xl bg-[#121215] border border-white/10 shadow-2xl overflow-hidden z-50">
                  <div className="px-4 py-3 border-b border-white/[0.06]">
                    <p className="text-xs font-semibold text-white truncate">{user.fullName}</p>
                    <p className="text-xs text-[#9a9aa6] truncate mt-0.5">{user.email}</p>
                  </div>
                  <div className="p-1">
                    <Link
                      to="/profile"
                      onClick={() => setUserMenuOpen(false)}
                      className="block px-3 py-2 text-sm text-gray-200 hover:text-white hover:bg-white/[0.05] rounded-lg transition"
                    >
                      Hồ sơ &amp; xem sau
                    </Link>
                    <Link
                      to="/my-tickets"
                      onClick={() => setUserMenuOpen(false)}
                      className="px-3 py-2 text-sm text-gray-200 hover:text-white hover:bg-white/[0.05] rounded-lg transition flex items-center gap-2"
                    >
                      <Ticket size={14} className="text-[#ffb800]" /> Vé của tôi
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
            /* Chua dang nhap */
            <>
              <Link
                to="/login"
                className="hidden sm:block text-sm font-medium text-slate-300 hover:text-white transition px-3 py-1.5 rounded-lg hover:bg-white/[0.05]"
              >
                Đăng nhập
              </Link>
              <Link
                to="/register"
                className="text-sm font-bold px-4 py-1.5 rounded-lg bg-[#ffb800] hover:bg-[#ffc72c] text-[#09090A] transition-colors"
              >
                Đăng ký
              </Link>
            </>
          )}

          {/* Nut mo menu mobile */}
          <button
            type="button"
            aria-label={mobileOpen ? 'Đóng menu điều hướng' : 'Mở menu điều hướng'}
            aria-expanded={mobileOpen}
            className="lg:hidden p-2 text-slate-400 hover:text-white transition ml-1"
            onClick={() => setMobileOpen(!mobileOpen)}
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {/* Thanh tim kiem mobile */}
      {searchOpen && (
        <div className="md:hidden px-4 pb-3 border-t border-white/[0.04]">
          <form onSubmit={handleSearchSubmit} className="relative mt-3">
            <input
              type="text"
              aria-label="Tìm phim hoặc diễn viên"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoFocus
              placeholder="Tìm phim, diễn viên..."
              className="w-full bg-white/[0.06] text-base text-white placeholder-[#9a9aa6] rounded-lg pl-9 pr-4 py-2.5 border border-white/[0.08] focus:outline-none focus:border-[#ffb800]/50 transition"
            />
            <Search className="absolute left-3 top-3 w-4 h-4 text-[#9a9aa6]" />
          </form>
        </div>
      )}

      {/* Menu dieu huong mobile */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-white/[0.06] bg-[#09090A]/98 backdrop-blur-xl">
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