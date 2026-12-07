const express = require('express');
const router = express.Router();
const cinemas = require('../data/cinemas');

// Lay danh sach rap, ho tro loc theo thanh pho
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

// Lay chi tiet 1 rap kem danh sach phong chieu
router.get('/:id', (req, res) => {
    const cinema = cinemas.find(c => c.id === req.params.id);
    if (!cinema) {
        return res.status(404).json({ error: 'Không tìm thấy rạp' });
    }
    res.json(cinema);
});

module.exports = router;
