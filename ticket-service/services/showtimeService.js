/**
 * services/showtimeService.js - Authoritative Showtime, Seat Validation & Pricing Service
 *
 * Single Source of Truth cho Suat chieu, Phong chieu, So do ghe va Gia ve.
 * Loai bo hoan toan fallback dua tren client.
 */

const cinemas = require('../data/cinemas');

// Cac khung gio chieu hop le theo loai phong
const VALID_SLOTS = {
    IMAX: ['10:00', '13:00', '16:30', '20:00'],
    VIP: ['11:30', '14:30', '18:00', '21:00'],
    STANDARD: ['09:30', '11:45', '14:00', '16:15', '18:30', '20:45', '22:15'],
};

/**
 * Lay ngay hom nay dinh dang YYYY-MM-DD theo mui gio Viet Nam GMT+7
 */
function getTodayVN() {
    const vnDate = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
    const pad = (n) => String(n).padStart(2, '0');
    return `${vnDate.getFullYear()}-${pad(vnDate.getMonth() + 1)}-${pad(vnDate.getDate())}`;
}

/**
 * Lay gio hien tai HH:mm theo mui gio Viet Nam GMT+7
 */
function getCurrentTimeVN() {
    const vnDate = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(vnDate.getHours())}:${pad(vnDate.getMinutes())}`;
}

/**
 * Phan tich va tra cuu chi tiet suat chieu tu showtimeId
 * Cau truc chuan: st_${cinemaId}_${hallId}_${movieId}_${dateStr}_${slotRaw}
 */
function lookupShowtime(showtimeId) {
    if (!showtimeId || typeof showtimeId !== 'string' || !showtimeId.startsWith('st_')) {
        return { error: 'Mã suất chiếu không hợp lệ hoặc không đúng định dạng', status: 400 };
    }

    const clean = showtimeId.slice(3); // Bo 'st_'

    // 1. Tim rap chieu tuong ung
    const cinema = cinemas.find(c => clean.startsWith(`${c.id}_`));
    if (!cinema) {
        return { error: 'Không tìm thấy rạp chiếu tương ứng với suất chiếu này', status: 404 };
    }

    const afterCinema = clean.slice(cinema.id.length + 1);

    // 2. Tim phong chieu tuong ung
    const hall = cinema.halls.find(h => afterCinema.startsWith(`${h.id}_`));
    if (!hall) {
        return { error: 'Không tìm thấy phòng chiếu tương ứng trong rạp', status: 404 };
    }

    const afterHall = afterCinema.slice(hall.id.length + 1);
    const parts = afterHall.split('_');
    if (parts.length < 3) {
        return { error: 'Cấu trúc thông tin suất chiếu không hợp lệ', status: 400 };
    }

    const slotRaw = parts[parts.length - 1]; // e.g. 1400
    const dateStr = parts[parts.length - 2]; // e.g. 2026-10-29
    const movieId = parts.slice(0, parts.length - 2).join('_');

    if (!/^\d{4}$/.test(slotRaw) || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !movieId) {
        return { error: 'Cấu trúc thông tin suất chiếu không hợp lệ', status: 400 };
    }

    const slot = `${slotRaw.slice(0, 2)}:${slotRaw.slice(2)}`;

    // 3. Kiem tra khung gio chieu co thuoc danh muc mo ban cua phong chieu khong
    const allowedSlots = VALID_SLOTS[hall.type] || VALID_SLOTS.STANDARD;
    if (!allowedSlots.includes(slot)) {
        return { error: `Khung giờ chiếu ${slot} không nằm trong lịch chiếu mở bán của phòng ${hall.name}`, status: 400 };
    }

    // 4. Kiem tra thoi gian: Suat chieu khong duoc o trong qua khu
    const today = getTodayVN();
    if (dateStr < today) {
        return { error: `Suất chiếu ngày ${dateStr} đã kết thúc trong quá khứ, không thể đặt vé`, status: 400 };
    }

    if (dateStr === today) {
        const nowTime = getCurrentTimeVN();
        if (slot < nowTime) {
            return { error: `Suất chiếu lúc ${slot} hôm nay đã bắt đầu hoặc đã kết thúc, không thể đặt vé`, status: 400 };
        }
    }

    // Tinh endTime (2 tieng sau startTime)
    const [h, m] = slot.split(':').map(Number);
    const endH = (h + 2) % 24;
    const endTime = `${String(endH).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

    return {
        showtime: {
            id: showtimeId,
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
            rows: hall.rows,
            cols: hall.cols,
        },
    };
}

/**
 * Xac thuc danh sach ghe va tinh toan don gia Server-side chinh xac
 */
