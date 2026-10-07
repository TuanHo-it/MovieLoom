import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiUrl } from '../config/api';
import MovieRow from './MovieRow';

export default function HybridRecommendationRow() {
    const navigate = useNavigate();
    const [movies, setMovies] = useState([]);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        const token = localStorage.getItem('authToken');

        // Bắt buộc phải có user đăng nhập để gợi ý cá nhân hóa tương tự Collaborative
        if (!token) return;

        const loadRecommendations = async () => {
            setLoading(true);
            try {
                const response = await fetch(
                    apiUrl('/api/v1/recommendation/hybrid?topK=10'),
                    {
                        headers: {
                            Authorization: `Bearer ${token}`
                        }
                    }
                );

                if (!response.ok) throw new Error('Network response was not ok');

                const data = await response.json();

                // Chuẩn hóa dữ liệu tương thích 100% với MovieRow, MovieRowCard, MovieCard & MovieModal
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
            } catch (error) {
                console.error('Không thể tải Hybrid Recommendation:', error);
            } finally {
                setLoading(false);
            }
        };

        loadRecommendations();
    }, []);

    // Nếu đang tải hoặc không có phim nào được gợi ý thì ẩn component
    if (loading || movies.length === 0) {
        return null;
    }

    return (
        <MovieRow
            title="Gợi ý kết hợp dành cho bạn"
            subtitle="Hệ thống AI kết hợp sở thích cá nhân và đánh giá từ cộng đồng"
            movies={movies}
            onSelectMovie={(movie) => navigate(`/movie/${movie.id}`)}
        />
    );
}
