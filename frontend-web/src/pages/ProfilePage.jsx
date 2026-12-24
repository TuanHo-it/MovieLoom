import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Bookmark, Check, Heart, LogOut, Play, User } from 'lucide-react';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import { apiUrl } from '../config/api';
import { getValidToken, handleAuthError, logoutUser } from '../utils/authHelper';
import MovieRowCard from '../components/MovieRowCard';
import { MovieRowSkeleton } from '../components/skeleton/MovieSkeletons';

function ProfileMovieSection({ icon: Icon, title, subtitle, accentClass, emptyText, actionText, movies = [] }) {
  return (
    <section className="font-sans">
      <div className="flex items-end justify-between gap-4 mb-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg sm:text-xl font-bold text-ink-primary tracking-tight">
            <span className={`w-1.5 h-4 rounded-sm ${accentClass}`} />
            <Icon className="w-4 h-4 text-brand-text" />
            {title}
            <span className="text-xs text-ink-muted font-mono font-medium ml-2">{movies.length} phim</span>
          </h2>
          <p className="text-xs text-ink-muted mt-0.5 ml-3.5">{subtitle}</p>
        </div>
      </div>

      <div className="h-px bg-gradient-to-r from-[#FFB800]/30 via-line-subtle to-transparent mb-4" />

      {movies.length === 0 ? (
        <div className="min-h-32 rounded-2xl border border-dashed border-line-strong bg-surface-elevated/70 flex flex-col items-center justify-center text-center px-5 py-7">
          <div className="w-10 h-10 rounded-xl bg-surface-subtle border border-line-subtle flex items-center justify-center mb-3">
            <Icon className="w-5 h-5 text-brand-text" />
          </div>
          <p className="text-sm font-semibold text-ink-secondary">{emptyText}</p>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 mt-3 text-xs font-bold text-cyan-600 dark:text-cyan-300 hover:text-ink-primary transition"
          >
            <Play className="w-3.5 h-3.5 fill-current" /> {actionText}
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
          {movies.map(movie => (
            <MovieRowCard key={movie.id} movie={movie} />
          ))}
        </div>
      )}
    </section>
  );
}

