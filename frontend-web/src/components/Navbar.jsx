import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Search, X, User, ChevronDown, Menu, Ticket, Sun, Moon } from 'lucide-react';
import { getValidToken, logoutUser } from '../utils/authHelper';
import { useTheme } from '../context/ThemeContext';
import LiveSearchBox from './LiveSearchBox';
import logoMark from '../assets/logo-mark.png';

export default function Navbar() {
  const { isDark, toggleTheme } = useTheme();
  const [searchQuery, setSearchQuery]   = useState('');
  const [searchOpen,  setSearchOpen]    = useState(false);
  const [mobileOpen,  setMobileOpen]    = useState(false);
  const [scrolled,    setScrolled]      = useState(false);
  const [user,        setUser]          = useState(null);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const navigate   = useNavigate();
  const location   = useLocation();
  const searchRef  = useRef(null);
  const mobileSearchRef = useRef(null);
  const mobileSearchBtnRef = useRef(null);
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
      const inDesktopSearch = searchRef.current && searchRef.current.contains(e.target);
      const inMobileSearch = mobileSearchRef.current && mobileSearchRef.current.contains(e.target);
      const inMobileToggle = mobileSearchBtnRef.current && mobileSearchBtnRef.current.contains(e.target);
      if (!inDesktopSearch && !inMobileSearch && !inMobileToggle) {
        setSearchOpen(false);
      }
      if (userRef.current && !userRef.current.contains(e.target)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Dong bo tu khoa tren thanh Navbar theo tham so ?q= cua URL
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const q = params.get('q') || params.get('keyword') || '';
    setSearchQuery(q);
  }, [location.pathname, location.search]);

  const handleNavbarSearch = (term) => {
    if (term && term.trim()) {
      navigate(`/movies?q=${encodeURIComponent(term.trim())}`);
      setSearchOpen(false);
    }
  };

  const handleLogout = () => {
    logoutUser();
    setUser(null);
    setUserMenuOpen(false);
    const protectedPrefixes = ['/profile', '/my-tickets', '/admin'];
    const onProtectedPage = protectedPrefixes.some(
      (p) => location.pathname === p || location.pathname.startsWith(`${p}/`)
    );
    if (onProtectedPage) {
      navigate('/login', { replace: true });
    }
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
      className={`sticky top-0 z-50 w-full transition-all duration-300 font-sans border-b ${
        scrolled
          ? 'backdrop-blur-xl shadow-lg shadow-black/10 dark:shadow-black/40 border-line-subtle'
          : 'backdrop-blur-md border-line-subtle'
      }`}
      style={{ backgroundColor: scrolled ? 'var(--bg-header-scrolled)' : 'var(--bg-header)' }}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center gap-4">

        {/* Logo */}
        <Link to="/" className="flex items-center gap-2.5 shrink-0 group mr-2">
          <img
            src={logoMark}
            alt="MovieLoom"
            className="w-8 h-8 rounded-lg object-cover shrink-0 shadow-sm ring-1 ring-black/10 dark:ring-white/10 group-hover:scale-105 transition-transform"
          />
          <span className="font-display text-[17px] font-black tracking-tight text-ink-primary">
            Movie<span className="text-brand-text">Loom</span>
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
                  ? 'text-ink-primary bg-surface-subtle'
                  : 'text-ink-muted hover:text-ink-primary hover:bg-surface-subtle'
              }`}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="flex-1 lg:hidden" />

        {/* O tim kiem truc tiep tren desktop */}
        <div className="hidden md:block flex-none w-56 lg:w-72 focus-within:w-72 lg:focus-within:w-80 transition-all duration-200" ref={searchRef}>
          <LiveSearchBox
            value={searchQuery}
            onChange={setSearchQuery}
            onSubmitSearch={handleNavbarSearch}
            placeholder="Tìm phim, diễn viên, thể loại..."
            variant="navbar"
          />
        </div>

        {/* Nut chuyen doi giao dien sang / toi */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
          title={isDark ? 'Chuyển sang Light Mode' : 'Chuyển sang Dark Mode'}
          className="p-2 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-surface-subtle border border-transparent hover:border-line-subtle transition cursor-pointer shrink-0"
        >
          {isDark ? <Sun size={18} className="text-[#ffb800]" /> : <Moon size={18} className="text-slate-700" />}
        </button>

        {/* Nut bat tat tim kiem mobile */}
        <button
          ref={mobileSearchBtnRef}
          type="button"
          aria-label={searchOpen ? 'Đóng tìm kiếm' : 'Mở tìm kiếm'}
          aria-expanded={searchOpen}
          className="md:hidden p-2 text-ink-muted hover:text-ink-primary transition"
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
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-surface-subtle transition cursor-pointer"
              >
                <div className="w-7 h-7 rounded-full bg-[#ffb800] flex items-center justify-center text-black font-bold text-xs shrink-0">
                  {user.fullName?.[0]?.toUpperCase() || 'U'}
                </div>
                <span className="hidden sm:block text-sm text-ink-primary font-medium max-w-[100px] truncate">
                  {user.fullName?.split(' ').slice(-1)[0] || 'Tài khoản'}
                </span>
                <ChevronDown size={14} className={`text-ink-muted transition-transform ${userMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-48 rounded-xl bg-surface-elevated border border-line-strong shadow-2xl overflow-hidden z-50">
                  <div className="px-4 py-3 border-b border-line-subtle">
                    <p className="text-xs font-semibold text-ink-primary truncate">{user.fullName}</p>
                    <p className="text-xs text-ink-muted truncate mt-0.5">{user.email}</p>
                  </div>
                  <div className="p-1">
                    <Link
                      to="/profile"
                      onClick={() => setUserMenuOpen(false)}
                      className="block px-3 py-2 text-sm text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle rounded-lg transition"
                    >
                      Hồ sơ &amp; xem sau
                    </Link>
                    <Link
                      to="/my-tickets"
                      onClick={() => setUserMenuOpen(false)}
                      className="px-3 py-2 text-sm text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle rounded-lg transition flex items-center gap-2"
                    >
                      <Ticket size={14} className="text-brand-text" /> Vé của tôi
                    </Link>
                    {user.role === 'ADMIN' && (
                      <Link
                        to="/admin"
                        onClick={() => setUserMenuOpen(false)}
                        className="block px-3 py-2 text-sm text-brand-text hover:bg-brand-soft rounded-lg transition"
                      >
                        Quản trị
                      </Link>
                    )}
                    <button
                      onClick={handleLogout}
                      className="w-full text-left px-3 py-2 text-sm text-ink-muted hover:text-rose-500 hover:bg-rose-500/10 rounded-lg transition mt-1 border-t border-line-subtle cursor-pointer"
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
                className="hidden sm:block text-sm font-medium text-ink-secondary hover:text-ink-primary transition px-3 py-1.5 rounded-lg hover:bg-surface-subtle"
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
            className="lg:hidden p-2 text-ink-muted hover:text-ink-primary transition ml-1"
            onClick={() => setMobileOpen(!mobileOpen)}
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {/* Thanh tim kiem truc tiep tren mobile */}
      {searchOpen && (
        <div ref={mobileSearchRef} className="md:hidden px-4 pb-3 pt-3 border-t border-line-subtle">
          <LiveSearchBox
            value={searchQuery}
            onChange={setSearchQuery}
            onSubmitSearch={handleNavbarSearch}
            onAfterNavigate={() => setSearchOpen(false)}
            placeholder="Tìm phim, diễn viên, thể loại..."
            variant="mobile"
            autoFocus
          />
        </div>
      )}

      {/* Menu dieu huong mobile */}
      {mobileOpen && (
        <div
          className="lg:hidden border-t border-line-subtle backdrop-blur-xl"
          style={{ backgroundColor: 'var(--bg-header-scrolled)' }}
        >
          <nav className="px-4 py-3 space-y-1">
            {navLinks.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                onClick={() => setMobileOpen(false)}
                className="block px-3 py-2.5 rounded-lg text-sm font-medium text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle transition"
              >
                {link.label}
              </Link>
            ))}
            {!user && (
              <div className="pt-2 border-t border-line-subtle flex gap-2 mt-2">
                <Link to="/login"    onClick={() => setMobileOpen(false)} className="flex-1 text-center py-2 rounded-lg border border-line-strong text-sm text-ink-secondary">Đăng nhập</Link>
                <Link to="/register" onClick={() => setMobileOpen(false)} className="flex-1 text-center py-2 rounded-lg bg-[#ffb800] text-sm font-bold text-black">Đăng ký</Link>
              </div>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}