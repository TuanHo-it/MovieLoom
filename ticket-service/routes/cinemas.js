const express = require('express');
const router = express.Router();
const cinemas = require('../data/cinemas');

/**
 * GET /cinemas
 * Query params: ?movieId=xxx&city=Hà+Nội
 * Trả về danh sách rạp (tất cả hoặc lọc theo city).
 * movieId dùng để xác nhận rạp có đang chiếu phim đó không (hiện tại: mock = tất cả rạp đều chiếu)
 */
router.get('/', (req, res) => {
    const { city } = req.query;

    let result = cinemas;
    if (city) {
        result = cinemas.filter(c =>
            c.city.toLowerCase().includes(city.toLowerCase())
        );
    }

    res.json({
        total: result.length,
        cinemas: result.map(c => ({
            id: c.id,
            name: c.name,
            brand: c.brand,
            address: c.address,
            city: c.city,
            district: c.district,
            phone: c.phone,
            hallCount: c.halls.length,
        }))
    });
});

/**
 * GET /cinemas/:id
 * Trả về chi tiết 1 rạp kèm danh sách halls
 */
router.get('/:id', (req, res) => {
    const cinema = cinemas.find(c => c.id === req.params.id);
    if (!cinema) {
        return res.status(404).json({ error: 'Không tìm thấy rạp' });
    }
    res.json(cinema);
});

module.exports = router;
