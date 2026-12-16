import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { RotateCw } from 'lucide-react';
import { apiUrl } from '../config/api';
import { getValidToken } from '../utils/authHelper';
import MovieRow from './MovieRow';
import { MovieRowSkeleton } from './skeleton/MovieSkeletons';

export default function HybridRecommendationRow({ showTopDivider = false, onVisibilityChange }) {
    const navigate = useNavigate();
    const [movies, setMovies] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);
    const [isAuthenticated, setIsAuthenticated] = useState(() => Boolean(getValidToken()));
    const requestIdRef = useRef(0);

    const loadRecommendations = useCallback(async () => {
        const currentRequestId = ++requestIdRef.current;
        const token = getValidToken();
        setIsAuthenticated(Boolean(token));
        const headers = token ? { Authorization: `Bearer ${token}` } : {};

        setLoading(true);
        setError(false);
        try {
            const response = await fetch(
                apiUrl('/api/v1/recommendation/hybrid?topK=12'),
                { headers }
            );

            if (!response.ok) throw new Error('Network response was not ok');

            const data = await response.json();
            if (currentRequestId !== requestIdRef.current) return;

            // Chuan hoa cac truong du lieu phim cho cac component hien thi
            const recommendedMovies = (data.recommendations || [])
                .map(item => ({
                    ...item,
                    id: item.id,
                    title: item.title,
                    overview: item.overview,
                    director: item.director,
                    top_cast: item.top_cast,
                    topCast: item.top_cast,
                    poster_path: item.poster_path,
                    posterPath: item.poster_path,
                    backdrop_path: item.backdrop_path,
                    backdropPath: item.backdrop_path,
                    trailer_youtube_key: item.trailer_youtube_key,
                    trailerYoutubeKey: item.trailer_youtube_key,
                    vote_average: item.vote_average,
                    voteAverage: item.vote_average,
                    popularity: item.popularity,
                    release_date: item.release_date,
                    releaseDate: item.release_date,
                    runtime: item.runtime,
                    genres_text: item.genres_text || item.genres,
                    genresText: item.genres_text || item.genres,
                    genres: item.genres || item.genres_text,
                    similarity_score: item.final_score,
                    similarityScore: item.final_score,
                    final_ranking_score: item.final_score,
                    finalRankingScore: item.final_score,
                    match_percentage: item.match_percentage,
                    matchPercentage: item.match_percentage,
                    explanation: item.explanation
                }))
                .filter(movie => movie?.id);

            setMovies(recommendedMovies);
        } catch (err) {
            if (currentRequestId !== requestIdRef.current) return;
            console.error('Không thể tải Hybrid Recommendation:', err);
            setError(true);
            setMovies([]);
        } finally {
            if (currentRequestId === requestIdRef.current) {
                setLoading(false);
            }
        }
    }, []);

    useEffect(() => {
        loadRecommendations();
        window.addEventListener('auth-change', loadRecommendations);
        return () => {
            requestIdRef.current += 1;
            window.removeEventListener('auth-change', loadRecommendations);
        };
    }, [loadRecommendations]);

    const isVisible = loading || error || movies.length > 0;

    useEffect(() => {
        if (onVisibilityChange) {
            onVisibilityChange(isVisible);
        }
    }, [isVisible, onVisibilityChange]);

    // An hoan toan (kem duong ke phan cach) neu API khong co phim nao va khong loi
    if (!isVisible) {
        return null;
    }

    const rowTitle = isAuthenticated
        ? 'Phim dành cho bạn'
        : 'Phim nổi bật được yêu thích';

    const rowSubtitle = isAuthenticated
        ? 'Gợi ý dựa trên sở thích cá nhân và đánh giá từ cộng đồng'
        : 'Tuyển chọn các bộ phim có điểm đánh giá và độ phổ biến cao';

    const viewAllLink = isAuthenticated
        ? '/movies?sortBy=popularity'
        : '/movies?sortBy=voteAverage';

    return (
        <>
            {showTopDivider && (
                <div className="h-px bg-gradient-to-r from-transparent via-line-subtle to-transparent" />
            )}

            {loading ? (
                <MovieRowSkeleton titleWidth="w-56" subtitleWidth="w-80" />
            ) : error ? (
                <section className="font-sans rounded-2xl bg-surface-elevated border border-line-subtle px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                        <h3 className="text-sm sm:text-base font-bold text-ink-primary">{rowTitle}</h3>
                        <p className="text-xs text-ink-muted mt-0.5">
                            Chưa tải được danh sách gợi ý lúc này.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={loadRecommendations}
                        className="self-start sm:self-auto inline-flex items-center gap-1.5 rounded-xl bg-surface-subtle hover:bg-[#ffb800] text-ink-primary hover:text-[#09090A] border border-line-subtle hover:border-[#ffb800] px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer"
                    >
                        <RotateCw size={13} />
                        Thử lại
                    </button>
                </section>
            ) : (
                <MovieRow
                    title={rowTitle}
                    subtitle={rowSubtitle}
                    movies={movies}
                    viewAllLink={viewAllLink}
                    onSelectMovie={(movie) => navigate(`/movie/${movie.id}`)}
                />
            )}
        </>
    );
}
