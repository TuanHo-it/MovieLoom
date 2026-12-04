/**
 * config/swagger.js - OpenAPI 3.0 Specification and Swagger UI for Payment Service (Port 8004)
 * Aligned with VNPay v2.1.0 (HMAC-SHA512), Financial Ledger Durability, Gateway routing and accurate schemas.
 * Includes read-only callback/webhook specifications with disabled Try-it-out.
 */

const paymentOpenApiSpec = {
    openapi: '3.0.3',
    info: {
        title: 'MovieLoom Payment Service API',
        description: 'Dịch vụ thanh toán VNPay Sandbox',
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
            CreatePaymentUrlRequest: {
                type: 'object',
                required: ['bookingId'],
                properties: {
                    bookingId: { type: 'string', example: 'BK1234567890ABCDEF', description: 'Mã đơn đặt vé từ Ticket Service' },
                    bankCode: { type: 'string', example: 'NCB', description: 'Mã phương thức/ngân hàng VNPay Sandbox (NCB, VNPAYQR, VISA, ...). Bỏ trống để chọn tại cổng VNPay.' },
                    returnUrl: { type: 'string', example: 'http://localhost:5173/payment-result', description: 'URL điều hướng người dùng quay lại sau khi hoàn tất giao dịch tại cổng VNPay' },
                },
            },
            CreatePaymentUrlResponse: {
                type: 'object',
                properties: {
                    success: { type: 'boolean', example: true },
                    bookingId: { type: 'string', example: 'BK1234567890ABCDEF' },
                    totalAmount: { type: 'number', example: 190000 },
                    paymentUrl: {
                        type: 'string',
                        example: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?vnp_Amount=19000000&vnp_Command=pay&vnp_CreateDate=20261119110000&vnp_CurrCode=VND&vnp_IpAddr=127.0.0.1&vnp_Locale=vn&vnp_OrderInfo=Thanh+toan+ve+Mai+-+Ma%3A+BK1234567890ABCDEF&vnp_OrderType=other&vnp_ReturnUrl=http%3A%2F%2Flocalhost%3A5173%2Fpayment-result&vnp_TmnCode=DEMO&vnp_TxnRef=TX12345678&vnp_Version=2.1.0&vnp_SecureHash=abcdef123456...',
                        description: 'URL thanh toán VNPay Sandbox có gắn mã HMAC-SHA512 Message Authentication Code',
                    },
                },
            },
            PaymentReturnResult: {
                type: 'object',
                properties: {
                    success: { type: 'boolean', example: true },
                    isVerified: { type: 'boolean', example: true, description: 'Xác thực chữ ký HMAC-SHA512 thành công' },
                    isSuccess: { type: 'boolean', example: true, description: 'Trạng thái giao dịch thành công (vnp_ResponseCode = 00 & vnp_TransactionStatus = 00)' },
                    ticketSynced: { type: 'boolean', example: true, description: 'Trạng thái đồng bộ với Ticket Service' },
                    message: { type: 'string', example: 'Thanh toán vé xem phim thành công!' },
                    booking: { type: 'object', description: 'Thông tin đơn vé sau khi xử lý' },
                    transaction: {
                        type: 'object',
                        properties: {
                            transactionNo: { type: 'string', example: '14234567' },
                            bankCode: { type: 'string', example: 'NCB' },
                            amount: { type: 'number', example: 190000 },
                            payDate: { type: 'string', example: '20261119110500' },
                            orderInfo: { type: 'string', example: 'Thanh toan ve Mai - Ma: BK1234567890ABCDEF' },
                        },
                    },
                },
            },
            IpnResponse: {
                type: 'object',
                properties: {
                    RspCode: { type: 'string', example: '00', description: 'Mã phản hồi chuẩn VNPay IPN: 00 (Confirm Success), 01 (Order not found), 02 (Order already confirmed), 04 (Invalid Amount), 97 (Invalid Checksum), 99 (Unknown error)' },
                    Message: { type: 'string', example: 'Confirm Success' },
                },
            },
        },
    },
    tags: [
        { name: 'Payments', description: 'Thanh toán VNPay' },
        { name: 'Callbacks (Read-Only)', description: 'Callback & Webhook từ VNPay (Tài liệu đặc tả Read-Only, vô hiệu hóa Try-it-out)' },
        { name: 'Admin', description: 'Quản trị đối soát' },
    ],
    paths: {
        '/payments/create-url': {
            post: {
                tags: ['Payments'],
                summary: 'Khởi tạo URL thanh toán VNPay Sandbox',
                description: 'Lưu bản ghi giao dịch INITIATED bền vững vào bảng payment_transactions, ký số bảo mật chuẩn HMAC-SHA512 Message Authentication Code và trả về URL chuyển hướng sang cổng thanh toán VNPay Sandbox.',
                security: [{ bearerAuth: [] }],
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/CreatePaymentUrlRequest' },
                        },
                    },
                },
                responses: {
                    200: {
                        description: 'Khởi tạo URL thanh toán thành công',
                        content: {
                            'application/json': {
                                schema: { $ref: '#/components/schemas/CreatePaymentUrlResponse' },
                            },
                        },
                    },
                    400: { description: 'Thiếu bookingId hoặc đơn vé đã bị hủy / đã thanh toán' },
                    401: { description: 'Chưa đăng nhập' },
                    403: { description: 'Không có quyền thanh toán cho đơn vé của người khác' },
                    500: { description: 'Lỗi cơ sở dữ liệu khi lưu bản ghi khởi tạo' },
                },
                callbacks: {
                    vnpayReturnCallback: {
                        '{$request.body#/returnUrl}?vnp_TxnRef={txnRef}&vnp_Amount={amount}&vnp_ResponseCode={code}&vnp_TransactionStatus={status}&vnp_TransactionNo={no}&vnp_SecureHash={hash}': {
                            get: {
                                summary: 'VNPay Browser Return Callback (Client-side Redirection)',
                                description: 'Callback điều hướng trình duyệt người dùng từ cổng VNPay về client/hệ thống sau khi thanh toán',
                                responses: {
                                    200: {
                                        description: 'Xử lý kết quả giao dịch và hiển thị cho người dùng',
                                        content: {
                                            'application/json': {
                                                schema: { $ref: '#/components/schemas/PaymentReturnResult' },
                                            },
                                        },
                                    },
                                },
                            },
                        },
                    },
                    vnpayIpnWebhook: {
                        '/payments/vnpay-ipn?vnp_TxnRef={txnRef}&vnp_Amount={amount}&vnp_ResponseCode={code}&vnp_TransactionStatus={status}&vnp_TransactionNo={no}&vnp_SecureHash={hash}': {
                            get: {
                                summary: 'VNPay Server-to-Server Webhook (IPN)',
                                description: 'Webhook máy chủ VNPay gọi ngầm độc lập với browser để xác nhận giao dịch',
                                responses: {
                                    200: {
                                        description: 'Phản hồi chuẩn VNPay RspCode 00/01/02/97/99',
                                        content: {
                                            'application/json': {
                                                schema: { $ref: '#/components/schemas/IpnResponse' },
                                            },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
        '/payments/vnpay-return': {
            get: {
                tags: ['Callbacks (Read-Only)'],
                summary: 'Callback tiếp nhận kết quả thanh toán từ VNPay [Read-Only Callback]',
                description: 'Endpoint tiếp nhận chuyển hướng trình duyệt của người dùng từ cổng VNPay Sandbox về hệ thống. Xác thực tính toàn vẹn thông qua HMAC-SHA512 Message Authentication Code, kiểm tra bắt buộc vnp_TransactionStatus theo chuẩn VNPay v2.1.0, ghi nhận trạng thái vào sổ cái thanh toán và đồng bộ xác nhận vé sang Ticket Service.\n\nĐặc tả Read-Only: Endpoint này chỉ phục vụ trình duyệt nhận callback tự động từ VNPay kèm chữ ký hợp lệ. Nút "Try it out" đã được vô hiệu hóa trên giao diện Swagger UI để tránh gọi sai mục đích.',
                security: [],
                'x-try-it-out-enabled': false,
                parameters: [
                    { name: 'vnp_TxnRef', in: 'query', required: true, schema: { type: 'string' }, description: 'Mã lượt thanh toán nội bộ (Payment Attempt ID)' },
                    { name: 'vnp_Amount', in: 'query', required: true, schema: { type: 'string' }, description: 'Số tiền thanh toán x100 theo quy định VNPay' },
                    { name: 'vnp_ResponseCode', in: 'query', required: true, schema: { type: 'string' }, description: 'Mã kết quả giao dịch (00 = Thành công)' },
                    { name: 'vnp_TransactionStatus', in: 'query', required: true, schema: { type: 'string' }, description: 'Trạng thái giao dịch chuẩn VNPay v2.1.0 (00 = Thành công, 02 = Thất bại)' },
                    { name: 'vnp_TransactionNo', in: 'query', schema: { type: 'string' }, description: 'Mã số giao dịch ghi nhận tại hệ thống ngân hàng / VNPay' },
                    { name: 'vnp_BankCode', in: 'query', schema: { type: 'string' }, description: 'Mã ngân hàng thực hiện' },
                    { name: 'vnp_PayDate', in: 'query', schema: { type: 'string' }, description: 'Thời gian thanh toán (YYYYMMDDHHmmss)' },
                    { name: 'vnp_OrderInfo', in: 'query', schema: { type: 'string' }, description: 'Thông tin nội dung thanh toán' },
                    { name: 'vnp_SecureHash', in: 'query', required: true, schema: { type: 'string' }, description: 'Mã băm HMAC-SHA512 Message Authentication Code do cổng VNPay sinh ra' },
                ],
                responses: {
                    200: {
                        description: 'Kết quả xử lý thanh toán',
                        content: {
                            'application/json': {
                                schema: { $ref: '#/components/schemas/PaymentReturnResult' },
                            },
                        },
                    },
                    400: { description: 'Chữ ký số không hợp lệ (Invalid Checksum) hoặc thiếu tham số bắt buộc' },
                    500: { description: 'Lỗi ghi cơ sở dữ liệu sổ cái thanh toán' },
                },
            },
        },
        '/payments/vnpay-ipn': {
            get: {
                tags: ['Callbacks (Read-Only)'],
                summary: 'Webhook Server-to-Server tiếp nhận IPN từ VNPay [Read-Only Webhook]',
                description: 'Webhook Server-to-Server được máy chủ VNPay gọi ngầm độc lập với người dùng để xác nhận kết quả thanh toán. Kiểm tra HMAC-SHA512 Message Authentication Code, xử lý idempotent theo từng attempt và transaction number, bảo toàn lịch sử giao dịch.\n\nĐặc tả Read-Only: Endpoint này chỉ dành riêng cho máy chủ VNPay gọi sang kèm chữ ký hợp lệ. Nút "Try it out" đã được vô hiệu hóa trên giao diện Swagger UI để tránh gọi sai mục đích.',
                security: [],
                'x-try-it-out-enabled': false,
                parameters: [
                    { name: 'vnp_TxnRef', in: 'query', required: true, schema: { type: 'string' }, description: 'Mã lượt thanh toán' },
                    { name: 'vnp_Amount', in: 'query', required: true, schema: { type: 'string' }, description: 'Số tiền thanh toán x100' },
                    { name: 'vnp_ResponseCode', in: 'query', required: true, schema: { type: 'string' }, description: 'Mã phản hồi' },
                    { name: 'vnp_TransactionStatus', in: 'query', required: true, schema: { type: 'string' }, description: 'Trạng thái giao dịch chuẩn v2.1.0' },
                    { name: 'vnp_TransactionNo', in: 'query', schema: { type: 'string' }, description: 'Mã số giao dịch ngân hàng' },
                    { name: 'vnp_SecureHash', in: 'query', required: true, schema: { type: 'string' }, description: 'Chữ ký băm HMAC-SHA512' },
                ],
                responses: {
                    200: {
                        description: 'Phản hồi chuẩn VNPay IPN specification (RspCode 00/01/02/04/97/99)',
                        content: {
                            'application/json': {
                                schema: { $ref: '#/components/schemas/IpnResponse' },
                            },
                        },
                    },
                },
            },
        },
        '/payments/reconcile': {
            post: {
                tags: ['Admin'],
                summary: 'Kích hoạt tiến trình đối soát giao dịch [Yêu cầu quyền ADMIN]',
                description: 'Kiểm tra các giao dịch đang ở trạng thái chờ (INITIATED), đối soát với Ticket Service để cập nhật trạng thái hoặc đồng bộ lại vé. Yêu cầu Bearer token có role ADMIN.',
                security: [{ bearerAuth: [] }],
                responses: {
                    200: { description: 'Tiến trình đối soát hoàn tất thành công' },
                    401: { description: 'Chưa đăng nhập' },
                    403: { description: 'Từ chối truy cập — yêu cầu quyền ADMIN' },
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
  <title>MovieLoom Payment Service - Swagger UI</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5.11.0/swagger-ui.css" />
  <style>
    body { margin: 0; background: #fafafa; }
    .topbar { display: none; }
    /* Vô hiệu hóa nút Try-it-out đối với Return và IPN Callbacks */
    .opblock[id*="vnpay-return"] .try-out,
    .opblock[id*="vnpay_return"] .try-out,
    .opblock[id*="vnpay-ipn"] .try-out,
    .opblock[id*="vnpay_ipn"] .try-out,
    .opblock-tag-section[id*="Callbacks"] .try-out {
      display: none !important;
    }
  </style>
</head>
<body>
<div id="swagger-ui"></div>
<script src="https://unpkg.com/swagger-ui-dist@5.11.0/swagger-ui-bundle.js" crossorigin></script>
<script>
  // Plugin vô hiệu hóa nút Try-it-out cho các endpoint Read-Only Callback
  const DisableTryItOutForCallbacksPlugin = function() {
    return {
      wrapComponents: {
        TryItOutButton: (Original, system) => (props) => {
          const path = (props && props.path) || '';
          if (path.includes('vnpay-return') || path.includes('vnpay-ipn')) {
            return null; // Không render nút Try it out
          }
          return React.createElement(Original, props);
        }
      }
    };
  };

  window.onload = () => {
    window.ui = SwaggerUIBundle({
      url: '/openapi.json',
      dom_id: '#swagger-ui',
      deepLinking: true,
      presets: [
        SwaggerUIBundle.presets.apis,
        SwaggerUIBundle.SwaggerUIStandalonePreset
      ],
      plugins: [
        DisableTryItOutForCallbacksPlugin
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
        res.json(paymentOpenApiSpec);
    });

    app.get('/api-docs', (req, res) => {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.send(swaggerHtml);
    });
}

module.exports = {
    paymentOpenApiSpec,
    setupSwagger,
};
