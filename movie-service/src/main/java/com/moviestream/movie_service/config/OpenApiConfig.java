package com.moviestream.movie_service.config;

import java.util.Collections;
import java.util.List;
import java.util.Map;

import org.springdoc.core.customizers.OperationCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Contact;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.info.License;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import io.swagger.v3.oas.models.servers.Server;

/**
 * OpenAPI 3.0 Configuration for MovieLoom Movie Catalog Service. Documents
 * movie discovery, search, filtering, admin movie CRUD and AI recommendation
 * proxy.
 */
@Configuration
public class OpenApiConfig {

    private static final Map<String, String[]> MOVIE_DOCS = Map.ofEntries(
            Map.entry("AdminMovieController.getAllMovies", new String[]{"Quản trị danh sách phim", "Lấy danh sách toàn bộ phim dành cho quản trị viên"}),
            Map.entry("AdminMovieController.createMovie", new String[]{"Thêm phim mới", "Tạo mới một bộ phim vào danh mục hệ thống"}),
            Map.entry("AdminMovieController.updateMovie", new String[]{"Chỉnh sửa thông tin phim", "Cập nhật thông tin chi tiết phim theo ID"}),
            Map.entry("AdminMovieController.deleteMovie", new String[]{"Xóa phim khỏi hệ thống", "Xóa bộ phim khỏi danh mục hệ thống theo ID"}),
            Map.entry("CollaborativeFilteringController.getRecommendations", new String[]{"Gợi ý phim theo hành vi (CF)", "Gợi ý phim cá nhân hóa dựa trên lịch sử xem và đánh giá của người dùng"}),
            Map.entry("MovieController.getAllMovies", new String[]{"Khám phá danh mục phim", "Lấy danh sách phim có phân trang, lọc theo thể loại và sắp xếp"}),
            Map.entry("MovieController.getMovieDetail", new String[]{"Chi tiết bộ phim", "Lấy thông tin chi tiết của một bộ phim theo ID"}),
            Map.entry("MovieController.search", new String[]{"Tìm kiếm phim", "Tìm kiếm phim theo từ khóa tiêu đề hoặc nội dung"}),
            Map.entry("MovieController.getTop10", new String[]{"Top 10 phim thịnh hành", "Lấy danh sách 10 phim được đánh giá cao và phổ biến nhất"}),
            Map.entry("MovieController.getUpcoming", new String[]{"Phim sắp chiếu", "Lấy danh sách các bộ phim sắp khởi chiếu tại rạp"}),
            Map.entry("MovieController.getGenres", new String[]{"Danh mục thể loại phim", "Lấy danh sách tất cả thể loại phim hiện có"}),
            Map.entry("MovieController.getMoviesByActor", new String[]{"Tìm phim theo diễn viên", "Tìm kiếm danh sách phim có sự tham gia của diễn viên"}),
            Map.entry("MovieController.getMovieStats", new String[]{"Thống kê danh mục phim", "Lấy tổng số phim và tổng số thể loại trong hệ thống"}),
            Map.entry("MovieController.getMoviesByIds", new String[]{"Tra cứu phim hàng loạt", "Lấy thông tin nhiều phim cùng lúc theo danh sách IDs"}),
            Map.entry("RecommendationController.getSimilarMovies", new String[]{"Gợi ý phim tương tự", "Gợi ý danh sách phim tương đồng nội dung dựa trên vector TF-IDF và cosine"}),
            Map.entry("RecommendationController.processChat", new String[]{"Tư vấn phim qua AI", "Gửi tin nhắn trò chuyện với AI để nhận gợi ý phim theo ngữ cảnh"}),
            Map.entry("RecommendationController.getHybridRecommendations", new String[]{"Gợi ý phim kết hợp (Hybrid)", "Gợi ý phim kết hợp đa mô hình Content-Based và Collaborative Filtering"}),
            Map.entry("RecommendationController.syncDbMoviesToAi", new String[]{"Đồng bộ dữ liệu sang AI Core", "Kích hoạt đồng bộ hóa dữ liệu phim mới sang AI Core Service"})
    );

    @Bean
    public OpenAPI customOpenAPI() {
        final String securitySchemeName = "bearerAuth";
        return new OpenAPI()
                .info(new Info()
                        .title("MovieLoom Movie API")
                        .description("Dịch vụ danh mục phim")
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
                                        .description("Nhập JSON Web Token (JWT) để xác thực các API yêu cầu quyền ADMIN hoặc đăng nhập.")
                        ));
    }

    @Bean
    public OperationCustomizer customizeMovieOperations() {
        return (operation, handlerMethod) -> {
            String className = handlerMethod.getBeanType().getSimpleName();
            String methodName = handlerMethod.getMethod().getName();

            // Bo sung va chuan hoa Tieng Viet cho summary va description neu chua co
            String[] doc = MOVIE_DOCS.get(className + "." + methodName);
            if (doc != null) {
                if (operation.getSummary() == null || operation.getSummary().isBlank()) {
                    operation.setSummary(doc[0]);
                }
                if (operation.getDescription() == null || operation.getDescription().isBlank()) {
                    operation.setDescription(doc[1]);
                }
            }

            if ("AdminMovieController".equals(className)) {
                // Endpoint quan tri: yeu cau quyen ADMIN
                operation.setSecurity(List.of(new SecurityRequirement().addList("bearerAuth")));
                String currentDesc = operation.getDescription() != null ? operation.getDescription() : "";
                if (!currentDesc.contains("Yêu cầu quyền ADMIN")) {
                    operation.setDescription((currentDesc.isEmpty() ? "" : currentDesc + " ") + "[Yêu cầu quyền ADMIN]");
                }
            } else if ("CollaborativeFilteringController".equals(className)) {
                // De xuat phim ca nhan hoa theo hanh vi (CF): yeu cau Bearer JWT
                operation.setSecurity(List.of(new SecurityRequirement().addList("bearerAuth")));
            } else {
                // Endpoint cong khai: kham pha phim, chi tiet phim, de xuat tong quat (o khoa mo)
                operation.setSecurity(Collections.emptyList());
            }
            return operation;
        };
    }
}
