package com.moviestream.interaction_service.config;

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
 * OpenAPI 3.0 Configuration for MovieLoom Interaction Service.
 * Documents user interactions: Movie Ratings, Watchlist, Favorites and Watch History.
 */
@Configuration
public class OpenApiConfig {

    private static final Map<String, String[]> INTERACTION_DOCS = Map.ofEntries(
        Map.entry("MovieRatingController.getMovieRating", new String[]{"Thống kê đánh giá phim", "Xem điểm trung bình, số lượng đánh giá và đánh giá của người dùng hiện tại"}),
        Map.entry("MovieRatingController.rateMovie", new String[]{"Đánh giá sao cho phim", "Gửi đánh giá điểm số (1-10) và nhận xét cho bộ phim"}),
        Map.entry("MovieRatingController.deleteRating", new String[]{"Xóa đánh giá của người dùng", "Xóa lượt đánh giá và điểm số đã chấm cho phim"}),
        Map.entry("MovieRatingController.getRatingsCount", new String[]{"Tổng số lượt đánh giá", "Lấy tổng số lượng đánh giá trên toàn hệ thống phục vụ thống kê"}),
        Map.entry("UserMovieController.getWatchlist", new String[]{"Danh sách phim xem sau", "Lấy danh sách phim trong Watchlist của người dùng"}),
        Map.entry("UserMovieController.addToWatchlist", new String[]{"Thêm phim vào xem sau", "Thêm một bộ phim vào danh sách Watchlist của người dùng"}),
        Map.entry("UserMovieController.removeFromWatchlist", new String[]{"Bỏ phim khỏi xem sau", "Xóa bộ phim khỏi danh sách Watchlist của người dùng"}),
        Map.entry("UserMovieController.checkInWatchlist", new String[]{"Kiểm tra phim trong xem sau", "Kiểm tra xem phim đã có trong Watchlist của người dùng hay chưa"}),
        Map.entry("UserMovieController.getFavorites", new String[]{"Danh sách phim yêu thích", "Lấy danh sách phim trong mục Favorites của người dùng"}),
        Map.entry("UserMovieController.addToFavorites", new String[]{"Thêm phim vào yêu thích", "Thêm một bộ phim vào danh sách yêu thích của người dùng"}),
        Map.entry("UserMovieController.removeFromFavorites", new String[]{"Bỏ phim khỏi yêu thích", "Xóa bộ phim khỏi danh sách yêu thích của người dùng"}),
        Map.entry("UserMovieController.checkInFavorites", new String[]{"Kiểm tra phim trong yêu thích", "Kiểm tra xem phim đã có trong mục Favorites của người dùng hay chưa"}),
        Map.entry("UserMovieController.getWatchHistory", new String[]{"Lịch sử xem phim", "Lấy danh sách lịch sử các phim người dùng đã xem"}),
        Map.entry("UserMovieController.markAsWatched", new String[]{"Ghi nhận đã xem phim", "Đánh dấu một bộ phim vào lịch sử xem phim của người dùng"}),
        Map.entry("UserMovieController.removeFromWatchHistory", new String[]{"Xóa khỏi lịch sử xem", "Xóa bộ phim khỏi lịch sử xem phim của người dùng"}),
        Map.entry("UserMovieController.checkInWatchHistory", new String[]{"Kiểm tra phim đã xem", "Kiểm tra xem phim đã có trong lịch sử xem hay chưa"})
    );

    @Bean
    public OpenAPI customOpenAPI() {
        final String securitySchemeName = "bearerAuth";
        return new OpenAPI()
                .info(new Info()
                        .title("MovieLoom Interaction API")
                        .description("Dịch vụ tương tác người dùng")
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
                                         .description("Nhập JSON Web Token (JWT) để xác thực các API yêu cầu quyền đăng nhập.")
                        ));
    }

    @Bean
    public OperationCustomizer customizeInteractionOperations() {
        return (operation, handlerMethod) -> {
            String className = handlerMethod.getBeanType().getSimpleName();
            String methodName = handlerMethod.getMethod().getName();

            // Bo sung va chuan hoa Tieng Viet cho summary va description neu chua co
            String[] doc = INTERACTION_DOCS.get(className + "." + methodName);
            if (doc != null) {
                if (operation.getSummary() == null || operation.getSummary().isBlank()) {
                    operation.setSummary(doc[0]);
                }
                if (operation.getDescription() == null || operation.getDescription().isBlank()) {
                    operation.setDescription(doc[1]);
                }
            }

            if ("MovieRatingController".equals(className)) {
                // Xem thong ke/danh gia chung cua phim va dem ratings la public
                if ("getMovieRating".equals(methodName) || "getRatingsCount".equals(methodName)) {
                    operation.setSecurity(Collections.emptyList());
                } else {
                    // Danh gia phim (rateMovie) va xoa danh gia (deleteRating) yeu cau Bearer JWT
                    operation.setSecurity(List.of(new SecurityRequirement().addList("bearerAuth")));
                }
            } else {
                // Toan bo tuong tac nguoi dung ca nhan (watchlist, favorites, watch-history) yeu cau Bearer JWT
                operation.setSecurity(List.of(new SecurityRequirement().addList("bearerAuth")));
            }
            return operation;
        };
    }
}