export default function ProfilePage() {
  const navigate = useNavigate();
  const [authUser] = useState(() => JSON.parse(localStorage.getItem('authUser') || '{}'));
  const [watchlist, setWatchlist] = useState([]);
  const [watchHistory, setWatchHistory] = useState([]);
  const [favorites, setFavorites] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const ensureAuth = () => {
      if (!getValidToken()) {
        navigate('/login', { replace: true });
      }
    };
    ensureAuth();
    window.addEventListener('auth-change', ensureAuth);
    return () => window.removeEventListener('auth-change', ensureAuth);
  }, [navigate]);

  useEffect(() => {
    const fetchUserData = async () => {
      const authToken = getValidToken();
      if (!authToken) return;

      setLoading(true);
      try {
        const [watchlistRes, historyRes, favoritesRes] = await Promise.all([
          fetch(apiUrl('/api/v1/user/watchlist'), {
            headers: { 'Authorization': `Bearer ${authToken}` }
          }),
          fetch(apiUrl('/api/v1/user/watch-history'), {
            headers: { 'Authorization': `Bearer ${authToken}` }
          }),
          fetch(apiUrl('/api/v1/user/favorites'), {
            headers: { 'Authorization': `Bearer ${authToken}` }
          })
        ]);

        if (handleAuthError(watchlistRes) || handleAuthError(historyRes) || handleAuthError(favoritesRes)) {
          navigate('/login', { replace: true });
          return;
        }

        if (watchlistRes.ok) {
          const data = await watchlistRes.json();
          setWatchlist(Array.isArray(data) ? data : []);
        }
        if (historyRes.ok) {
          const data = await historyRes.json();
          setWatchHistory(Array.isArray(data) ? data : []);
        }
        if (favoritesRes.ok) {
          const data = await favoritesRes.json();
          setFavorites(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        console.error('Error fetching user data:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchUserData();
  }, [navigate]);

  const handleLogout = () => {
    logoutUser();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen flex flex-col bg-surface-base text-ink-primary font-sans selection:bg-[#ffb800] selection:text-[#09090A]">
      <Navbar />
      <main className="w-full flex-1 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-10">
        <Link to="/" className="inline-flex items-center gap-2 text-xs font-mono text-ink-muted hover:text-brand-text transition">
          <ArrowLeft className="w-4 h-4" /> Về trang chủ
        </Link>

        <section className="rounded-3xl border border-line-subtle bg-surface-elevated dark:bg-gradient-to-br dark:from-[#17171c] dark:to-[#101014] p-6 sm:p-8 shadow-xl light:shadow-black/5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-brand-soft border border-brand-border text-brand-text flex items-center justify-center">
                <User className="w-8 h-8" />
              </div>
              <div>
                <p className="text-xs uppercase tracking-wider text-brand-text font-bold">MovieLoom Account</p>
                <h1 className="text-2xl font-black mt-1 text-ink-primary">{authUser.fullName || 'Người dùng'}</h1>
                <p className="text-sm text-ink-muted mt-1">{authUser.email || 'Chưa có email'}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 px-4 py-2 text-sm font-bold text-red-600 dark:text-red-400 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" /> Đăng xuất
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-4 mt-8 pt-6 border-t border-line-subtle">
            <div className="rounded-xl bg-surface-subtle border border-line-subtle p-3 sm:p-4">
              <p className="text-[10px] uppercase tracking-wider text-ink-muted font-mono">Watchlist</p>
              <p className="text-xl font-black text-brand-text mt-1">{watchlist.length}</p>
            </div>
            <div className="rounded-xl bg-surface-subtle border border-line-subtle p-3 sm:p-4">
              <p className="text-[10px] uppercase tracking-wider text-ink-muted font-mono">Đã xem</p>
              <p className="text-xl font-black text-cyan-600 dark:text-cyan-300 mt-1">{watchHistory.length}</p>
            </div>
            <div className="rounded-xl bg-surface-subtle border border-line-subtle p-3 sm:p-4">
              <p className="text-[10px] uppercase tracking-wider text-ink-muted font-mono">Yêu thích</p>
              <p className="text-xl font-black text-red-600 dark:text-red-400 mt-1">{favorites.length}</p>
            </div>
          </div>
        </section>

        {loading ? (
          <div className="space-y-10">
            <MovieRowSkeleton titleWidth="w-48" subtitleWidth="w-72" count={6} />
            <div className="h-px bg-gradient-to-r from-transparent via-line-subtle to-transparent" />
            <MovieRowSkeleton titleWidth="w-48" subtitleWidth="w-72" count={6} />
          </div>
        ) : (
          <div className="space-y-10">
            <ProfileMovieSection
              icon={Heart}
              title="Phim yêu thích"
              subtitle="Những bộ phim bạn yêu thích nhất"
              accentClass="bg-red-400"
              emptyText="Bạn chưa thêm phim yêu thích nào"
              actionText="Khám phá phim để thêm vào danh sách yêu thích"
              movies={favorites}
            />
            <div className="h-px bg-gradient-to-r from-transparent via-line-subtle to-transparent" />
            <ProfileMovieSection
              icon={Bookmark}
              title="Watchlist"
              subtitle="Những bộ phim bạn muốn xem trong thời gian tới"
              accentClass="bg-[#ffb800]"
              emptyText="Watchlist của bạn đang trống"
              actionText="Khám phá phim để thêm vào Watchlist"
              movies={watchlist}
            />
            <div className="h-px bg-gradient-to-r from-transparent via-line-subtle to-transparent" />
            <ProfileMovieSection
              icon={Check}
              title="Phim đã xem"
              subtitle="Lịch sử những tác phẩm bạn đã thưởng thức"
              accentClass="bg-cyan-400"
              emptyText="Bạn chưa đánh dấu phim nào đã xem"
              actionText="Tìm một bộ phim để bắt đầu"
              movies={watchHistory}
            />
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
