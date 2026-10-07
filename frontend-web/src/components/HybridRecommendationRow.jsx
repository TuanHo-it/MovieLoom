import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, SlidersHorizontal, Info } from 'lucide-react';
import { apiUrl } from '../config/api';
import MovieRow from './MovieRow';

export default function HybridRecommendationRow() {
    const navigate = useNavigate();
    const [movies, setMovies] = useState([]);
    const [meta, setMeta] = useState(null);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        const loadHybridRecommendations = async () => {
            const token = localStorage.getItem('authToken');
            setLoading(true);

            try {
                const headers = {};
                if (token) {
                    headers['Authorization'] = `Bearer ${token}`;
                }

                const response = await fetch(
                    apiUrl('/api/v1/recommendation/hybrid?topK=12'),
                    { headers }
                );

                if (!response.ok) throw new Error('Không thể tải gợi ý lai');

                const data = await response.json();
                const rawRecs = data.recommendations || [];

                // Chuẩn hóa dữ liệu sang cấu trúc phù hợp với MovieRow & MovieRowCard
                const formattedMovies = rawRecs.map(item => ({
                    id: item.id,
                    title: item.title,
                    overview: item.overview,
                    poster_path: item.poster_path,
                    backdrop_path: item.backdrop_path,
                    vote_average: item.vote_average,
                    popularity: item.popularity,
                    release_date: item.release_date,
                    runtime: item.runtime,
                    genres_text: item.genres_text || item.genres,
                    similarity_score: item.final_score,
                    match_percentage: item.match_percentage,
                    booking_boosted: item.booking_boosted,
                    explanation: item.explanation,
                    cb_score: item.cb_score,
                    cf_score: item.cf_predicted_score
                })).filter(m => m?.id);

                setMovies(formattedMovies);
                setMeta({
                    appliedAlpha: data.applied_alpha,
                    cfWeight: data.cf_weight,
                    statusLabel: data.user_status_label,
                    ratingsCount: data.user_ratings_count,
                    bookingsCount: data.user_bookings_count
                });
            } catch (error) {
                console.error('Lỗi khi nạp Hybrid Recommendations:', error);
            } finally {
                setLoading(false);
            }
        };

        loadHybridRecommendations();
    }, []);

    if (loading || movies.length === 0) {
        return null;
    }

    // Tạo phụ đề giải thích thông minh theo dữ liệu người dùng
    const subtitle = meta?.ratingsCount > 0
        ? `Mô hình lai kết hợp ${Math.round(meta.appliedAlpha * 100)}% gu phim cá nhân & ${Math.round(meta.cfWeight * 100)}% sở thích cộng đồng`
        : "Các tác phẩm xuất sắc nhất được tuyển chọn dành riêng cho bạn";

    return (
        <div className="relative group">
            {/* Header info badge phụ trợ */}
            {meta?.appliedAlpha != null && meta.appliedAlpha < 1.0 && (
                <div className="flex items-center gap-2 px-4 sm:px-0 mb-2">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gradient-to-r from-amber-500/10 via-amber-500/20 to-orange-500/10 border border-amber-500/30 text-[11px] font-mono text-amber-300">
                        <Sparkles size={12} className="text-amber-400 animate-pulse" />
                        <span>AI Hybrid Recommender</span>
                        <span className="text-white/40">|</span>
                        <span>Trọng số: {Math.round(meta.appliedAlpha * 100)}% CB + {Math.round(meta.cfWeight * 100)}% CF</span>
                        {meta.bookingsCount > 0 && (
                            <>
                                <span className="text-white/40">|</span>
                                <span className="text-emerald-400">🎟️ Ưu tiên từ {meta.bookingsCount} vé đã đặt</span>
                            </>
                        )}
                    </div>
                </div>
            )}

            <MovieRow
                title="🎯 Dành Riêng Cho Bạn (AI Hybrid Engine)"
                subtitle={subtitle}
                movies={movies}
                onSelectMovie={(movie) => navigate(`/movie/${movie.id}`)}
            />
        </div>
    );
}