function validateAndPriceSeats(showtime, requestedSeats, clientTotalAmount) {
    if (!Array.isArray(requestedSeats) || requestedSeats.length === 0) {
        return { error: 'Danh sách ghế đặt không được rỗng', status: 400 };
    }

    if (requestedSeats.length > 8) {
        return { error: 'Mỗi lần đặt vé chỉ được chọn tối đa 8 ghế', status: 400 };
    }

    // 1. Kiem tra ghe trung lap trong request
    const seatCodeSet = new Set();
    for (const s of requestedSeats) {
        if (!s || !s.code || typeof s.code !== 'string') {
            return { error: 'Dữ liệu ghế không hợp lệ', status: 400 };
        }
        const codeUpper = s.code.trim().toUpperCase();
        if (seatCodeSet.has(codeUpper)) {
            return { error: `Ghế [${codeUpper}] bị trùng lặp trong yêu cầu đặt vé`, status: 400 };
        }
        seatCodeSet.add(codeUpper);
    }

    let calculatedTotal = 0;
    const validatedSeats = [];

    // 2. Xac thuc tung ghe dua tren layout chuan cua phong chieu
    for (const seat of requestedSeats) {
        const code = String(seat.code).trim().toUpperCase();
        const match = code.match(/^([A-Z])([1-9]\d*)$/);
        if (!match) {
            return { error: `Mã ghế [${code}] không đúng định dạng chuẩn (ví dụ: A1, B12)`, status: 400 };
        }

        const rowLetter = match[1];
        const colNum = parseInt(match[2], 10);
        const rowIndex = rowLetter.charCodeAt(0) - 65; // A -> 0, B -> 1 ...

        // Kiem tra gioi han hang
        if (rowIndex < 0 || rowIndex >= showtime.rows) {
            const maxRowLetter = String.fromCharCode(65 + showtime.rows - 1);
            return {
                error: `Ghế [${code}] không hợp lệ: Hàng ghế '${rowLetter}' nằm ngoài sơ đồ phòng chiếu (A đến ${maxRowLetter})`,
                status: 400,
            };
        }

        // Kiem tra gioi han cot
        if (colNum < 1 || colNum > showtime.cols) {
            return {
                error: `Ghế [${code}] không hợp lệ: Số cột '${colNum}' vượt quá số cột tối đa của phòng chiếu (${showtime.cols} ghế/hàng)`,
                status: 400,
            };
        }

        // 3. Tinh toan loai ghe va don gia Server-side chinh thuc
        let canonicalType = 'STANDARD';
        let canonicalPrice = showtime.price;

        if (showtime.hallType === 'IMAX') {
            canonicalType = 'IMAX';
            canonicalPrice = 150000;
        } else if (showtime.hallType === '4DX') {
            canonicalType = '4DX';
            canonicalPrice = 130000;
        } else if (showtime.hallType === 'VIP') {
            canonicalType = 'VIP';
            canonicalPrice = 120000;
        } else if (showtime.hallType === 'PREMIUM') {
            canonicalType = 'PREMIUM';
            canonicalPrice = 110000;
        } else {
            // Phong STANDARD
            if (rowIndex === showtime.rows - 1) {
                canonicalType = 'SWEETBOX';
                canonicalPrice = 150000;
            } else if (rowIndex >= showtime.rows - 2) {
                canonicalType = 'VIP';
                canonicalPrice = 120000;
            } else {
                canonicalType = 'STANDARD';
                canonicalPrice = showtime.price;
            }
        }

        // 4. Phat hien can thiep gia hoac loai ghe tu client (Price Tampering Protection)
        if (seat.type && String(seat.type).toUpperCase() !== canonicalType) {
            return {
                error: `Loại ghế [${code}] không khớp cấu hình phòng (hệ thống: ${canonicalType}, client gửi: ${seat.type})`,
                status: 400,
            };
        }

        if (seat.price !== undefined && Number(seat.price) !== canonicalPrice) {
            return {
                error: `Đơn giá ghế [${code}] bị sai lệch (giá niêm yết: ${canonicalPrice} VND, client gửi: ${seat.price} VND)`,
                status: 400,
            };
        }

        calculatedTotal += canonicalPrice;
        validatedSeats.push({
            code,
            type: canonicalType,
            price: canonicalPrice,
        });
    }

    // 5. Kiem tra tong tien
    if (clientTotalAmount !== undefined && Number(clientTotalAmount) !== calculatedTotal) {
        return {
            error: `Tổng tiền thanh toán không khớp với bảng giá hệ thống (hệ thống: ${calculatedTotal} VND, client: ${clientTotalAmount} VND)`,
            status: 400,
            expectedTotal: calculatedTotal,
            receivedTotal: Number(clientTotalAmount),
        };
    }

    return {
        validatedSeats,
        totalAmount: calculatedTotal,
    };
}

module.exports = {
    lookupShowtime,
    validateAndPriceSeats,
    getTodayVN,
    getCurrentTimeVN,
};
