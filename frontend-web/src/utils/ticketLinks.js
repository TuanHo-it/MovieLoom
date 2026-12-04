/**
 * Chuyen tieu de phim thanh slug dang: "Interstellar" -> "interstellar"
 * hoac "Spider-Man: No Way Home" -> "spider-man-no-way-home"
 */
const toSlug = (title) => {
    return (title || '')
        .toLowerCase()
        .normalize('NFD') // Chuan hoa ky tu co dau
        .replace(/[\u0300-\u036f]/g, '') // Xoa dau tieng Viet
        .replace(/[^\w\s-]/g, '') // Xoa ky tu dac biet nhu dau hai cham, ngoac,...
        .trim()
        .replace(/\s+/g, '-'); // Thay khoang trang bang dau gach ngang
};

/**
 * Ham sinh link tim kiem ve theo ten phim tai cum rap va Google Movies
 */
export const generateBookingLinks = (movieTitle) => {
    const safeTitle = encodeURIComponent(movieTitle?.trim() || '');
    const movieSlug = toSlug(movieTitle);

    return {
        googleShowtimes: `https://www.google.com/search?q=lịch+chiếu+phim+${safeTitle}`,
        cgv: `https://www.cgv.vn/default/${movieSlug}.html`,
    };
};
