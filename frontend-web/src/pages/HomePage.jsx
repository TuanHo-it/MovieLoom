import React, { useState, useEffect } from 'react';
import Navbar from '../components/Navbar';
import HeroBanner from '../components/HeroBanner';
import MovieRow from '../components/MovieRow';
import ChatBot from '../components/ChatBot';
import Top10Row from '../components/Top10Row';
import { HeroBannerSkeleton, Top10RowSkeleton, MovieRowSkeleton } from '../components/skeleton/MovieSkeletons';
import { useNavigate } from 'react-router-dom';
import { apiUrl } from '../config/api';
import HybridRecommendationRow from '../components/HybridRecommendationRow';
export default function HomePage() {
  const [top10Movies, setTop10Movies] = useState([]);
  const [upcomingMovies, setUpcomingMovies] = useState([]);
  const [classicMovies, setClassicMovies] = useState([]);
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
        // Goi song song Top 10, Upcoming va danh sach Phim Kinh Dien diem cao tu Spring Boot
        const [top10Res, upcomingRes, classicsRes] = await Promise.all([
          fetch(apiUrl('/api/v1/movies/top10')),
          fetch(apiUrl('/api/v1/movies/upcoming')),
          fetch(apiUrl('/api/v1/movies?status=released&sortBy=voteAverage&order=desc&page=0&size=80'))
        ]);

        if (!top10Res.ok || !upcomingRes.ok || !classicsRes.ok) {
          throw new Error('Lỗi khi tải dữ liệu từ máy chủ.');
        }

        const top10Data = await top10Res.json();
        const upcomingData = await upcomingRes.json();
        const classicsPage = await classicsRes.json();
        const rawClassics = Array.isArray(classicsPage?.content) ? classicsPage.content : [];

        const top10Ids = new Set((top10Data || []).map((m) => m.id));
        const releasedCandidates = rawClassics.filter((movie) => {
          const isUpcoming = (movie.status || '').toLowerCase() === 'upcoming';
          const releaseDate = movie.releaseDate || movie.release_date;
          const isFuture = releaseDate && new Date(releaseDate) > new Date();
          return !isUpcoming && !isFuture && !top10Ids.has(movie.id);
        });

        // Uu tien cac tac pham kinh dien noi tieng (popularity >= 30) de tranh phim it luot vote
        const acclaimedClassics = releasedCandidates.filter(
          (movie) => Number(movie.popularity || 0) >= 20
        );
        const finalClassics = (acclaimedClassics.length >= 12 ? acclaimedClassics : releasedCandidates).slice(0, 12);

        setTop10Movies(top10Data);
        setUpcomingMovies(upcomingData);
        setClassicMovies(finalClassics);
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

        {/* HANG Top 10 thinh hanh */}
        <Top10Row
          title="Top 10 trên MovieLoom tuần này"
          subtitle="Bảng xếp hạng dựa trên lượng tương tác và độ hot của phim"
          movies={top10Movies}
          onSelectMovie={handleSelectMovie}
          viewAllLink="/movies?sortBy=popularity"
        />

        <div className="h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />

        {/* Hang goi Y lai trong so thich ung dong: Adaptive Weighted Hybrid Recommendation */}
        <HybridRecommendationRow />

        <div className="h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />


        {/* HANG Sap Chieu (Coming Soon) */}
        <MovieRow
          title="Sắp Chiếu & Được Mong Chờ"
          subtitle="Những tác phẩm điện ảnh bom tấn sắp ra mắt trong thời gian tới"
          rowType="coming"
          movies={upcomingMovies}
          onSelectMovie={handleSelectMovie}
          viewAllLink="/movies?status=upcoming"
        />

        <div className="h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />

        {/* HANG Bo suu tap kinh dien (Da loc bo phim sap chieu) */}
        <MovieRow
          title="Bộ Sưu Tập Kinh Điển Được Yêu Thích"
          subtitle="Những tác phẩm điện ảnh xuất sắc được đánh giá cao trong kho dữ liệu"
          rowType="classic"
          movies={classicMovies}
          onSelectMovie={handleSelectMovie}
          viewAllLink="/movies?status=released&sortBy=voteAverage"
        />
      </div>

      {/* ChatBot Goi Y Phim AI */}
      <ChatBot onSelectMovie={handleSelectMovie} />

      <footer className="relative border-t border-white/10 bg-[#09090A] py-8 px-6 text-center">
        <p className="font-mono text-xs tracking-wide text-[#828290]">
          © 2026 MOVIESTREAM — RECOMMENDATION ENGINE · AI VECTOR SEARCH &amp; RAG
        </p>
      </footer>
    </div>
  );
}