/**
 * config/swagger.js — OpenAPI 3.0 Specification and Swagger UI for Ticket Service (Port 8002)
 * Aligned with actual database schema, Server-side Pricing, MySQL Named Lock and Gateway routing.
 */

const ticketOpenApiSpec = {
    openapi: '3.0.3',
    info: {
        title: 'MovieLoom Ticket Service API',
        description: 'Dịch vụ vé & đặt chỗ xem phim',
        version: '1.0.0',
        contact: {
            name: 'MovieLoom Engineering Team',
            email: 'dev@movieloom.local',
        },
    },
    servers: [
        { url: '/', description: 'API Gateway Origin (Default)' },
    ],
    components: {
        securitySchemes: {
            bearerAuth: {
                type: 'http',
                scheme: 'bearer',
                bearerFormat: 'JWT',
                description: 'Nhập JWT token đã được cấp phát từ Identity Service.',
            },
        },
        schemas: {
            Cinema: {
                type: 'object',
                properties: {
                    id: { type: 'string', example: 'c1' },
                    name: { type: 'string', example: 'CGV Vincom Đồng Khởi' },
                    brand: { type: 'string', example: 'CGV' },
                    address: { type: 'string', example: '72 Lê Thánh Tôn, Bến Nghé, Quận 1' },
                    city: { type: 'string', example: 'Hồ Chí Minh' },
                    district: { type: 'string', example: 'Quận 1' },
                    phone: { type: 'string', example: '1900 6017' },
                    hallCount: { type: 'integer', example: 7 },
                },
            },
            Showtime: {
                type: 'object',
                properties: {
                    id: { type: 'string', example: 'st_cgv-vincom-ba-trieu_hall-1_101_2026-11-20_1000' },
                    movieId: { type: 'string', example: '101' },
                    cinemaId: { type: 'string', example: 'c1' },
                    cinemaName: { type: 'string', example: 'CGV Vincom Đồng Khởi' },
                    hallName: { type: 'string', example: 'Cinema 1' },
                    hallType: { type: 'string', example: '2D' },
                    date: { type: 'string', example: '2026-11-20' },
                    startTime: { type: 'string', example: '10:00' },
                    endTime: { type: 'string', example: '12:15' },
                    price: { type: 'number', example: 95000 },
                },
            },
            SeatItem: {
                type: 'object',
                required: ['code'],
                properties: {
                    code: { type: 'string', example: 'A1', description: 'Mã vị trí ghế' },
                    type: { type: 'string', enum: ['STANDARD', 'VIP', 'COUPLE'], default: 'STANDARD', description: 'Loại ghế' },
                    price: { type: 'number', example: 95000, description: 'Giá vé (Server-side Pricing sẽ tính toán chính thức)' },
                },
            },
            SeatMapItem: {
                type: 'object',
                properties: {
                    code: { type: 'string', example: 'A1' },
                    row: { type: 'string', example: 'A' },
                    col: { type: 'integer', example: 1 },
                    type: { type: 'string', enum: ['STANDARD', 'VIP', 'COUPLE'], example: 'STANDARD' },
                    price: { type: 'number', example: 95000 },
                    status: { type: 'string', enum: ['AVAILABLE', 'BOOKED'], example: 'AVAILABLE', description: 'Trạng thái ghế: AVAILABLE (Trống) hoặc BOOKED (Đã đặt/đang giữ chỗ)' },
                },
            },
            SeatMapResponse: {
                type: 'object',
                properties: {
                    showtimeId: { type: 'string', example: 'st_cgv-vincom-ba-trieu_hall-1_101_2026-11-20_1000' },
                    totalSeats: { type: 'integer', example: 40 },
                    availableSeats: { type: 'integer', example: 38 },
                    layout: {
                        type: 'object',
                        properties: {
                            rows: { type: 'array', items: { type: 'string' }, example: ['A', 'B', 'C', 'D'] },
                            cols: { type: 'integer', example: 10 },
                        },
                    },
                    seats: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/SeatMapItem' },
                    },
                },
            },
            BookingRequest: {
                type: 'object',
                required: ['showtimeId', 'seats'],
                properties: {
                    showtimeId: { type: 'string', example: 'st_cgv-vincom-ba-trieu_hall-1_101_2026-11-20_1000', description: 'ID suất chiếu chuẩn (dạng: st_{cinemaId}_{hallId}_{movieId}_{date}_{slot})' },
                    seats: {
                        type: 'array',
                        minItems: 1,
                        maxItems: 8,
                        description: 'Danh sách từ 1 đến tối đa 8 ghế đặt. Đơn giá được Server-side Pricing tính toán lại độc lập để chống thao túng giá.',
                        items: { $ref: '#/components/schemas/SeatItem' },
                        example: [
                            { code: 'A1', type: 'STANDARD', price: 95000 },
                            { code: 'A2', type: 'STANDARD', price: 95000 },
                        ],
                    },
                    userId: { type: 'string', example: 'user@movieloom.local', description: 'Tùy chọn: chỉ Admin mới được đặt vé thay cho user khác; người dùng thông thường luôn lấy theo JWT' },
                    movieTitle: { type: 'string', example: 'Mai' },
                    moviePoster: { type: 'string', example: 'https://image.tmdb.org/t/p/w500/mai.jpg' },
                    paymentMethod: { type: 'string', enum: ['VNPAY', 'DIRECT'], default: 'VNPAY', description: 'Phương thức thanh toán (DIRECT chỉ dành cho ADMIN)' },
                    returnUrl: { type: 'string', example: 'http://localhost:5173/payment-result', description: 'URL chuyển tiếp kết quả sau thanh toán' },
                },
            },
            BookingDetail: {
                type: 'object',
                properties: {
                    id: { type: 'string', example: 'BK1234567890ABCDEF', description: 'Mã định danh đơn vé duy nhất' },
                    userId: { type: 'string', example: 'user@movieloom.local' },
                    movieId: { type: 'string', example: '101' },
                    movieTitle: { type: 'string', example: 'Mai' },
                    moviePoster: { type: 'string', example: 'https://image.tmdb.org/t/p/w500/mai.jpg' },
                    showtimeId: { type: 'string', example: 'st_cgv-vincom-ba-trieu_hall-1_101_2026-11-20_1000' },
                    cinemaId: { type: 'string', example: 'cgv-vincom-ba-trieu' },
                    cinemaName: { type: 'string', example: 'CGV Vincom Center Bà Triệu' },
                    hallName: { type: 'string', example: 'Screen 1 — Standard' },
                    hallType: { type: 'string', example: 'STANDARD' },
                    date: { type: 'string', example: '2026-11-20' },
                    startTime: { type: 'string', example: '10:00' },
                    endTime: { type: 'string', example: '12:15' },
                    seats: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/SeatItem' },
                    },
                    totalAmount: { type: 'number', example: 190000 },
                    paymentMethod: { type: 'string', example: 'VNPAY' },
                    paymentStatus: { type: 'string', enum: ['UNPAID', 'PAID', 'FAILED'], example: 'UNPAID' },
                    status: { type: 'string', enum: ['PENDING_PAYMENT', 'CONFIRMED', 'CANCELLED'], example: 'PENDING_PAYMENT' },
                    bookedAt: { type: 'string', format: 'date-time' },
                    qrCode: { type: 'string', example: 'MLOOM-BK1234567890ABCDEF' },
                },
            },
            BookingResponse: {
                type: 'object',
                properties: {
                    success: { type: 'boolean', example: true },
                    booking: { $ref: '#/components/schemas/BookingDetail' },
                    paymentUrl: { type: 'string', nullable: true, example: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?...' },
                    paymentStatusMessage: { type: 'string', nullable: true, example: 'Đơn vé đã được tạo thành công nhưng dịch vụ thanh toán đang bận...' },
                    canRetryPayment: { type: 'boolean', nullable: true, example: true },
                },
            },
        },
    },
    tags: [
        { name: 'Cinemas', description: 'Rạp chiếu' },
        { name: 'Showtimes', description: 'Suất chiếu & Ghế' },
        { name: 'Bookings', description: 'Đặt vé' },
        { name: 'Admin', description: 'Quản trị đặt vé' },
    ],
    paths: {
        '/cinemas': {
            get: {
                tags: ['Cinemas'],
                summary: 'Danh sách rạp chiếu phim',
                description: 'Lấy danh sách các rạp chiếu phim, hỗ trợ lọc theo thành phố hoặc mã phim.',
                security: [],
                parameters: [
                    { name: 'city', in: 'query', schema: { type: 'string' }, description: 'Lọc theo thành phố (ví dụ: Hà Nội, Hồ Chí Minh)' },
                    { name: 'movieId', in: 'query', schema: { type: 'string' }, description: 'Lọc rạp có chiếu phim tương ứng' },
                ],
                responses: {
                    200: {
                        description: 'Danh sách rạp chiếu',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: {
                                        total: { type: 'integer', example: 10 },
                                        cinemas: {
                                            type: 'array',
                                            items: { $ref: '#/components/schemas/Cinema' },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
        '/cinemas/{id}': {
            get: {
                tags: ['Cinemas'],
                summary: 'Chi tiết rạp chiếu phim',
                description: 'Lấy thông tin chi tiết của một rạp chiếu phim theo mã rạp (cinema ID).',
                security: [],
                parameters: [
                    { name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: 'ID của rạp' },
                ],
                responses: {
                    200: { description: 'Thông tin rạp chiếu' },
                    404: { description: 'Không tìm thấy rạp' },
                },
            },
        },
        '/showtimes': {
            get: {
                tags: ['Showtimes'],
                summary: 'Tra cứu danh sách suất chiếu',
                description: 'Tra cứu danh sách các suất chiếu phim theo mã phim, rạp chiếu hoặc ngày chiếu.',
                security: [],
                parameters: [
                    { name: 'movieId', in: 'query', schema: { type: 'string' }, description: 'Lọc theo mã phim' },
                    { name: 'cinemaId', in: 'query', schema: { type: 'string' }, description: 'Lọc theo mã rạp' },
                    { name: 'date', in: 'query', schema: { type: 'string', format: 'date' }, description: 'Ngày chiếu (YYYY-MM-DD)' },
                ],
                responses: {
                    200: {
                        description: 'Danh sách suất chiếu phù hợp',
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    properties: {
                                        total: { type: 'integer', example: 5 },
                                        showtimes: {
                                            type: 'array',
                                            items: { $ref: '#/components/schemas/Showtime' },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
        '/showtimes/{id}/seats': {
            get: {
                tags: ['Showtimes'],
                summary: 'Lấy sơ đồ ghế và trạng thái chỗ ngồi theo suất chiếu',
                description: 'Trả về ma trận ghế ngồi kèm trạng thái thực thời: AVAILABLE (Trống) hoặc BOOKED (Đã đặt / giữ chỗ).',
                security: [],
                parameters: [
                    { name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: 'ID suất chiếu' },
                ],
                responses: {
                    200: {
                        description: 'Sơ đồ ghế và tình trạng chỗ ngồi',
                        content: {
                            'application/json': {
                                schema: { $ref: '#/components/schemas/SeatMapResponse' },
                            },
                        },
                    },
                    404: { description: 'Suất chiếu không tồn tại' },
                },
            },
        },
        '/bookings': {
            post: {
                tags: ['Bookings'],
                summary: 'Tạo đơn đặt vé xem phim mới',
                description: 'Sử dụng MySQL Named Lock (st_lock_{showtimeId}) để chống race condition đặt trùng ghế. Tối đa 8 ghế/lần đặt. Đơn giá và tổng tiền được Server-side Pricing tính toán lại độc lập. Đơn vé được lưu trạng thái PENDING_PAYMENT, hỗ trợ thanh toán lại nếu Payment Service tạm thời không phản hồi.',
                security: [{ bearerAuth: [] }],
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/BookingRequest' },
                        },
                    },
                },
                responses: {
                    201: {
                        description: 'Tạo đặt vé thành công',
                        content: {
                            'application/json': {
                                schema: { $ref: '#/components/schemas/BookingResponse' },
                            },
                        },
                    },
                    400: { description: 'Dữ liệu không hợp lệ hoặc vượt quá 8 ghế' },
                    401: { description: 'Chưa đăng nhập' },
                    409: { description: 'Ghế đã có người đặt trước đó' },
                    503: { description: 'Hệ thống đang bận xử lý suất chiếu (Lock contention)' },
                },
            },
            get: {
                tags: ['Bookings'],
                summary: 'Lấy danh sách vé đã đặt của người dùng',
                description: 'Lấy lịch sử các đơn đặt vé của người dùng hiện tại theo mã tài khoản hoặc JWT.',
                security: [{ bearerAuth: [] }],
                parameters: [
                    { name: 'userId', in: 'query', schema: { type: 'string' }, description: 'ID người dùng (nếu gọi trực tiếp)' },
                ],
                responses: {
                    200: { description: 'Danh sách vé của người dùng' },
                    401: { description: 'Chưa xác thực' },
                },
            },
        },
        '/bookings/{id}': {
            get: {
                tags: ['Bookings'],
                summary: 'Xem chi tiết đơn đặt vé theo ID',
                description: 'Tra cứu thông tin chi tiết đơn đặt vé bao gồm phim, suất chiếu, danh sách ghế và trạng thái thanh toán.',
                security: [{ bearerAuth: [] }],
                parameters: [
                    { name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: 'ID đơn đặt vé (chuỗi BK...)' },
                ],
                responses: {
                    200: { description: 'Thông tin chi tiết vé' },
                    404: { description: 'Không tìm thấy đơn vé' },
                },
            },
            delete: {
                tags: ['Bookings'],
                summary: 'Hủy đơn đặt vé',
                description: 'Hủy đơn đặt vé ở trạng thái PENDING_PAYMENT và giải phóng ghế đã giữ. Không cho phép hủy đơn đã CONFIRMED hoặc PAID.',
                security: [{ bearerAuth: [] }],
                parameters: [
                    { name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: 'ID đơn đặt vé' },
                ],
                responses: {
                    200: { description: 'Hủy vé thành công, ghế đã được giải phóng' },
                    400: { description: 'Không thể hủy vé đã thanh toán hoặc đã hủy' },
                },
            },
        },
        '/api/v1/tickets/admin/bookings': {
            get: {
                tags: ['Admin'],
                summary: 'Tra cứu danh sách toàn bộ đặt vé [Yêu cầu quyền ADMIN]',
                description: 'Truy cập qua Gateway rewrite: /api/v1/tickets/admin/bookings -> Ticket Service /admin/bookings. Yêu cầu Bearer token có role ADMIN.',
                security: [{ bearerAuth: [] }],
                parameters: [
                    { name: 'search', in: 'query', schema: { type: 'string' }, description: 'Tìm theo mã vé, tên phim, mã giao dịch' },
                    { name: 'status', in: 'query', schema: { type: 'string', enum: ['ALL', 'PENDING_PAYMENT', 'CONFIRMED', 'CANCELLED'] } },
                    { name: 'paymentStatus', in: 'query', schema: { type: 'string', enum: ['ALL', 'UNPAID', 'PAID', 'FAILED'] } },
                    { name: 'cinemaId', in: 'query', schema: { type: 'string' } },
                    { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
                    { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } },
                ],
                responses: {
                    200: { description: 'Danh sách đặt vé phân trang' },
                    401: { description: 'Chưa đăng nhập' },
                    403: { description: 'Từ chối truy cập — yêu cầu quyền ADMIN' },
                },
            },
        },
        '/api/v1/tickets/admin/stats': {
            get: {
                tags: ['Admin'],
                summary: 'Thống kê tổng quan doanh thu và vé [Yêu cầu quyền ADMIN]',
                description: 'Doanh thu tính chính xác từ các đơn vé đã thanh toán thành công (paymentStatus = PAID và status = CONFIRMED).',
                security: [{ bearerAuth: [] }],
                responses: {
                    200: { description: 'Báo cáo số liệu thống kê doanh thu' },
                    401: { description: 'Chưa đăng nhập' },
                    403: { description: 'Từ chối truy cập — yêu cầu quyền ADMIN' },
                },
            },
        },
        '/api/v1/tickets/admin/bookings/{id}/status': {
            put: {
                tags: ['Admin'],
                summary: 'Cập nhật trạng thái đặt vé thủ công [Yêu cầu quyền ADMIN]',
                description: 'Cập nhật trạng thái đơn vé tuân thủ máy trạng thái nghiêm ngặt:\n- Cặp trạng thái hợp lệ: [PENDING_PAYMENT, UNPAID], [CONFIRMED, PAID], [CANCELLED, FAILED].\n- Không thể hạ cấp hoặc hủy đơn vé đã thanh toán thành công (PAID).\n- Không thể tái kích hoạt đơn vé đã bị hủy (CANCELLED).\n- Chặn Admin tự ý đánh dấu PAID cho đơn vé VNPay (bắt buộc qua luồng đối soát IPN/Return có HMAC-SHA512).',
                security: [{ bearerAuth: [] }],
                parameters: [
                    { name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: 'Mã đơn vé (BK...)' },
                ],
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                properties: {
                                    status: { type: 'string', enum: ['PENDING_PAYMENT', 'CONFIRMED', 'CANCELLED'], description: 'Trạng thái đơn vé' },
                                    paymentStatus: { type: 'string', enum: ['UNPAID', 'PAID', 'FAILED'], description: 'Trạng thái thanh toán' },
                                },
                            },
                        },
                    },
                },
                responses: {
                    200: { description: 'Cập nhật trạng thái thành công' },
                    400: { description: 'Tổ hợp trạng thái không hợp lệ hoặc vi phạm quy tắc máy trạng thái' },
                    401: { description: 'Chưa đăng nhập' },
                    403: { description: 'Từ chối truy cập — yêu cầu quyền ADMIN' },
                    404: { description: 'Không tìm thấy đơn vé' },
                },
            },
        },
    },
};

const swaggerHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>MovieLoom Ticket Service - Swagger UI</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5.11.0/swagger-ui.css" />
  <style>
    body { margin: 0; background: #fafafa; }
    .topbar { display: none; }
  </style>
</head>
<body>
<div id="swagger-ui"></div>
<script src="https://unpkg.com/swagger-ui-dist@5.11.0/swagger-ui-bundle.js" crossorigin></script>
<script>
  window.onload = () => {
    window.ui = SwaggerUIBundle({
      url: '/openapi.json',
      dom_id: '#swagger-ui',
      deepLinking: true,
      presets: [
        SwaggerUIBundle.presets.apis,
        SwaggerUIBundle.SwaggerUIStandalonePreset
      ],
      layout: "BaseLayout"
    });
  };
</script>
</body>
</html>`;

function isSwaggerEnabled() {
    const val = String(process.env.SWAGGER_ENABLED || 'false').trim().toLowerCase();
    return val === 'true' || val === '1' || val === 'yes';
}

function setupSwagger(app) {
    if (!isSwaggerEnabled()) {
        return;
    }

    app.get('/openapi.json', (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.json(ticketOpenApiSpec);
    });

    app.get('/api-docs', (req, res) => {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.send(swaggerHtml);
    });
}

module.exports = {
    ticketOpenApiSpec,
    setupSwagger,
};
