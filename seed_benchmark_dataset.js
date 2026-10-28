const mysql = require('./ticket-service/node_modules/mysql2/promise');
const fs = require('fs');
const path = require('path');

const DB_HOST = process.env.DB_HOST || '127.0.0.1';
const DB_PORT = parseInt(process.env.DB_PORT || '3306', 10);
const DB_USER = process.env.DB_USER || 'root';
const DB_PASS = process.env.DB_PASS || '123456';
const DB_NAME = process.env.DB_NAME || 'movieloom_db';

const GENRE_POOLS = {
    scifi_action: [
        155, 1891, 157336, 27205, 11, 122, 120, 121, 105, 111,
        670, 118340, 603, 98, 348, 78, 62, 16869, 38, 152601,
        1892, 177572, 122906, 1091, 280, 752, 24, 85, 679, 197,
        59440, 96721, 286217, 49026, 82702, 264660, 89, 137113, 100402, 10386
    ],
    animation_family: [
        129, 128, 4935, 150540, 8587, 105, 1585, 177572, 10681, 14160,
        673, 862, 28178, 82702, 12, 10674, 10386, 10193, 2493, 671,
        585, 674, 10191, 2062, 137106, 10315, 12429, 672, 767, 812,
        675, 9806, 630, 433, 38757, 9444, 165, 9023, 15121, 109445
    ],
    drama_classics: [
        278, 238, 244786, 550, 240, 424, 13, 510, 497, 539,
        73, 769, 389, 311, 157336, 264644, 629, 207, 598, 274,
        205596, 150540, 8587, 1124, 120467, 103, 423, 28, 1585, 935,
        210577, 76203, 106646, 78, 146233, 14, 857, 1422, 152532, 38
    ],
    fantasy_adventure: [
        497, 1891, 157336, 27205, 11, 122, 120, 121, 105, 1585,
        118340, 98, 62, 1892, 762, 5915, 752, 673, 85, 141,
        286217, 57158, 1417, 89, 100402, 587, 581, 2493, 329, 22,
        127585, 671, 674, 8358, 578, 162, 293660, 24428, 672, 1726
    ]
};

function getRandomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

function sample(array, n) {
    const shuffled = [...array].sort(() => 0.5 - Math.random());
    return shuffled.slice(0, n);
}

function choiceWithWeights(items, weights) {
    const total = weights.reduce((a, b) => a + b, 0);
    const r = Math.random() * total;
    let acc = 0;
    for (let i = 0; i < items.length; i++) {
        acc += weights[i];
        if (r <= acc) return items[i];
    }
    return items[items.length - 1];
}

function formatDate(d) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

