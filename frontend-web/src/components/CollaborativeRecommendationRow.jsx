import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiUrl } from '../config/api';
import { getValidToken } from '../utils/authHelper';
import MovieRow from './MovieRow';

export default function CollaborativeRecommendationRow() {
    const navigate = useNavigate();
    const [movies, setMovies] = useState([]);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        let cancelled = false;

        const loadRecommendations = async () => {
            const token = getValidToken();
            if (!token) {
                setMovies([]);
                return;
            }

            setLoading(true);
            try {
                const response = await fetch(
                    apiUrl('/api/v1/collaborative/recommendations?topK=10'),
                    {
                        headers: {
                            Authorization: `Bearer ${token}`
                        }
                    }
                );

                if (!response.ok) throw new Error('Network response was not ok');

                const data = await response.json();
                if (cancelled) return;

                // Boc tach du lieu tu API tra ve
                const recommendedMovies = (data.recommendations || [])
                    .map(item => ({
                        ...item.movie,
                        predictedScore: item.predictedScore,
                        similaritySupport: item.similaritySupport
                    }))
                    .filter(movie => movie?.id);

                setMovies(recommendedMovies);
            } catch (error) {
                console.error('Không thể tải Collaborative Filtering:', error);
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        loadRecommendations();
        window.addEventListener('auth-change', loadRecommendations);
        return () => {
            cancelled = true;
            window.removeEventListener('auth-change', loadRecommendations);
        };
    }, []);

    // Neu dang tai hoac khong co phim nao duoc goi y (user moi chua co rating) thi an component
    if (loading || movies.length === 0) {
        return null;
    }

    return (
        <MovieRow
            title="Gợi ý từ cộng đồng cùng thị hiếu"
            subtitle="Gợi ý dựa trên đánh giá của những người xem có cùng gu điện ảnh với bạn"
            movies={movies}
            onSelectMovie={(movie) => navigate(`/movie/${movie.id}`)}
        />
    );
}