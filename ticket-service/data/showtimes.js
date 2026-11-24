/**
 * showtimes.js — Dynamic showtime generator
 * Tạo suất chiếu cho 7 ngày tới cho mỗi rạp + mỗi phim
 */

const { v4: uuidv4 } = require('uuid');

// Các khung giờ chiếu cố định trong ngày
const TIME_SLOTS = ['09:30', '11:45', '14:00', '16:15', '18:30', '20:45', '22:15'];

// Cache lưu suất chiếu đã sinh ra (tránh ID thay đổi mỗi lần gọi)
const showtimeCache = new Map();

/**
 * Sinh deterministic ID từ các tham số (thay vì uuid random mỗi lần)
 * để đảm bảo cùng cinemaId + movieId + date + slot → cùng showtimeId
 */
function makeShowtimeId(cinemaId, hallId, movieId, dateStr, slot) {
    return `st_${cinemaId}_${hallId}_${movieId}_${dateStr}_${slot.replace(':', '')}`;
}

/**
 * Format date thành YYYY-MM-DD theo múi giờ Việt Nam (Asia/Ho_Chi_Minh, GMT+7)
 */
function formatDate(date = new Date()) {
    const vnMs = date.getTime() + 7 * 60 * 60 * 1000;
    return new Date(vnMs).toISOString().slice(0, 10);
}

/**
 * Lấy giờ hiện tại HH:mm theo múi giờ Việt Nam (Asia/Ho_Chi_Minh, GMT+7)
 */
function getCurrentTimeVN(date = new Date()) {
    const vnMs = date.getTime() + 7 * 60 * 60 * 1000;
    return new Date(vnMs).toISOString().slice(11, 16);
}

/**
 * Lấy danh sách 7 ngày từ hôm nay theo giờ Việt Nam (GMT+7)
 */
function getNext7Days() {
    const days = [];
    const nowMs = Date.now();
    for (let i = 0; i < 7; i++) {
        days.push(formatDate(new Date(nowMs + i * 86400000)));
    }
    return days;
}

/**
 * Sinh suất chiếu cho 1 rạp + 1 phim trong 7 ngày tới
 */
function generateShowtimes(cinema, movieId) {
    const days = getNext7Days();
    const result = [];

    for (const hall of cinema.halls) {
        // Mỗi hall chiếu 4-5 suất/ngày (bỏ bớt slot để thực tế hơn)
        const slots = hall.type === 'IMAX'
            ? ['10:00', '13:00', '16:30', '20:00']
            : hall.type === 'VIP'
                ? ['11:30', '14:30', '18:00', '21:00']
                : TIME_SLOTS.slice(0, 5); // Standard: 5 suất

        for (const dateStr of days) {
            for (const slot of slots) {
                const id = makeShowtimeId(cinema.id, hall.id, movieId, dateStr, slot);

                // Tính endTime (giả sử phim ~2 tiếng)
                const [h, m] = slot.split(':').map(Number);
                const endH = h + 2;
                const endTime = `${String(endH).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

                result.push({
                    id,
                    movieId: String(movieId),
                    cinemaId: cinema.id,
                    cinemaName: cinema.name,
                    hallId: hall.id,
                    hallName: hall.name,
                    hallType: hall.type,
                    date: dateStr,
                    startTime: slot,
                    endTime,
                    price: hall.price,
                    totalSeats: hall.rows * hall.cols,
                    availableSeats: Math.floor(hall.rows * hall.cols * (0.5 + Math.random() * 0.4)), // 50–90% còn trống
                    language: 'Tiếng Anh (Phụ đề Việt)',
                    format: hall.type === 'IMAX' ? 'IMAX' : hall.type === '4DX' ? '4DX' : '2D',
                });
            }
        }
    }

    return result;
}

/**
 * Lấy suất chiếu theo cinemaId + movieId + date
 */
function getShowtimes(cinemas, cinemaId, movieId, dateStr) {
    const cinema = cinemas.find(c => c.id === cinemaId);
    if (!cinema) return [];

    const now = new Date();
    const todayVN = formatDate(now);
    const currentTimeVN = getCurrentTimeVN(now);
    const cacheKey = `${cinemaId}_${movieId}_${todayVN}`;
    if (!showtimeCache.has(cacheKey)) {
        showtimeCache.set(cacheKey, generateShowtimes(cinema, movieId));
    }

    const all = showtimeCache.get(cacheKey);
    const byDate = dateStr ? all.filter(st => st.date === dateStr) : all;
    return byDate.filter(st => st.date !== todayVN || st.startTime > currentTimeVN);
}

/**
 * Lấy 1 suất chiếu theo ID
 */
function getShowtimeById(cinemas, showtimeId) {
    for (const cinema of cinemas) {
        const cacheKey = `${cinema.id}_`;
        // Tìm trong cache
        for (const [key, list] of showtimeCache.entries()) {
            const found = list.find(st => st.id === showtimeId);
            if (found) return found;
        }
    }
    // Thử parse từ ID
    return null;
}

module.exports = { generateShowtimes, getShowtimes, getShowtimeById };
