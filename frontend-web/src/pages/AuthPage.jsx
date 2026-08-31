import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { apiUrl } from '../config/api';

// Backdrop images for the cinematic background (TMDB / Unsplash stills)
const BACKDROPS = [
  'https://image.tmdb.org/t/p/original/xJWPZIYOEFIjZpBL7volatile7c.jpg',
  'https://images.unsplash.com/photo-1536440136628-849c177e76a1?q=80&w=1450&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?q=80&w=1450&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1518676590629-3dcbd9c5a5c9?q=80&w=1450&auto=format&fit=crop',
];

export default function AuthPage({ mode = 'login' }) {
  const isRegisterMode = mode === 'register';
  const navigate = useNavigate();

  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState('');
  const [isError, setIsError] = useState(false);
  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    password: '',
    confirmPassword: ''
  });

  // Pick a random backdrop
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
    <div className="min-h-screen bg-black text-white font-sans flex flex-col">

      {/* ── Full-screen cinematic backdrop ── */}
      <div className="fixed inset-0 z-0">
        <img
          src={BACKDROPS[1]}
          alt=""
          className="w-full h-full object-cover opacity-40"
          onError={(e) => { e.target.style.display = 'none'; }}
        />
        {/* Multi-layer gradient for readability */}
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/70 to-black/40" />
        <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-transparent to-black/60" />
      </div>

      {/* ── Top nav bar ── */}
      <header className="relative z-20 px-6 sm:px-12 py-5 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5 group">
          {/* Logo mark */}
          <div className="w-8 h-8 rounded bg-[#ffb800] flex items-center justify-center shrink-0">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M2 3h2.5L6 6H2V3zM6.5 3h3L11 6H7.5L6.5 3zM11.5 3H14v3h-3.5l1-3zM2 7h12v6H2V7z" fill="#0a0a0a"/>
            </svg>
          </div>
          <span className="text-xl font-black tracking-wide text-white">
            Movie<span className="text-[#ffb800]">Loom</span>
          </span>
        </Link>

        <Link
          to="/"
          className="text-sm text-slate-400 hover:text-white transition hidden sm:block"
        >
          ← Về trang chủ
        </Link>
      </header>

      {/* ── Main content ── */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-[400px]">

          {/* Form card — semi-transparent, blurred */}
          <div className="bg-black/75 backdrop-blur-md rounded-2xl px-8 py-10 sm:px-10 shadow-2xl border border-white/[0.06]">

            <h1 className="text-2xl sm:text-3xl font-bold text-white mb-1">
              {isRegisterMode ? 'Tạo tài khoản' : 'Đăng nhập'}
            </h1>
            <p className="text-sm text-slate-400 mb-7">
              {isRegisterMode
                ? 'Tham gia để lưu watchlist và nhận gợi ý phim cá nhân.'
                : 'Chào mừng trở lại. Tiếp tục hành trình điện ảnh của bạn.'}
            </p>

            <form onSubmit={handleSubmit} className="space-y-4">

              {/* Full name (register only) */}
              {isRegisterMode && (
                <div>
                  <label htmlFor="fullName" className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Họ và tên
                  </label>
                  <input
                    id="fullName"
                    name="fullName"
                    value={formData.fullName}
                    onChange={handleChange}
                    required
                    placeholder="Nguyễn Văn A"
                    className="w-full bg-white/[0.07] border border-white/[0.12] rounded-lg px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#ffb800]/70 focus:bg-white/[0.10] transition"
                  />
                </div>
              )}

              {/* Email */}
              <div>
                <label htmlFor="email" className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Email
                </label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  value={formData.email}
                  onChange={handleChange}
                  required
                  placeholder="ban@email.com"
                  className="w-full bg-white/[0.07] border border-white/[0.12] rounded-lg px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#ffb800]/70 focus:bg-white/[0.10] transition"
                />
              </div>

              {/* Password */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="password" className="text-xs font-semibold text-slate-300">
                    Mật khẩu
                  </label>
                  {!isRegisterMode && (
                    <a href="#" className="text-xs text-slate-400 hover:text-[#ffb800] transition">
                      Quên mật khẩu?
                    </a>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    value={formData.password}
                    onChange={handleChange}
                    required
                    minLength={6}
                    placeholder="Tối thiểu 6 ký tự"
                    className="w-full bg-white/[0.07] border border-white/[0.12] rounded-lg px-4 pr-11 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#ffb800]/70 focus:bg-white/[0.10] transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(p => !p)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {/* Confirm password (register only) */}
              {isRegisterMode && (
                <div>
                  <label htmlFor="confirmPassword" className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Xác nhận mật khẩu
                  </label>
                  <input
                    id="confirmPassword"
                    name="confirmPassword"
                    type="password"
                    value={formData.confirmPassword}
                    onChange={handleChange}
                    required
                    minLength={6}
                    placeholder="Nhập lại mật khẩu"
                    className="w-full bg-white/[0.07] border border-white/[0.12] rounded-lg px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#ffb800]/70 focus:bg-white/[0.10] transition"
                  />
                </div>
              )}

              {/* Status message */}
              {submitMessage && (
                <p className={`text-xs px-3 py-2.5 rounded-lg border ${
                  isError
                    ? 'bg-red-500/10 border-red-500/30 text-red-400'
                    : 'bg-[#ffb800]/10 border-[#ffb800]/30 text-[#ffd34d]'
                }`}>
                  {submitMessage}
                </p>
              )}

              {/* Submit */}
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full mt-1 py-3 rounded-lg bg-[#ffb800] text-black font-bold text-sm hover:brightness-110 disabled:opacity-60 disabled:cursor-not-allowed transition-all duration-200 shadow-lg shadow-[#ffb800]/20"
              >
                {isSubmitting
                  ? 'Đang xử lý...'
                  : isRegisterMode ? 'Tạo tài khoản' : 'Đăng nhập'}
              </button>
            </form>

            {/* Switch mode */}
            <p className="text-sm text-slate-500 mt-6 text-center">
              {isRegisterMode ? 'Đã có tài khoản?' : 'Chưa có tài khoản?'}{' '}
              <Link
                to={isRegisterMode ? '/login' : '/register'}
                className="text-white font-semibold hover:text-[#ffb800] transition"
              >
                {isRegisterMode ? 'Đăng nhập' : 'Đăng ký miễn phí'}
              </Link>
            </p>
          </div>
        </div>
      </main>

      {/* ── Footer ── */}
      <footer className="relative z-10 text-center pb-6 px-4">
        <p className="text-xs text-slate-700">
          © 2026 MovieLoom · All Rights Reserved
        </p>
      </footer>
    </div>
  );
}
