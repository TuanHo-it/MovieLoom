/**
 * Chuyển tiêu đề phim thành slug dạng: "Interstellar" -> "interstellar"
 * hoặc "Spider-Man: No Way Home" -> "spider-man-no-way-home"
 */
const toSlug = (title) => {
    return (title || '')
        .toLowerCase()
        .normalize('NFD') // Chuẩn hóa ký tự có dấu
        .replace(/[\u0300-\u036f]/g, '') // Xóa dấu tiếng Việt
        .replace(/[^\w\s-]/g, '') // Xóa ký tự đặc biệt như dấu hai chấm, ngoặc,...
        .trim()
        .replace(/\s+/g, '-'); // Thay khoảng trắng bằng dấu gạch ngang
};

/**
 * Hàm sinh link tìm kiếm vé theo tên phim tại các cụm rạp và Google Movies
 */
export const generateBookingLinks = (movieTitle) => {
    const safeTitle = encodeURIComponent(movieTitle?.trim() || '');
    const movieSlug = toSlug(movieTitle);

    return {
        googleShowtimes: `https://www.google.com/search?q=lịch+chiếu+phim+${safeTitle}`,
        cgv: `https://www.cgv.vn/default/${movieSlug}.html`,
        galaxy: `https://www.galaxycine.vn/tim-kiem/?q=${safeTitle}`,
        lotte: `https://www.google.com/search?q=site:lottecinemavn.com+đặt+vé+${safeTitle}`
    };
};