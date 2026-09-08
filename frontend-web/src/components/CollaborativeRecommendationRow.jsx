import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiUrl } from '../config/api'; // Đảm bảo đường dẫn này khớp với project của bạn
import MovieRow from './MovieRow';     // Tái sử dụng component MovieRow có sẵn

export default function CollaborativeRecommendationRow() {
    const navigate = useNavigate();
    const [movies, setMovies] = useState([]);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        const token = localStorage.getItem('authToken');

        // CF bắt buộc phải có user đăng nhập để tính toán
        if (!token) return;

        const loadRecommendations = async () => {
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

                // Bóc tách dữ liệu từ API trả về
                const recommendedMovies = (data.recommendations || [])
                    .map(item => ({
                        ...item.movie,
                        predictedScore: item.predictedScore,
                        similaritySupport: item.similaritySupport
                    }))
                    .filter(movie => movie?.id); // Lọc các kết quả lỗi null

                setMovies(recommendedMovies);
            } catch (error) {
                console.error('Không thể tải Collaborative Filtering:', error);
            } finally {
                setLoading(false);
            }
        };

        loadRecommendations();
    }, []);

    // Nếu đang tải hoặc không có phim nào được gợi ý (user mới chưa có rating) thì ẩn component
    if (loading || movies.length === 0) {
        return null;
    }

    return (
        <MovieRow
            title="Phim dành cho bạn"
            subtitle="Gợi ý dựa trên sở thích của những người dùng tương tự"
            movies={movies}
            onSelectMovie={(movie) => navigate(`/movie/${movie.id}`)}
        />
    );
}