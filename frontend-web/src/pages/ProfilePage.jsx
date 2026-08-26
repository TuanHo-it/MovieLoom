import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Bookmark, Check, Heart, LogOut, Play, User } from 'lucide-react';
import Navbar from '../components/Navbar';

function ProfileMovieSection({ icon: Icon, title, subtitle, accentClass, emptyText, actionText }) {
  return (
    <section className="font-sans">
      <div className="flex items-end justify-between gap-4 mb-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg sm:text-xl font-bold text-white tracking-tight">
            <span className={`w-1.5 h-4 rounded-sm ${accentClass}`} />
            <Icon className="w-4 h-4 text-[#ffb800]" />
            {title}
            <span className="text-xs text-[#828290] font-mono font-medium ml-2">00 phim</span>
          </h2>
          <p className="text-xs text-gray-400 mt-0.5 ml-3.5">{subtitle}</p>
        </div>
      </div>

      <div className="h-px bg-gradient-to-r from-[#FFB800]/30 via-white/5 to-transparent mb-4" />
      <div className="min-h-32 rounded-2xl border border-dashed border-white/10 bg-[#101014]/70 flex flex-col items-center justify-center text-center px-5 py-7">
        <div className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center mb-3">
          <Icon className="w-5 h-5 text-[#ffb800]" />
        </div>
        <p className="text-sm font-semibold text-gray-300">{emptyText}</p>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 mt-3 text-xs font-bold text-cyan-300 hover:text-white transition"
        >
          <Play className="w-3.5 h-3.5 fill-current" /> {actionText}
        </Link>
      </div>
    </section>
  );
}

export default function ProfilePage() {
  const navigate = useNavigate();
  const [authUser] = useState(() => JSON.parse(localStorage.getItem('authUser') || '{}'));

  useEffect(() => {
    if (!localStorage.getItem('authToken')) {
      navigate('/login', { replace: true });
    }
  }, [navigate]);

  const handleLogout = () => {
    localStorage.removeItem('authToken');
    localStorage.removeItem('authUser');
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-[#09090A] text-white font-sans selection:bg-[#ffb800] selection:text-[#09090A]">
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-10">
        <Link to="/" className="inline-flex items-center gap-2 text-xs font-mono text-gray-400 hover:text-[#ffb800] transition">
          <ArrowLeft className="w-4 h-4" /> Về trang chủ
        </Link>

        <section className="rounded-3xl border border-white/10 bg-gradient-to-br from-[#17171c] to-[#101014] p-6 sm:p-8 shadow-2xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-cyan-500 to-blue-600 flex items-center justify-center shadow-lg shadow-cyan-500/20">
                <User className="w-8 h-8" />
              </div>
              <div>
                <p className="text-xs uppercase tracking-wider text-[#ffb800] font-bold">MovieStream Account</p>
                <h1 className="text-2xl font-black mt-1">{authUser.fullName || 'Người dùng'}</h1>
                <p className="text-sm text-gray-400 mt-1">{authUser.email || 'Chưa có email'}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-400/30 px-4 py-2 text-sm font-bold text-red-300 hover:bg-red-400/10 transition"
            >
              <LogOut className="w-4 h-4" /> Đăng xuất
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-4 mt-8 pt-6 border-t border-white/10">
            <div className="rounded-xl bg-white/[0.03] border border-white/5 p-3 sm:p-4">
              <p className="text-[10px] uppercase tracking-wider text-gray-500 font-mono">Watchlist</p>
              <p className="text-xl font-black text-[#ffb800] mt-1">00</p>
            </div>
            <div className="rounded-xl bg-white/[0.03] border border-white/5 p-3 sm:p-4">
              <p className="text-[10px] uppercase tracking-wider text-gray-500 font-mono">Đã xem</p>
              <p className="text-xl font-black text-cyan-300 mt-1">00</p>
            </div>
            <div className="rounded-xl bg-white/[0.03] border border-white/5 p-3 sm:p-4">
              <p className="text-[10px] uppercase tracking-wider text-gray-500 font-mono">Đã thích</p>
              <p className="text-xl font-black text-rose-300 mt-1">00</p>
            </div>
          </div>
        </section>

        <div className="space-y-10">
          <ProfileMovieSection
            icon={Bookmark}
            title="Watchlist"
            subtitle="Những bộ phim bạn muốn xem trong thời gian tới"
            accentClass="bg-[#ffb800]"
            emptyText="Watchlist của bạn đang trống"
            actionText="Khám phá phim để thêm vào Watchlist"
          />
          <div className="h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
          <ProfileMovieSection
            icon={Check}
            title="Phim đã xem"
            subtitle="Lịch sử những tác phẩm bạn đã thưởng thức"
            accentClass="bg-cyan-400"
            emptyText="Bạn chưa đánh dấu phim nào đã xem"
            actionText="Tìm một bộ phim để bắt đầu"
          />
          <div className="h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
          <ProfileMovieSection
            icon={Heart}
            title="Phim đã thích"
            subtitle="Những bộ phim được bạn lưu lại bằng một trái tim"
            accentClass="bg-rose-400"
            emptyText="Bạn chưa có phim yêu thích"
            actionText="Khám phá các phim nổi bật"
          />
        </div>
      </main>
    </div>
  );
}
