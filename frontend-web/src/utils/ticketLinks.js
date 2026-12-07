// Chuyen ten phim thanh slug khong dau
const toSlug = (title) => {
    return (title || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^\w\s-]/g, '')
        .trim()
        .replace(/\s+/g, '-');
};

// Tao link tim kiem suat chieu Google va CGV
export const generateBookingLinks = (movieTitle) => {
    const safeTitle = encodeURIComponent(movieTitle?.trim() || '');
    const movieSlug = toSlug(movieTitle);

    return {
        googleShowtimes: `https://www.google.com/search?q=lịch+chiếu+phim+${safeTitle}`,
        cgv: `https://www.cgv.vn/default/${movieSlug}.html`,
    };
};
