import { Link } from 'react-router-dom';
import { Star, Plus, Eye, ChevronRight } from 'lucide-react';
import { getPosterUrl } from '../utils/movieHelper';

export default function Top10Row({
    title = "Top 10 Phim Chiếu Rạp Tuần Này",
    subtitle = "Bảng xếp hạng phim được quan tâm và đánh giá cao nhất",
    movies = [],
    onSelectMovie,
    viewAllLink = '/movies?sortBy=popularity'
}) {
    // Tách Top 1-3 (thẻ to) và Top 4-10 (thẻ nhỏ)
    const top3 = movies.slice(0, 3);
    const next7 = movies.slice(3, 10);

    return (
        <section className="font-sans text-white">
            {/* Header Section */}
            <div className="flex items-end justify-between mb-4">
                <div>
                    <Link
                        to={viewAllLink}
                        className="group flex items-center gap-2 text-xl sm:text-2xl font-bold tracking-tight text-white hover:text-[#ffb800] transition cursor-pointer"
                    >
                        <span className="w-1.5 h-5 bg-[#ffb800] rounded-sm" />
                        {title} <ChevronRight size={20} className="text-[#ffb800] group-hover:translate-x-1 transition-transform" />
                    </Link>
                    {subtitle && (
                        <p className="text-xs text-gray-400 mt-1 ml-3.5">
                            {subtitle}
                        </p>
                    )}
                </div>

                {viewAllLink && (
                    <Link
                        to={viewAllLink}
                        className="hidden sm:inline-flex items-center gap-1 text-xs font-bold text-[#ffb800] hover:text-[#ffd34d] hover:underline transition font-mono"
                    >
                        Xem tất cả <ChevronRight size={14} />
                    </Link>
                )}
            </div>

            {/* ============================================================
              1. HÀNG TRÊN: TOP 1, 2, 3 (THẺ TO, BỐ CỤC CHI TIẾT)
             ============================================================ */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-5">
                {top3.map((movie, idx) => {
                    const poster = getPosterUrl(movie.posterPath || movie.poster_path, 'w342');
                    const releaseDate = movie.releaseDate || movie.release_date;
                    const year = releaseDate ? String(releaseDate).substring(0, 4) : '2026';
                    
                    const voteAvg = movie.voteAverage ?? movie.vote_average;
                    const rating = voteAvg ? Number(voteAvg).toFixed(1) : '8.5';
                    
                    const voteCnt = movie.voteCount ?? movie.vote_count;
                    const voteCount = voteCnt ? `${(voteCnt / 1000).toFixed(0)}K` : '240K';

                    return (
                        <div
                            key={movie.id || idx}
                            onClick={() => onSelectMovie && onSelectMovie(movie)}
                            className="flex gap-4 p-4 rounded-2xl bg-[#121215] border border-white/10 hover:border-[#ffb800]/50 hover:bg-[#16161b] transition-all duration-300 cursor-pointer group shadow-xl min-h-[260px]"
                        >
                            {/* Poster w-36 sm:w-40 */}
                            <div className="relative shrink-0 w-36 sm:w-40 aspect-[2/3] rounded-xl overflow-hidden bg-black/60 border border-white/10 shadow-md">
                                <img
                                    src={poster}
                                    alt={movie.title}
                                    loading="lazy"
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                />
                                <button
                                    className="absolute top-0 left-0 p-1.5 bg-black/80 text-white hover:text-[#ffb800] rounded-br-lg transition"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                    }}
                                    title="Thêm vào Watchlist"
                                >
                                    <Plus size={14} />
                                </button>
                            </div>

                            {/* Nội dung bên phải */}
                            <div className="flex-1 min-w-0 flex flex-col justify-between py-1">
                                <div>
                                    <span className="inline-block px-2.5 py-0.5 mb-1.5 text-[11px] font-black font-mono rounded bg-[#0066cc] text-white">
                                        #{idx + 1}
                                    </span>

                                    <h3 className="font-bold text-base text-white truncate group-hover:text-[#ffd34d] transition-colors">
                                        {movie.title}
                                    </h3>

                                    <div className="flex items-center gap-2 text-[11px] text-[#8f8f98] font-mono mt-1">
                                        <span>{year}</span>
                                        <span>•</span>
                                        <span>{movie.runtime ? `${movie.runtime}m` : '2h 15m'}</span>
                                        <span>•</span>
                                        <span className="border border-white/20 px-1 rounded text-[9px] font-sans">T13</span>
                                    </div>

                                    <div className="flex items-center gap-2 text-xs font-mono mt-2">
                                        <span className="flex items-center gap-1 text-white font-bold">
                                            <Star size={12} className="fill-[#ffb800] text-[#ffb800]" />
                                            {rating}
                                        </span>
                                        <span className="text-[#8f8f98] text-[10px]">({voteCount})</span>
                                        <button
                                            onClick={(e) => e.stopPropagation()}
                                            className="text-[#5799ef] hover:underline text-[11px] ml-1 font-sans"
                                        >
                                            ☆ Đánh giá
                                        </button>
                                    </div>

                                    <p className="text-[11px] text-[#8f8f98] line-clamp-3 leading-relaxed mt-2.5 border-t border-white/5 pt-2">
                                        {movie.overview || 'Chưa có thông tin tóm tắt.'}
                                    </p>
                                </div>

                                <button
                                    onClick={(e) => e.stopPropagation()}
                                    className="flex items-center gap-1.5 text-[11px] text-[#5799ef] hover:text-white transition mt-2 font-medium"
                                >
                                    <Eye size={13} /> Đã xem phim này
                                </button>
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* ============================================================
              2. HÀNG DƯỚI: TOP 4 ĐẾN 10 (THẺ NHỎ GỌN, 7 CỘT)
             ============================================================ */}
            {next7.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                    {next7.map((movie, idx) => {
                        const poster = getPosterUrl(movie.posterPath || movie.poster_path, 'w185');
                        const rank = idx + 4;

                        return (
                            <div
                                key={movie.id || idx}
                                onClick={() => onSelectMovie && onSelectMovie(movie)}
                                className="rounded-xl overflow-hidden bg-[#121215] border border-white/10 hover:border-[#ffb800]/50 hover:bg-[#16161b] transition-all duration-300 cursor-pointer group flex flex-col justify-between shadow-md"
                            >
                                {/* Poster kèm nhãn thứ hạng (#4 -> #10) */}
                                <div className="relative aspect-[2/3] w-full bg-black/60 overflow-hidden">
                                    <span className="absolute top-0 left-0 z-10 px-2 py-0.5 text-[10px] font-black font-mono rounded-br-lg bg-[#0066cc] text-white">
                                        #{rank}
                                    </span>
                                    <img
                                        src={poster}
                                        alt={movie.title}
                                        loading="lazy"
                                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                    />
                                </div>

                                {/* Tên phim ngắn gọn */}
                                <div className="p-2.5 flex-1 flex items-center">
                                    <h4 className="text-xs font-semibold text-white truncate group-hover:text-[#ffd34d] transition-colors">
                                        {movie.title}
                                    </h4>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </section>
    );
}