async function seedDatabase(numUsers = 100, minRatings = 28, maxRatings = 36) {
    console.log('='.repeat(86));
    console.log('🎬 BẮT ĐẦU NÂNG CẤP BỘ BENCHMARK CHO HỆ THỐNG GỢI Ý LAI (MOVIELOOM HYBRID)');
    console.log(`   Mục tiêu: ${numUsers} users | ~3.200 ratings | 160 phim | Có dữ liệu Booking`);
    console.log('='.repeat(86));

    const usersData = [];
    const ratingsData = [];
    const bookingsData = [];
    const baseDate = new Date(2026, 0, 10, 8, 0, 0);

    for (let uid = 1; uid <= numUsers; uid++) {
        const email = uid > 10 ? `user_${uid}@movieloom.vn` : null;
        const fullName = `MovieLoom Tester ${uid}`;
        usersData.push([uid, email, fullName]);

        let primary, secondary, dislike;
        const bucket = uid % 5;
        if (bucket === 1) {
            primary = 'scifi_action'; secondary = 'fantasy_adventure'; dislike = 'animation_family';
        } else if (bucket === 2) {
            primary = 'animation_family'; secondary = 'fantasy_adventure'; dislike = 'scifi_action';
        } else if (bucket === 3) {
            primary = 'drama_classics'; secondary = 'scifi_action'; dislike = 'animation_family';
        } else if (bucket === 4) {
            primary = 'fantasy_adventure'; secondary = 'animation_family'; dislike = 'drama_classics';
        } else {
            primary = 'scifi_action'; secondary = 'drama_classics'; dislike = null;
        }

        const numRatings = getRandomInt(minRatings, maxRatings);
        const chosenMovies = [];

        const pCount = Math.floor(numRatings * 0.55);
        const pCand = GENRE_POOLS[primary].filter(m => !chosenMovies.some(x => x[0] === m));
        for (const m of sample(pCand, Math.min(pCount, pCand.length))) {
            const score = choiceWithWeights([8, 9, 10], [0.25, 0.45, 0.30]);
            chosenMovies.push([m, score]);
        }

        const sCount = Math.floor(numRatings * 0.25);
        const sCand = GENRE_POOLS[secondary].filter(m => !chosenMovies.some(x => x[0] === m));
        for (const m of sample(sCand, Math.min(sCount, sCand.length))) {
            const score = choiceWithWeights([7, 8, 9], [0.35, 0.45, 0.20]);
            chosenMovies.push([m, score]);
        }

        if (dislike) {
            const dCount = numRatings - chosenMovies.length;
            const dCand = GENRE_POOLS[dislike].filter(m => !chosenMovies.some(x => x[0] === m));
            for (const m of sample(dCand, Math.min(dCount, dCand.length))) {
                const score = choiceWithWeights([2, 3, 4, 5], [0.20, 0.35, 0.30, 0.15]);
                chosenMovies.push([m, score]);
            }
        }

        chosenMovies.sort(() => 0.5 - Math.random());
        let currTime = new Date(baseDate.getTime() + getRandomInt(0, 20) * 86400000);

        for (const [mid, score] of chosenMovies) {
            currTime = new Date(currTime.getTime() + (getRandomInt(4, 8) * 86400000) + (getRandomInt(1, 10) * 3600000));
            const formattedTime = formatDate(currTime);
            ratingsData.push([uid, mid, score, formattedTime, formattedTime]);
        }

        if (uid <= 50) {
            const topMovies = chosenMovies.filter(x => x[1] >= 9);
            if (topMovies.length > 0) {
                const bookedMovie = topMovies[0][0];
                const bTime = formatDate(new Date(baseDate.getTime() + getRandomInt(30, 150) * 86400000));
                bookingsData.push([
                    `BK_BENCHMARK_${uid}`,
                    String(uid),
                    String(bookedMovie),
                    `Movie #${bookedMovie}`,
                    `SHOWTIME_BENCHMARK_${uid}`,
                    '2026-06-20',
                    '19:30:00',
                    'CGV Vincom Landmark 81',
                    'CINEMA_01',
                    'Hall 01',
                    'IMAX',
                    `QR_BENCHMARK_${uid}`,
                    JSON.stringify([
                        { code: 'G8', type: 'STANDARD', price: 125000 },
                        { code: 'G9', type: 'STANDARD', price: 125000 }
                    ]),
                    250000,
                    'CONFIRMED',
                    bTime
                ]);
            }
        }
    }

    console.log(`-> Đã sinh: ${usersData.length} users | ${ratingsData.length} ratings | ${bookingsData.length} vé đặt`);

    let conn;
    try {
        conn = await mysql.createConnection({
            host: DB_HOST,
            port: DB_PORT,
            user: DB_USER,
            password: DB_PASS,
            database: DB_NAME,
            charset: 'utf8mb4'
        });
        console.log(`[DB] Kết nối MySQL thành công tại ${DB_HOST}:${DB_PORT}`);

        // 1. Đồng bộ users
        const userInsert = `
            INSERT INTO users (id, email, full_name, password, role, created_at)
            VALUES (?, ?, ?, '$2a$10$DUMMY_BENCHMARK_HASH', 'USER', NOW(6))
            ON DUPLICATE KEY UPDATE full_name = VALUES(full_name);
        `;
        for (const [uid, email, fullName] of usersData) {
            if (email) {
                await conn.query(userInsert, [uid, email, fullName]);
            }
        }
        console.log('[1/3] Đã đồng bộ tài khoản người dùng (users table).');

        // 2. Nạp ratings
        await conn.query('DELETE FROM movie_ratings WHERE user_id > 0');
        const ratingInsert = `
            INSERT INTO movie_ratings (user_id, movie_id, score, created_at, updated_at)
            VALUES ?
        `;
        await conn.query(ratingInsert, [ratingsData]);
        console.log(`[2/3] Đã nạp thành công ${ratingsData.length} ratings vào bảng 'movie_ratings'!`);

        // 3. Nạp bookings
        await conn.query("DELETE FROM bookings WHERE qr_code LIKE 'QR_BENCHMARK_%' OR id LIKE 'BK_BENCHMARK_%'");
        const bookingInsert = `
            INSERT INTO bookings (
                id, user_id, movie_id, movie_title, showtime_id, booking_date, start_time,
                cinema_name, cinema_id, hall_name, hall_type, qr_code,
                seats, total_amount, status, booked_at
            ) VALUES ?
        `;
        await conn.query(bookingInsert, [bookingsData]);
        await conn.query(`
            UPDATE bookings b
            JOIN movies m ON b.movie_id = m.id
            SET b.movie_title = m.title, b.movie_poster = m.poster_path
            WHERE b.qr_code LIKE 'QR_BENCHMARK_%' OR b.id LIKE 'BK_BENCHMARK_%'
        `);
        console.log(`[3/3] Đã nạp thành công ${bookingsData.length} vé xem phim vào 'bookings'!`);

        console.log('\n[HOÀN TẤT] Bộ dữ liệu Benchmark nâng cấp đã sẵn sàng để kiểm thử!');
        console.log('='.repeat(86));
    } catch (err) {
        console.error('[LỖI]', err.message);
    } finally {
        if (conn) await conn.end();
    }
}

seedDatabase(100, 28, 36);
