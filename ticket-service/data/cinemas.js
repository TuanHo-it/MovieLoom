/**
 * cinemas.js — Mock data for cinema theaters
 * 8 rạp: CGV (3), Galaxy (2), Lotte (2), Beta (1)
 */

const cinemas = [
    {
        id: 'cgv-vincom-ba-trieu',
        name: 'CGV Vincom Center Bà Triệu',
        brand: 'CGV',
        address: '191 Bà Triệu, Hai Bà Trưng',
        city: 'Hà Nội',
        district: 'Hai Bà Trưng',
        phone: '1900 6017',
        halls: [
            { id: 'hall-1', name: 'Screen 1 — Standard', type: 'STANDARD', rows: 10, cols: 14, price: 85000 },
            { id: 'hall-2', name: 'Screen 2 — IMAX', type: 'IMAX', rows: 12, cols: 16, price: 150000 },
            { id: 'hall-3', name: 'Screen 3 — 4DX', type: '4DX', rows: 8, cols: 12, price: 130000 },
        ],
    },
    {
        id: 'cgv-aeon-long-bien',
        name: 'CGV Aeon Mall Long Biên',
        brand: 'CGV',
        address: 'Aeon Mall Long Biên, Long Biên',
        city: 'Hà Nội',
        district: 'Long Biên',
        phone: '1900 6017',
        halls: [
            { id: 'hall-1', name: 'Screen 1 — Standard', type: 'STANDARD', rows: 10, cols: 14, price: 85000 },
            { id: 'hall-2', name: 'Screen 2 — VIP', type: 'VIP', rows: 6, cols: 10, price: 120000 },
        ],
    },
    {
        id: 'cgv-crescent-mall',
        name: 'CGV Crescent Mall',
        brand: 'CGV',
        address: '101 Tôn Dật Tiên, Quận 7',
        city: 'TP. Hồ Chí Minh',
        district: 'Quận 7',
        phone: '1900 6017',
        halls: [
            { id: 'hall-1', name: 'Screen 1 — Standard', type: 'STANDARD', rows: 10, cols: 14, price: 85000 },
            { id: 'hall-2', name: 'Screen 2 — Premium', type: 'PREMIUM', rows: 8, cols: 12, price: 110000 },
            { id: 'hall-3', name: 'Screen 3 — IMAX', type: 'IMAX', rows: 12, cols: 16, price: 150000 },
        ],
    },
    {
        id: 'galaxy-nguyen-du',
        name: 'Galaxy Nguyễn Du',
        brand: 'Galaxy',
        address: '116 Nguyễn Du, Quận 1',
        city: 'TP. Hồ Chí Minh',
        district: 'Quận 1',
        phone: '1900 2224',
        halls: [
            { id: 'hall-1', name: 'Phòng 1 — Thường', type: 'STANDARD', rows: 10, cols: 14, price: 80000 },
            { id: 'hall-2', name: 'Phòng 2 — VIP', type: 'VIP', rows: 6, cols: 10, price: 115000 },
        ],
    },
    {
        id: 'galaxy-tan-binh',
        name: 'Galaxy Tân Bình',
        brand: 'Galaxy',
        address: '246 Nguyễn Hồng Đào, Tân Bình',
        city: 'TP. Hồ Chí Minh',
        district: 'Tân Bình',
        phone: '1900 2224',
        halls: [
            { id: 'hall-1', name: 'Phòng 1 — Thường', type: 'STANDARD', rows: 10, cols: 14, price: 80000 },
        ],
    },
    {
        id: 'lotte-landmark',
        name: 'Lotte Cinema Landmark 81',
        brand: 'Lotte',
        address: '720A Điện Biên Phủ, Bình Thạnh',
        city: 'TP. Hồ Chí Minh',
        district: 'Bình Thạnh',
        phone: '1800 5599',
        halls: [
            { id: 'hall-1', name: 'Phòng 1 — Standard', type: 'STANDARD', rows: 10, cols: 14, price: 85000 },
            { id: 'hall-2', name: 'Phòng 2 — IMAX', type: 'IMAX', rows: 12, cols: 16, price: 150000 },
        ],
    },
    {
        id: 'lotte-dong-da',
        name: 'Lotte Cinema Đống Đa',
        brand: 'Lotte',
        address: '229 Tây Sơn, Đống Đa',
        city: 'Hà Nội',
        district: 'Đống Đa',
        phone: '1800 5599',
        halls: [
            { id: 'hall-1', name: 'Phòng 1 — Standard', type: 'STANDARD', rows: 10, cols: 14, price: 85000 },
            { id: 'hall-2', name: 'Phòng 2 — VIP', type: 'VIP', rows: 6, cols: 10, price: 120000 },
        ],
    },
    {
        id: 'beta-my-dinh',
        name: 'Beta Cineplex Mỹ Đình',
        brand: 'Beta',
        address: 'TTTM Discovery Complex, Nam Từ Liêm',
        city: 'Hà Nội',
        district: 'Nam Từ Liêm',
        phone: '1900 2098',
        halls: [
            { id: 'hall-1', name: 'Phòng 1 — Tiêu chuẩn', type: 'STANDARD', rows: 10, cols: 14, price: 75000 },
        ],
    },
];

module.exports = cinemas;
