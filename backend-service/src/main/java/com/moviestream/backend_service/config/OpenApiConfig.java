package com.moviestream.backend_service.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Contact;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.info.License;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import io.swagger.v3.oas.models.servers.Server;
import org.springdoc.core.customizers.OperationCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.Collections;
import java.util.List;
import java.util.Map;

/**
 * OpenAPI 3.0 Configuration for MovieLoom Identity Service.
 * Centralizes API info, Bearer JWT security scheme and default Gateway server routing.
 */
@Configuration
public class OpenApiConfig {

    private static final Map<String, String[]> IDENTITY_DOCS = Map.ofEntries(
        Map.entry("AdminBookingController.getAdminBookings", new String[]{"Tra cứu toàn bộ đơn đặt vé", "Lấy danh sách vé đã đặt trên toàn hệ thống kèm phân trang và lọc theo trạng thái, người dùng, suất chiếu"}),
        Map.entry("AdminBookingController.getAdminBookingStats", new String[]{"Thống kê tổng quan đơn vé", "Tổng hợp số lượng đơn vé theo các trạng thái (CONFIRMED, PENDING_PAYMENT, CANCELLED)"}),
        Map.entry("AdminBookingController.updateBookingStatus", new String[]{"Cập nhật trạng thái vé thủ công", "Cập nhật trạng thái vé xem phim theo quy định quản trị viên"}),
        Map.entry("AdminController.getAdminProfile", new String[]{"Kiểm tra quyền quản trị", "Xác nhận quyền ADMIN của tài khoản hiện tại"}),
        Map.entry("AdminStatsController.getStats", new String[]{"Thống kê tổng hợp hệ thống", "Tổng hợp số lượng phim, người dùng, đánh giá, đơn đặt vé và doanh thu"}),
        Map.entry("AdminUserController.getAllUsers", new String[]{"Danh sách người dùng", "Lấy danh sách tất cả người dùng trong hệ thống có phân trang"}),
        Map.entry("AdminUserController.updateUserRole", new String[]{"Cập nhật phân quyền người dùng", "Thay đổi quyền hạn vai trò (USER / ADMIN) cho người dùng theo ID"}),
        Map.entry("AdminUserController.deleteUser", new String[]{"Xóa tài khoản người dùng", "Xóa tài khoản người dùng khỏi hệ thống theo ID"}),
        Map.entry("BookingProxyController.getCinemas", new String[]{"Tra cứu danh sách rạp", "Lấy danh sách các rạp chiếu phim (hỗ trợ lọc theo phim hoặc thành phố)"}),
        Map.entry("BookingProxyController.getCinemaById", new String[]{"Chi tiết cụm rạp", "Lấy thông tin chi tiết của cụm rạp theo ID"}),
        Map.entry("BookingProxyController.getShowtimes", new String[]{"Tra cứu suất chiếu", "Lấy danh sách các suất chiếu theo rạp, phim và ngày"}),
        Map.entry("BookingProxyController.getSeats", new String[]{"Sơ đồ và trạng thái ghế", "Lấy thông tin ghế và trạng thái (AVAILABLE / BOOKED) của suất chiếu"}),
        Map.entry("BookingProxyController.createBooking", new String[]{"Proxy tạo đơn đặt vé xem phim", "Chuyển tiếp yêu cầu đặt vé sang Ticket Service (hỗ trợ Named Lock chống race condition)"}),
        Map.entry("BookingProxyController.getMyBookings", new String[]{"Lịch sử vé của người dùng", "Lấy danh sách các đơn đặt vé của tài khoản đang đăng nhập"}),
        Map.entry("BookingProxyController.cancelBooking", new String[]{"Hủy đơn đặt vé", "Hủy đơn đặt vé ở trạng thái chờ thanh toán (PENDING_PAYMENT)"}),
        Map.entry("BookingProxyController.createPaymentUrl", new String[]{"Tạo URL thanh toán VNPay", "Khởi tạo URL thanh toán VNPay Sandbox có chữ ký số HMAC-SHA512"}),
        Map.entry("BookingProxyController.handlePaymentReturn", new String[]{"Tiếp nhận callback thanh toán", "Tiếp nhận kết quả chuyển hướng từ cổng thanh toán VNPay"})
    );

    @Bean
    public OpenAPI customOpenAPI() {
        final String securitySchemeName = "bearerAuth";
        return new OpenAPI()
                .info(new Info()
                        .title("MovieLoom Identity API")
                        .description("Dịch vụ người dùng & xác thực")
                        .version("1.0.0")
                        .contact(new Contact().name("MovieLoom Engineering Team").email("dev@movieloom.local"))
                        .license(new License().name("Apache 2.0").url("https://www.apache.org/licenses/LICENSE-2.0")))
                .servers(List.of(
                        new Server().url("/").description("API Gateway Origin (Default)")
                ))
                .components(new Components()
                        .addSecuritySchemes(securitySchemeName,
                                new SecurityScheme()
                                        .name(securitySchemeName)
                                        .type(SecurityScheme.Type.HTTP)
                                        .scheme("bearer")
                                        .bearerFormat("JWT")
                                        .description("Nhập JSON Web Token (JWT) để xác thực các API yêu cầu quyền đăng nhập hoặc quyền ADMIN.")
                        ));
    }

    @Bean
    public OperationCustomizer customizeIdentityOperations() {
        return (operation, handlerMethod) -> {
            String className = handlerMethod.getBeanType().getSimpleName();
            String methodName = handlerMethod.getMethod().getName();

            // Bổ sung và chuẩn hóa Tiếng Việt cho summary và description nếu chưa có
            String[] doc = IDENTITY_DOCS.get(className + "." + methodName);
            if (doc != null) {
                if (operation.getSummary() == null || operation.getSummary().isBlank()) {
                    operation.setSummary(doc[0]);
                }
                if (operation.getDescription() == null || operation.getDescription().isBlank()) {
                    operation.setDescription(doc[1]);
                }
            }

            if ("AuthController".equals(className)) {
                // Endpoint công khai: đăng ký, đăng nhập
                operation.setSecurity(Collections.emptyList());
            } else if ("BookingProxyController".equals(className)) {
                // Tra cứu rạp, suất chiếu, sơ đồ ghế và callback return là public
                if ("getCinemas".equals(methodName) || "getCinemaById".equals(methodName)
                        || "getShowtimes".equals(methodName) || "getSeats".equals(methodName)
                        || "handlePaymentReturn".equals(methodName)) {
                    operation.setSecurity(Collections.emptyList());
                } else {
                    // Đặt vé, xem vé cá nhân, hủy vé, tạo url thanh toán yêu cầu JWT
                    operation.setSecurity(List.of(new SecurityRequirement().addList("bearerAuth")));
                }
            } else if (className.startsWith("Admin")) {
                // Endpoint quản trị: yêu cầu quyền ADMIN
                operation.setSecurity(List.of(new SecurityRequirement().addList("bearerAuth")));
                String currentDesc = operation.getDescription() != null ? operation.getDescription() : "";
                if (!currentDesc.contains("Yêu cầu quyền ADMIN")) {
                    operation.setDescription((currentDesc.isEmpty() ? "" : currentDesc + " ") + "[Yêu cầu quyền ADMIN]");
                }
            } else {
                // Endpoint người dùng thông thường: yêu cầu đăng nhập
                operation.setSecurity(List.of(new SecurityRequirement().addList("bearerAuth")));
            }
            return operation;
        };
    }
}
