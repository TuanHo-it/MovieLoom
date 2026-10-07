import React, { useState, useEffect } from 'react';
import Navbar from '../components/Navbar';
import HeroBanner from '../components/HeroBanner';
import MovieRow from '../components/MovieRow';
import ChatBot from '../components/ChatBot';
import Top10Row from '../components/Top10Row';
import { HeroBannerSkeleton, Top10RowSkeleton, MovieRowSkeleton } from '../components/skeleton/MovieSkeletons';
import { useNavigate } from 'react-router-dom';
import { apiUrl } from '../config/api';
import { getValidToken } from '../utils/authHelper';
import CollaborativeRecommendationRow from '../components/CollaborativeRecommendationRow';
import HybridRecommendationRow from '../components/HybridRecommendationRow';
export default function HomePage() {
  const [top10Movies, setTop10Movies] = useState([]);
  const [upcomingMovies, setUpcomingMovies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const navigate = useNavigate();

  const handleSelectMovie = (movie) => {
    if (movie && (movie.id || movie.movie_id)) {
      navigate(`/movie/${movie.id || movie.movie_id}`);
    }
  };

  useEffect(() => {
    const fetchHomeData = async () => {
      try {
        setLoading(true);
        // Goi song song ca Top 10 va Upcoming tu Spring Boot
        const [top10Res, upcomingRes] = await Promise.all([
          fetch(apiUrl('/api/v1/movies/top10')),
          fetch(apiUrl('/api/v1/movies/upcoming'))
        ]);

        if (!top10Res.ok || !upcomingRes.ok) {
          throw new Error('Lỗi khi tải dữ liệu từ máy chủ.');
        }

        const top10Data = await top10Res.json();
        const upcomingData = await upcomingRes.json();

        setTop10Movies(top10Data);
        setUpcomingMovies(upcomingData);
      } catch (err) {
        console.error('Fetch home movies error:', err);
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    fetchHomeData();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen relative bg-[#09090A] text-white font-sans selection:bg-[#ffb800] selection:text-[#09090A]">
        <Navbar />
        <HeroBannerSkeleton />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 relative z-20 pb-16 space-y-12">
          <Top10RowSkeleton />
          <div className="h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
          <MovieRowSkeleton titleWidth="w-64" subtitleWidth="w-80" />
          <div className="h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
          <MovieRowSkeleton titleWidth="w-72" subtitleWidth="w-96" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-[#09090A] text-red-400 flex items-center justify-center font-mono">
        Lỗi kết nối máy chủ: {error}
      </div>
    );
  }

  // Loc loai bo cac phim sap chieu khoi danh sach phim kinh dien da chieu
  const classicMovies = top10Movies.filter((movie) => {
    const isUpcoming = (movie.status || '').toLowerCase() === 'upcoming';
    const releaseDate = movie.releaseDate || movie.release_date;
    const isFuture = releaseDate && new Date(releaseDate) > new Date();
    return !isUpcoming && !isFuture;
  });

  const isLoggedIn = !!getValidToken();

  return (
    <div className="min-h-screen relative bg-[#09090A] text-white font-sans selection:bg-[#ffb800] selection:text-[#09090A]">
      <Navbar />

      {/* Hero Banner Billboard */}
      <HeroBanner
        movies={top10Movies}
        onSelectMovie={handleSelectMovie}
        onOpenTrailer={handleSelectMovie}
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 relative z-20 pb-16 space-y-12">

        {/* HÀNG 1: Top 10 thịnh hành */}
        <Top10Row
          title="Top 10 trên MovieLoom tuần này"
          subtitle="Bảng xếp hạng dựa trên lượng tương tác và độ hot của phim"
          movies={top10Movies}
          onSelectMovie={handleSelectMovie}
          viewAllLink="/movies?sortBy=popularity"
        />

        <div className="h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />

        {/* HÀNG GỢI Ý LAI: Hybrid Recommendation System */}
        <div className="home-page">
          <HybridRecommendationRow />
        </div>

        <div className="h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />

        {/* HÀNG GỢI Ý CỘNG ĐỒNG: Collaborative Filtering */}
        <div className="home-page">
          {/* Chỉ hiển thị hàng gợi ý CF khi người dùng ĐÃ ĐĂNG NHẬP */}
          {isLoggedIn && (
            <CollaborativeRecommendationRow />
          )}
        </div>

        {/* HÀNG 2: Sắp Chiếu (Coming Soon) */}
        <MovieRow
          title="Sắp Chiếu & Được Mong Chờ"
          subtitle="Những tác phẩm điện ảnh bom tấn sắp ra mắt trong thời gian tới"
          rowType="coming"
          movies={upcomingMovies}
          onSelectMovie={handleSelectMovie}
          viewAllLink="/movies?status=upcoming"
        />

        <div className="h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />

        {/* HÀNG 3: Bộ sưu tập kinh điển (Đã lọc bỏ phim sắp chiếu) */}
        <MovieRow
          title="Bộ Sưu Tập Kinh Điển Được Yêu Thích"
          subtitle="Những tác phẩm điện ảnh xuất sắc được đánh giá cao trong kho dữ liệu"
          rowType="classic"
          movies={classicMovies.slice(3, 12)}
          onSelectMovie={handleSelectMovie}
          viewAllLink="/movies?status=released&sortBy=voteAverage"
        />
      </div>

      {/* ChatBot Gợi Ý Phim AI */}
      <ChatBot onSelectMovie={handleSelectMovie} />

      <footer className="relative border-t border-white/10 bg-[#09090A] py-8 px-6 text-center">
        <p className="font-mono text-xs tracking-wide text-[#828290]">
          © 2026 MOVIESTREAM — RECOMMENDATION ENGINE · AI VECTOR SEARCH &amp; RAG
        </p>
      </footer>
    </div>
  );
}