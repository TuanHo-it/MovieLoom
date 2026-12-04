import React, { useState, useEffect } from 'react';
import { Ticket, PlayCircle, Search } from 'lucide-react';
import { generateBookingLinks } from '../utils/ticketLinks';
import axios from 'axios';

const MovieBookingActions = ({ movieId, movieTitle }) => {
    const [providers, setProviders] = useState(null);
    const links = generateBookingLinks(movieTitle);

    // Goi API TMDB de lay danh sach nen tang chieu online (Netflix, Apple TV...)
    useEffect(() => {
        const fetchProviders = async () => {
            try {
                // Luu y: Thay YOUR_TMDB_API_KEY bang key that cua ban
                const API_KEY = import.meta.env.TMDB_API_KEY;
                const res = await axios.get(`https://api.themoviedb.org/3/movie/${movieId}/watch/providers?api_key=${API_KEY}`);

                // Lay du lieu provider tai Viet Nam (VN) hoac mac dinh US
                const vnProviders = res.data.results?.VN || res.data.results?.US;
                if (vnProviders && vnProviders.link) {
                    setProviders(vnProviders);
                }
            } catch (error) {
                console.error("Lỗi khi lấy thông tin nền tảng chiếu:", error);
            }
        };

        if (movieId) {
            fetchProviders();
        }
    }, [movieId]);

    return (
        <div className="flex flex-col gap-4 mt-6">
            <h3 className="text-lg font-semibold text-gray-800 dark:text-white">Khám phá & Đặt vé</h3>

            <div className="flex flex-wrap gap-3">
                {/* Nut Xem lich chieu / Tim rap */}
                <a
                    href={links.google}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors shadow-sm font-medium"
                >
                    <Ticket size={20} />
                    Tìm suất chiếu rạp
                </a>

                <a
                    href={links.cgv}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-300 hover:bg-gray-50 text-gray-800 rounded-lg transition-colors shadow-sm font-medium"
                >
                    <Ticket size={18} className="text-red-600" />
                    CGV
                </a>

                {/* Render nut Xem Online neu TMDB co tra ve du lieu (Link tu JustWatch) */}
                {providers?.link && (
                    <a
                        href={providers.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors shadow-sm font-medium"
                    >
                        <PlayCircle size={20} />
                        Xem Online (Chính hãng)
                    </a>
                )}
            </div>
        </div>
    );
};

export default MovieBookingActions;