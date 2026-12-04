const express = require('express');
const router = express.Router();
const cinemas = require('../data/cinemas');

/**
 * GET /cinemas
 * Query params: ?movieId=xxx&city=Ha+Noi
 * Tra ve danh sach rap (tat ca hoac loc theo city).
 * movieId dung de xac nhan rap co dang chieu phim do khong (hien tai: mock = tat ca rap deu chieu)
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
 * Tra ve chi tiet 1 rap kem danh sach halls
 */
router.get('/:id', (req, res) => {
    const cinema = cinemas.find(c => c.id === req.params.id);
    if (!cinema) {
        return res.status(404).json({ error: 'Không tìm thấy rạp' });
    }
    res.json(cinema);
});

module.exports = router;
