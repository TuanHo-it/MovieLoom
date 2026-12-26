import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import logoMark from '../assets/logo-mark.png';
import { getValidToken } from '../utils/authHelper';

const DISCOVERY_LINKS = [
  { label: 'Trang chủ', to: '/' },
  { label: 'Tất cả phim', to: '/movies' },
  { label: 'Đã phát hành', to: '/movies?status=released' },
  { label: 'Sắp chiếu', to: '/movies?status=upcoming' },
  { label: 'Đánh giá cao', to: '/movies?sortBy=voteAverage' },
];

export default function Footer({ variant = 'default' }) {
  const [isAuthenticated, setIsAuthenticated] = useState(() => Boolean(getValidToken()));

  useEffect(() => {
    const syncAuth = () => setIsAuthenticated(Boolean(getValidToken()));
    window.addEventListener('auth-change', syncAuth);
    window.addEventListener('storage', syncAuth);
    return () => {
      window.removeEventListener('auth-change', syncAuth);
      window.removeEventListener('storage', syncAuth);
    };
  }, []);

  if (variant === 'minimal') {
    return (
      <footer className="relative z-10 mt-auto w-full py-6 px-4 text-center font-sans">
        <p className="text-xs text-ink-muted tabular-nums">
          © 2026{' '}
          <span className="font-display font-bold text-ink-primary">
            Movie<span className="text-brand-text">Loom</span>
          </span>{' '}
          · Khám phá phim hợp gu &amp; đặt vé trực tuyến
        </p>
      </footer>
    );
  }

  return (
    <footer className="relative z-10 mt-auto w-full border-t border-line-subtle bg-surface-base py-8 sm:py-10 font-sans">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col lg:flex-row items-center justify-between gap-5 text-xs text-ink-muted">
        <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-3 text-center sm:text-left">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm font-display font-black tracking-tight text-ink-primary group"
          >
            <img
              src={logoMark}
              alt="MovieLoom"
              className="w-6 h-6 rounded-md object-cover shrink-0 ring-1 ring-black/10 dark:ring-white/10 group-hover:scale-105 transition-transform"
            />
            <span>
              Movie<span className="text-brand-text">Loom</span>
            </span>
          </Link>
          <span className="hidden sm:inline text-line-strong" aria-hidden="true">•</span>
          <span>Khám phá phim hợp gu &amp; đặt vé trực tuyến</span>
        </div>

        <nav
          aria-label="Liên kết chân trang"
          className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2"
        >
          {DISCOVERY_LINKS.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              className="text-ink-muted hover:text-ink-primary transition-colors"
            >
              {link.label}
            </Link>
          ))}
          {isAuthenticated && (
            <>
              <Link to="/my-tickets" className="text-ink-muted hover:text-ink-primary transition-colors">
                Vé của tôi
              </Link>
              <Link to="/profile" className="text-ink-muted hover:text-ink-primary transition-colors">
                Hồ sơ
              </Link>
            </>
          )}
        </nav>

        <p className="text-xs text-ink-muted tabular-nums shrink-0">
          © 2026 MovieLoom
        </p>
      </div>
    </footer>
  );
}
