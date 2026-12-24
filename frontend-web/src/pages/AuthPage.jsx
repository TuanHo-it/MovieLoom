import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Sun, Moon } from 'lucide-react';
import { apiUrl } from '../config/api';
import { useTheme } from '../context/ThemeContext';
import Footer from '../components/Footer';
import logoMark from '../assets/logo-mark.png';

// Anh nen cho trang dang nhap
const BACKDROPS = [
  'https://image.tmdb.org/t/p/original/xJWPZIYOEFIjZpBL7volatile7c.jpg',
  'https://images.unsplash.com/photo-1536440136628-849c177e76a1?q=80&w=1450&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?q=80&w=1450&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1518676590629-3dcbd9c5a5c9?q=80&w=1450&auto=format&fit=crop',
];

export default function AuthPage({ mode = 'login' }) {
  const { isDark, toggleTheme } = useTheme();
  const isRegisterMode = mode === 'register';
  const navigate = useNavigate();

  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState('');
  const [isError, setIsError] = useState(false);
  const EMPTY_FORM = {
    fullName: '',
    email: '',
    password: '',
    confirmPassword: ''
  };

  const [formData, setFormData] = useState(EMPTY_FORM);

  useEffect(() => {
    setFormData({
      fullName: '',
      email: '',
      password: '',
      confirmPassword: ''
    });
    setShowPassword(false);
    setSubmitMessage('');
    setIsError(false);
    setIsSubmitting(false);
  }, [mode]);

  const backdrop = useMemo(
    () => BACKDROPS[Math.floor(Math.random() * BACKDROPS.length)],
    []
  );

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitMessage('');
    setIsError(false);

    if (isRegisterMode && formData.password !== formData.confirmPassword) {
      setSubmitMessage('Mật khẩu xác nhận chưa khớp.');
      setIsError(true);
      return;
    }

    setIsSubmitting(true);
    try {
      const endpoint = isRegisterMode ? '/api/v1/auth/register' : '/api/v1/auth/login';
      const body = isRegisterMode
        ? { fullName: formData.fullName, email: formData.email, password: formData.password }
        : { email: formData.email, password: formData.password };

      const response = await fetch(apiUrl(endpoint), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (response.status === 429) {
          throw new Error(data.message || 'Thao tác quá nhanh. Vui lòng thử lại sau ít phút.');
        }
        throw new Error(data.message || 'Không thể kết nối tới máy chủ.');
      }

      if (isRegisterMode) {
        setSubmitMessage('Đăng ký thành công! Đang chuyển hướng...');
        setTimeout(() => navigate('/login'), 900);
      } else {
        localStorage.setItem('authToken', data.token);
        localStorage.setItem('authUser', JSON.stringify({
          userId: data.userId,
          fullName: data.fullName,
          email: data.email,
          role: data.role
        }));
        window.dispatchEvent(new Event('auth-change'));
        setSubmitMessage('Chào mừng trở lại!');
        setTimeout(() => navigate(data.role === 'ADMIN' ? '/admin' : '/'), 600);
      }
    } catch (error) {
      setSubmitMessage(error.message);
      setIsError(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface-base text-ink-primary font-sans flex flex-col">

      {/* Anh nen toan man hinh */}
      <div className="fixed inset-0 z-0">
        <img
          src={BACKDROPS[1]}
          alt=""
          className="w-full h-full object-cover opacity-20 dark:opacity-40"
          onError={(e) => { e.target.style.display = 'none'; }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-surface-base via-surface-base/80 to-surface-base/55 dark:from-black dark:via-black/70 dark:to-black/40" />
        <div className="absolute inset-0 bg-gradient-to-r from-surface-base/85 via-transparent to-surface-base/65 dark:from-black/80 dark:via-transparent dark:to-black/60" />
      </div>

      <header className="relative z-20 px-6 sm:px-12 py-5 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5 group">
          <img
            src={logoMark}
            alt="MovieLoom"
            className="w-9 h-9 rounded-lg object-cover shrink-0 shadow-md ring-1 ring-black/10 dark:ring-white/10 group-hover:scale-105 transition-transform"
          />
          <span className="text-xl font-black tracking-wide text-ink-primary">
            Movie<span className="text-brand-text">Loom</span>
          </span>
        </Link>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
            className="p-2 rounded-lg bg-surface-elevated/80 border border-line-subtle text-ink-muted hover:text-ink-primary transition cursor-pointer"
          >
            {isDark ? <Sun size={16} className="text-[#ffb800]" /> : <Moon size={16} className="text-slate-700" />}
          </button>
          <Link
            to="/"
            className="text-sm text-ink-muted hover:text-ink-primary transition hidden sm:block"
          >
            ← Về trang chủ
          </Link>
        </div>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-[400px]">

          {/* Khung form dang nhap va dang ky */}
          <div className="bg-surface-elevated/92 dark:bg-black/75 backdrop-blur-md rounded-2xl px-8 py-10 sm:px-10 shadow-2xl border border-line-subtle">

            <h1 className="text-2xl sm:text-3xl font-bold text-ink-primary mb-1">
              {isRegisterMode ? 'Tạo tài khoản' : 'Đăng nhập'}
            </h1>
            <p className="text-sm text-ink-muted mb-7">
              {isRegisterMode
                ? 'Tham gia để lưu watchlist và nhận gợi ý phim cá nhân.'
                : 'Chào mừng trở lại. Tiếp tục hành trình điện ảnh của bạn.'}
            </p>

            <form onSubmit={handleSubmit} className="space-y-4">

              {isRegisterMode && (
                <div>
                  <label htmlFor="fullName" className="block text-xs font-semibold text-ink-secondary mb-1.5">
                    Họ và tên
                  </label>
                  <input
                    id="fullName"
                    name="fullName"
                    autoComplete="name"
                    value={formData.fullName}
                    onChange={handleChange}
                    required
                    placeholder="Nguyễn Văn A"
                    className="w-full bg-surface-overlay/70 border border-line-strong rounded-lg px-4 py-2.5 text-sm text-ink-primary placeholder-ink-muted focus:outline-none focus:border-brand-border focus:bg-surface-elevated transition"
                  />
                </div>
              )}

              <div>
                <label htmlFor="email" className="block text-xs font-semibold text-ink-secondary mb-1.5">
                  Email
                </label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={formData.email}
                  onChange={handleChange}
                  required
                  placeholder="ban@email.com"
                  className="w-full bg-surface-overlay/70 border border-line-strong rounded-lg px-4 py-2.5 text-sm text-ink-primary placeholder-ink-muted focus:outline-none focus:border-brand-border focus:bg-surface-elevated transition"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="password" className="text-xs font-semibold text-ink-secondary">
                    Mật khẩu
                  </label>
                  {!isRegisterMode && (
                    <a href="#" className="text-xs text-ink-muted hover:text-brand-text transition">
                      Quên mật khẩu?
                    </a>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={isRegisterMode ? 'new-password' : 'current-password'}
                    value={formData.password}
                    onChange={handleChange}
                    required
                    minLength={6}
                    placeholder="Tối thiểu 6 ký tự"
                    className="w-full bg-surface-overlay/70 border border-line-strong rounded-lg px-4 pr-11 py-2.5 text-sm text-ink-primary placeholder-ink-muted focus:outline-none focus:border-brand-border focus:bg-surface-elevated transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(p => !p)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary transition"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {isRegisterMode && (
                <div>
                  <label htmlFor="confirmPassword" className="block text-xs font-semibold text-ink-secondary mb-1.5">
                    Xác nhận mật khẩu
                  </label>
                  <input
                    id="confirmPassword"
                    name="confirmPassword"
                    type="password"
                    autoComplete="new-password"
                    value={formData.confirmPassword}
                    onChange={handleChange}
                    required
                    minLength={6}
                    placeholder="Nhập lại mật khẩu"
                    className="w-full bg-surface-overlay/70 border border-line-strong rounded-lg px-4 py-2.5 text-sm text-ink-primary placeholder-ink-muted focus:outline-none focus:border-brand-border focus:bg-surface-elevated transition"
                  />
                </div>
              )}

              {submitMessage && (
                <p className={`text-xs px-3 py-2.5 rounded-lg border ${isError
                    ? 'bg-red-500/10 border-red-500/30 text-red-600 dark:text-red-400'
                    : 'bg-brand-soft border-brand-border text-brand-text'
                  }`}>
                  {submitMessage}
                </p>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full mt-1 py-3 rounded-lg bg-[#ffb800] hover:bg-[#ffc72c] text-[#09090A] font-bold text-sm disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                {isSubmitting
                  ? 'Đang xử lý...'
                  : isRegisterMode ? 'Tạo tài khoản' : 'Đăng nhập'}
              </button>
            </form>

            <p className="text-sm text-ink-muted mt-6 text-center">
              {isRegisterMode ? 'Đã có tài khoản?' : 'Chưa có tài khoản?'}{' '}
              <Link
                to={isRegisterMode ? '/login' : '/register'}
                className="text-ink-primary font-semibold hover:text-brand-text transition"
              >
                {isRegisterMode ? 'Đăng nhập' : 'Đăng ký miễn phí'}
              </Link>
            </p>
          </div>
        </div>
      </main>

      <Footer variant="minimal" />
    </div>
  );
}
