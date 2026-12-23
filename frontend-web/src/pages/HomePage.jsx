import React, { useState, useEffect, useCallback } from 'react';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import HeroBanner from '../components/HeroBanner';
import MovieRow from '../components/MovieRow';
import Top10Row from '../components/Top10Row';
import { HeroBannerSkeleton, Top10RowSkeleton, MovieRowSkeleton } from '../components/skeleton/MovieSkeletons';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, RotateCw } from 'lucide-react';
import { apiUrl } from '../config/api';
import HybridRecommendationRow from '../components/HybridRecommendationRow';

export default function HomePage() {
  const [heroFeaturedMovies, setHeroFeaturedMovies] = useState([]);
  const [top10Movies, setTop10Movies] = useState([]);
  const [upcomingMovies, setUpcomingMovies] = useState([]);
  const [classicMovies, setClassicMovies] = useState([]);
  const [hasHybridRow, setHasHybridRow] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const navigate = useNavigate();

  const handleSelectMovie = (movie) => {
    if (movie && (movie.id || movie.movie_id)) {
      navigate(`/movie/${movie.id || movie.movie_id}`);
    }
  };

  const fetchHomeData = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      // Goi song song Top 10, Upcoming va danh sach Phim Kinh Dien diem cao tu Spring Boot
      const [top10Settled, upcomingSettled, classicsSettled] = await Promise.allSettled([
        fetch(apiUrl('/api/v1/movies/top10')),
        fetch(apiUrl('/api/v1/movies/upcoming')),
        fetch(apiUrl('/api/v1/movies?status=released&sortBy=voteAverage&order=desc&page=0&size=80'))
      ]);

      let successCount = 0;
      let resolvedTop10 = [];

      if (top10Settled.status === 'fulfilled' && top10Settled.value.ok) {
        const top10Data = await top10Settled.value.json();
        resolvedTop10 = Array.isArray(top10Data) ? top10Data : [];
        setTop10Movies(resolvedTop10);
        successCount += 1;
      } else {
        setTop10Movies([]);
      }

      if (upcomingSettled.status === 'fulfilled' && upcomingSettled.value.ok) {
        const upcomingData = await upcomingSettled.value.json();
        setUpcomingMovies(Array.isArray(upcomingData) ? upcomingData : []);
        successCount += 1;
      } else {
        setUpcomingMovies([]);
      }

      if (classicsSettled.status === 'fulfilled' && classicsSettled.value.ok) {
        const classicsPage = await classicsSettled.value.json();
        const rawClassics = Array.isArray(classicsPage?.content) ? classicsPage.content : [];

        const top10Ids = new Set(resolvedTop10.map((m) => m.id));
        const releasedCandidates = rawClassics.filter((movie) => {
          const isUpcoming = (movie.status || '').toLowerCase() === 'upcoming';
          const releaseDate = movie.releaseDate || movie.release_date;
          const isFuture = releaseDate && new Date(releaseDate) > new Date();
          return !isUpcoming && !isFuture && !top10Ids.has(movie.id);
        });

        // Uu tien cac tac pham kinh dien noi tieng (popularity >= 20) de tranh phim it luot vote
        const acclaimedClassics = releasedCandidates.filter(
          (movie) => Number(movie.popularity || 0) >= 20
        );
        const candidatePool = acclaimedClassics.length >= 12 ? acclaimedClassics : releasedCandidates;

        // Tach rieng 6 phim co anh nen hoac trailer cho HeroBanner de khong trung lap voi Top 10 va Tuyển tập kinh điển
        const withBackdrop = candidatePool.filter(
          (m) => m.backdropPath || m.backdrop_path || m.trailerYoutubeKey || m.trailer_youtube_key
        );
        if (candidatePool.length >= 16 && withBackdrop.length >= 4) {
          const selectedHero = withBackdrop.slice(0, 6);
          const heroIds = new Set(selectedHero.map((m) => m.id));
          const remainingClassics = candidatePool.filter((m) => !heroIds.has(m.id)).slice(0, 12);
          setHeroFeaturedMovies(selectedHero);
          setClassicMovies(remainingClassics);
        } else {
          setHeroFeaturedMovies(withBackdrop.slice(0, 6));
          setClassicMovies(candidatePool.slice(0, 12));
        }
        successCount += 1;
      } else {
        setHeroFeaturedMovies([]);
        setClassicMovies([]);
      }

      if (successCount === 0) {
        setError('Chưa tải được danh sách phim. Vui lòng kiểm tra kết nối máy chủ rồi thử lại.');
      }
    } catch (err) {
      console.error('Fetch home movies error:', err);
      setError('Chưa tải được danh sách phim. Vui lòng kiểm tra kết nối máy chủ rồi thử lại.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHomeData();
  }, [fetchHomeData]);

  if (loading) {
    return (
      <div className="min-h-screen relative flex flex-col bg-surface-base text-ink-primary font-sans selection:bg-[#ffb800] selection:text-[#09090A]">
        <Navbar />
        <div className="flex-1 w-full">
          <HeroBannerSkeleton />
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 relative z-20 pb-16 space-y-12">
            <Top10RowSkeleton />
            <div className="h-px bg-gradient-to-r from-transparent via-line-subtle to-transparent" />
            <MovieRowSkeleton titleWidth="w-56" subtitleWidth="w-80" />
            <div className="h-px bg-gradient-to-r from-transparent via-line-subtle to-transparent" />
            <MovieRowSkeleton titleWidth="w-48" subtitleWidth="w-72" />
            <div className="h-px bg-gradient-to-r from-transparent via-line-subtle to-transparent" />
            <MovieRowSkeleton titleWidth="w-64" subtitleWidth="w-80" />
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex flex-col bg-surface-base text-ink-primary font-sans selection:bg-[#ffb800] selection:text-[#09090A]">
        <Navbar />
        <main className="flex-1 flex items-center justify-center px-4 py-16">
          <div className="max-w-md w-full rounded-2xl bg-surface-elevated border border-line-subtle p-6 sm:p-8 text-center shadow-2xl">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-500/10 border border-red-500/25 text-red-500 dark:text-red-400">
              <AlertCircle size={22} />
            </div>
            <h1 className="text-lg font-bold text-ink-primary">Không thể tải trang chủ</h1>
            <p className="mt-2 text-sm text-ink-muted leading-relaxed">
              {error}
            </p>
            <button
              type="button"
              onClick={fetchHomeData}
              className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-[#ffb800] hover:bg-[#ffd34d] text-[#09090A] font-bold text-sm px-5 py-2.5 transition-colors cursor-pointer"
            >
              <RotateCw size={16} />
              Thử lại
            </button>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  const heroMovies = heroFeaturedMovies.length >= 4
    ? heroFeaturedMovies
    : upcomingMovies.length >= 4
      ? upcomingMovies.slice(0, 6)
      : top10Movies.length > 0
        ? top10Movies
        : classicMovies;

  return (
    <div className="min-h-screen relative flex flex-col bg-surface-base text-ink-primary font-sans selection:bg-[#ffb800] selection:text-[#09090A]">
      <Navbar />

      <main className="flex-1 w-full">
        <h1 className="sr-only">MovieLoom — Khám phá phim hợp gu và đặt vé trực tuyến</h1>

        {heroMovies.length > 0 && (
          <HeroBanner
            movies={heroMovies}
            onSelectMovie={handleSelectMovie}
          />
        )}

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 relative z-20 pb-16 space-y-12">

        {/* Top 10 phim thinh hanh */}
        {top10Movies.length > 0 && (
          <Top10Row
            title="Bảng xếp hạng nổi bật tuần này"
            subtitle="10 bộ phim nhận được nhiều sự quan tâm và tương tác nhất trên MovieLoom"
            movies={top10Movies}
            onSelectMovie={handleSelectMovie}
            viewAllLink="/movies?sortBy=popularity"
          />
        )}

        {/* Goi y phim ca nhan hoa */}
        <HybridRecommendationRow
          showTopDivider={top10Movies.length > 0}
          onVisibilityChange={setHasHybridRow}
        />

        {/* Phim sap chieu */}
        {upcomingMovies.length > 0 && (
          <>
            {(top10Movies.length > 0 || hasHybridRow) && (
              <div className="h-px bg-gradient-to-r from-transparent via-line-subtle to-transparent" />
            )}
            <MovieRow
              title="Phim sắp ra rạp"
              subtitle="Những bộ phim mới sắp khởi chiếu trong thời gian tới"
              rowType="coming"
              movies={upcomingMovies}
              onSelectMovie={handleSelectMovie}
              viewAllLink="/movies?status=upcoming"
            />
          </>
        )}

        {/* Bo suu tap phim kinh dien */}
        {classicMovies.length > 0 && (
          <>
            {(top10Movies.length > 0 || hasHybridRow || upcomingMovies.length > 0) && (
              <div className="h-px bg-gradient-to-r from-transparent via-line-subtle to-transparent" />
            )}
            <MovieRow
              title="Tuyển tập kinh điển được yêu thích"
              subtitle="Những tác phẩm điện ảnh xuất sắc được khán giả đánh giá cao"
              rowType="classic"
              movies={classicMovies}
              onSelectMovie={handleSelectMovie}
              viewAllLink="/movies?status=released&sortBy=voteAverage"
            />
          </>
        )}
        </div>
      </main>

      <Footer />
    </div>
  );
}