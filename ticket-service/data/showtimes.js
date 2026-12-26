/**
 * showtimes.js — Dynamic showtime generator
 * Tạo suất chiếu cho 7 ngày tới cho mỗi rạp + mỗi phim
 */

// Các khung giờ chiếu cố định trong ngày
const TIME_SLOTS = ['09:30', '11:45', '14:00', '16:15', '18:30', '20:45', '22:15'];

// Giới hạn bộ nhớ khi có nhiều cặp rạp và phim được truy vấn.
const MAX_CACHED_SCHEDULES = 128;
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
                    rows: hall.rows,
                    cols: hall.cols,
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
async function getShowtimes(cinemas, cinemaId, movieId, dateStr) {
    const cinema = cinemas.find(c => c.id === cinemaId);
    if (!cinema || typeof movieId !== 'string' || !/^[1-9]\d*$/.test(movieId)
        || !Number.isSafeInteger(Number(movieId))) return [];

    // Kiểm tra lại ngay cả khi lịch đã được lưu đệm hoặc ngày chọn là ngày mai.
    if (!await isBookable(movieId)) return [];

    const now = new Date();
    const todayVN = formatDate(now);
    const currentTimeVN = getCurrentTimeVN(now);
    const cacheKey = `${cinemaId}_${movieId}`;
    if (showtimeCache.get(cacheKey)?.[0]?.date !== todayVN) {
        showtimeCache.delete(cacheKey);
        if (showtimeCache.size >= MAX_CACHED_SCHEDULES) {
            showtimeCache.delete(showtimeCache.keys().next().value);
        }
        showtimeCache.set(cacheKey, generateShowtimes(cinema, movieId));
    }

    const all = showtimeCache.get(cacheKey);
    const byDate = dateStr ? all.filter(st => st.date === dateStr) : all;
    return byDate.filter(st => st.date !== todayVN || st.startTime > currentTimeVN);
}

async function isBookable(movieId) {
    const base = process.env.MOVIE_SERVICE_URL || 'http://localhost:8082';
    const url = new URL(`/api/v1/movies/${movieId}/bookable`, base);
    const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!response.ok) throw new Error(`Movie Service HTTP ${response.status}`);
    const allowed = await response.json();
    if (typeof allowed !== 'boolean') throw new Error('Phản hồi Movie Service không hợp lệ');
    return allowed;
}

module.exports = { getShowtimes };
