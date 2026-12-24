package com.moviestream.gateway.filter;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.mock.http.server.reactive.MockServerHttpRequest;
import org.springframework.mock.web.server.MockServerWebExchange;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class JwtAuthFilterTest {

    private static final String TEST_SECRET = "test-secret-key-must-be-at-least-32-bytes-long-for-hmac-sha256";
    private SecretKey signingKey;
    private JwtAuthFilter filter;

    @BeforeEach
    void setUp() {
        signingKey = Keys.hmacShaKeyFor(TEST_SECRET.getBytes(StandardCharsets.UTF_8));
        filter = new JwtAuthFilter(TEST_SECRET);
    }

    private String createToken(String subject, String role, Object userId, String fullName, Duration expiry) {
        Instant now = Instant.now();
        return Jwts.builder()
                .subject(subject)
                .claim("role", role)
                .claim("userId", userId)
                .claim("fullName", fullName)
                .issuedAt(Date.from(now))
                .expiration(Date.from(now.plus(expiry)))
                .signWith(signingKey)
                .compact();
    }

    @Test
    @DisplayName("Kịch bản 1: Public API không có JWT được phép đi tiếp")
    void publicApiWithoutJwt_ShouldPass() {
        MockServerHttpRequest request = MockServerHttpRequest
                .get("/api/v1/movies")
                .build();
        ServerWebExchange exchange = MockServerWebExchange.from(request);

        AtomicBoolean chainCalled = new AtomicBoolean(false);
        GatewayFilterChain chain = ex -> {
            chainCalled.set(true);
            return Mono.empty();
        };

        filter.filter(exchange, chain).block();

        assertThat(chainCalled.get()).isTrue();
        assertThat(exchange.getResponse().getStatusCode()).isNull();
    }

    @Test
    @DisplayName("Kịch bản 2: Protected API không có JWT phải trả về 401 Unauthorized")
    void protectedApiWithoutJwt_ShouldReturn401() {
        MockServerHttpRequest request = MockServerHttpRequest
                .get("/api/v1/user/profile")
                .build();
        ServerWebExchange exchange = MockServerWebExchange.from(request);

        AtomicBoolean chainCalled = new AtomicBoolean(false);
        GatewayFilterChain chain = ex -> {
            chainCalled.set(true);
            return Mono.empty();
        };

        filter.filter(exchange, chain).block();

        assertThat(chainCalled.get()).isFalse();
        assertThat(exchange.getResponse().getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    @DisplayName("Kịch bản 3: JWT hợp lệ của USER truy cập tài nguyên USER thành công")
    void validUserJwt_ShouldPassAndInjectHeaders() {
        String token = createToken("user@example.com", "USER", 101, "Nguyen Van A", Duration.ofHours(1));

        MockServerHttpRequest request = MockServerHttpRequest
                .get("/api/v1/user/profile")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .build();
        ServerWebExchange exchange = MockServerWebExchange.from(request);

        AtomicReference<ServerWebExchange> filteredExchange = new AtomicReference<>();
        GatewayFilterChain chain = ex -> {
            filteredExchange.set(ex);
            return Mono.empty();
        };

        filter.filter(exchange, chain).block();

        assertThat(filteredExchange.get()).isNotNull();
        HttpHeaders forwardedHeaders = filteredExchange.get().getRequest().getHeaders();
        assertThat(forwardedHeaders.getFirst("X-User-Email")).isEqualTo("user@example.com");
        assertThat(forwardedHeaders.getFirst("X-User-Id")).isEqualTo("101");
        assertThat(forwardedHeaders.getFirst("X-User-Role")).isEqualTo("USER");
        assertThat(forwardedHeaders.getFirst("X-User-FullName")).isEqualTo("Nguyen Van A");
    }

    @Test
    @DisplayName("Kịch bản 4: JWT hợp lệ của ADMIN truy cập Admin API thành công")
    void validAdminJwt_ShouldPassAdminPath() {
        String token = createToken("admin@movieloom.com", "ADMIN", 1, "System Admin", Duration.ofHours(1));

        MockServerHttpRequest request = MockServerHttpRequest
                .get("/api/v1/admin/movies")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .build();
        ServerWebExchange exchange = MockServerWebExchange.from(request);

        AtomicReference<ServerWebExchange> filteredExchange = new AtomicReference<>();
        GatewayFilterChain chain = ex -> {
            filteredExchange.set(ex);
            return Mono.empty();
        };

        filter.filter(exchange, chain).block();

        assertThat(filteredExchange.get()).isNotNull();
        HttpHeaders forwardedHeaders = filteredExchange.get().getRequest().getHeaders();
        assertThat(forwardedHeaders.getFirst("X-User-Email")).isEqualTo("admin@movieloom.com");
        assertThat(forwardedHeaders.getFirst("X-User-Role")).isEqualTo("ADMIN");
    }

    @Test
    @DisplayName("Kịch bản 5: JWT hết hạn phải trả về 401 Unauthorized")
    void expiredJwt_ShouldReturn401() {
        String expiredToken = createToken("user@example.com", "USER", 101, "User", Duration.ofSeconds(-10));

        MockServerHttpRequest request = MockServerHttpRequest
                .get("/api/v1/user/profile")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + expiredToken)
                .build();
        ServerWebExchange exchange = MockServerWebExchange.from(request);

        AtomicBoolean chainCalled = new AtomicBoolean(false);
        GatewayFilterChain chain = ex -> {
            chainCalled.set(true);
            return Mono.empty();
        };

        filter.filter(exchange, chain).block();

        assertThat(chainCalled.get()).isFalse();
        assertThat(exchange.getResponse().getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    @DisplayName("Kịch bản 6: JWT bị giả mạo payload hoặc thay đổi chữ ký phải trả về 401")
    void tamperedJwt_ShouldReturn401() {
        String validToken = createToken("user@example.com", "USER", 101, "User", Duration.ofHours(1));
        String tamperedToken = validToken.substring(0, validToken.length() - 5) + "abcde";

        MockServerHttpRequest request = MockServerHttpRequest
                .get("/api/v1/user/profile")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + tamperedToken)
                .build();
        ServerWebExchange exchange = MockServerWebExchange.from(request);

        AtomicBoolean chainCalled = new AtomicBoolean(false);
        GatewayFilterChain chain = ex -> {
            chainCalled.set(true);
            return Mono.empty();
        };

        filter.filter(exchange, chain).block();

        assertThat(chainCalled.get()).isFalse();
        assertThat(exchange.getResponse().getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    @DisplayName("Kịch bản 7: JWT không đúng định dạng phải trả về 401 Unauthorized")
    void malformedJwt_ShouldReturn401() {
        MockServerHttpRequest request = MockServerHttpRequest
                .get("/api/v1/user/profile")
                .header(HttpHeaders.AUTHORIZATION, "Bearer not.a.valid.jwt")
                .build();
        ServerWebExchange exchange = MockServerWebExchange.from(request);

        AtomicBoolean chainCalled = new AtomicBoolean(false);
        GatewayFilterChain chain = ex -> {
            chainCalled.set(true);
            return Mono.empty();
        };

        filter.filter(exchange, chain).block();

        assertThat(chainCalled.get()).isFalse();
        assertThat(exchange.getResponse().getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    @DisplayName("Kịch bản 8: USER thường cố truy cập /api/v1/admin/** phải trả về 403 Forbidden")
    void userAccessingAdminEndpoint_ShouldReturn403() {
        String token = createToken("user@example.com", "USER", 101, "Regular User", Duration.ofHours(1));

        MockServerHttpRequest request = MockServerHttpRequest
                .get("/api/v1/admin/users")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .build();
        ServerWebExchange exchange = MockServerWebExchange.from(request);

        AtomicBoolean chainCalled = new AtomicBoolean(false);
        GatewayFilterChain chain = ex -> {
            chainCalled.set(true);
            return Mono.empty();
        };

        filter.filter(exchange, chain).block();

        assertThat(chainCalled.get()).isFalse();
        assertThat(exchange.getResponse().getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test
    @DisplayName("Kịch bản 9: Client giả mạo X-User-Role: ADMIN phải bị loại bỏ và ghi đè")
    void spoofedAdminRoleHeader_ShouldBeStrippedAndOverwritten() {
        String token = createToken("user@example.com", "USER", 101, "Regular User", Duration.ofHours(1));

        MockServerHttpRequest request = MockServerHttpRequest
                .get("/api/v1/user/profile")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .header("X-User-Role", "ADMIN") // Gia lap client gui header gia mao
                .build();
        ServerWebExchange exchange = MockServerWebExchange.from(request);

        AtomicReference<ServerWebExchange> filteredExchange = new AtomicReference<>();
        GatewayFilterChain chain = ex -> {
            filteredExchange.set(ex);
            return Mono.empty();
        };

        filter.filter(exchange, chain).block();

        assertThat(filteredExchange.get()).isNotNull();
        // Quyen chuyen tiep phai la USER tu claims, khong phai ADMIN
        assertThat(filteredExchange.get().getRequest().getHeaders().getFirst("X-User-Role")).isEqualTo("USER");
    }

    @Test
    @DisplayName("Kịch bản 10: Client giả mạo X-User-Id trên public API phải bị loại bỏ hoàn toàn")
    void spoofedUserIdOnPublicApi_ShouldBeStripped() {
        MockServerHttpRequest request = MockServerHttpRequest
                .get("/api/v1/movies")
                .header("X-User-Id", "9999")
                .header("X-User-Role", "ADMIN")
                .header("X-User-Email", "admin@spoofed.com")
                .build();
        ServerWebExchange exchange = MockServerWebExchange.from(request);

        AtomicReference<ServerWebExchange> filteredExchange = new AtomicReference<>();
        GatewayFilterChain chain = ex -> {
            filteredExchange.set(ex);
            return Mono.empty();
        };

        filter.filter(exchange, chain).block();

        assertThat(filteredExchange.get()).isNotNull();
        HttpHeaders forwardedHeaders = filteredExchange.get().getRequest().getHeaders();
        assertThat(forwardedHeaders.containsKey("X-User-Id")).isFalse();
        assertThat(forwardedHeaders.containsKey("X-User-Role")).isFalse();
        assertThat(forwardedHeaders.containsKey("X-User-Email")).isFalse();
    }

    @Test
    @DisplayName("Kịch bản 11: CORS Preflight OPTIONS trên protected path không bị chặn")
    void preflightOptionsRequest_ShouldPassWithoutAuth() {
        MockServerHttpRequest request = MockServerHttpRequest
                .options("/api/v1/admin/movies")
                .header(HttpHeaders.ORIGIN, "http://localhost:5173")
                .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "POST")
                .build();
        ServerWebExchange exchange = MockServerWebExchange.from(request);

        AtomicBoolean chainCalled = new AtomicBoolean(false);
        GatewayFilterChain chain = ex -> {
            chainCalled.set(true);
            return Mono.empty();
        };

        filter.filter(exchange, chain).block();

        assertThat(chainCalled.get()).isTrue();
        assertThat(exchange.getResponse().getStatusCode()).isNull();
    }

    @Test
    @DisplayName("Kịch bản 12: Truy cập booking (/bookings) khi chưa đăng nhập phải bị 401")
    void accessBookingsWithoutAuth_ShouldReturn401() {
        MockServerHttpRequest request = MockServerHttpRequest
                .post("/bookings")
                .build();
        ServerWebExchange exchange = MockServerWebExchange.from(request);

        AtomicBoolean chainCalled = new AtomicBoolean(false);
        GatewayFilterChain chain = ex -> {
            chainCalled.set(true);
            return Mono.empty();
        };

        filter.filter(exchange, chain).block();

        assertThat(chainCalled.get()).isFalse();
        assertThat(exchange.getResponse().getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    @DisplayName("Kịch bản 13: Truy cập booking qua legacy route (/api/v1/tickets/bookings) khi chưa đăng nhập phải bị 401")
    void accessTicketServiceBookingsWithoutAuth_ShouldReturn401() {
        MockServerHttpRequest request = MockServerHttpRequest
                .get("/api/v1/tickets/bookings?userId=victim@example.com")
                .build();
        ServerWebExchange exchange = MockServerWebExchange.from(request);

        AtomicBoolean chainCalled = new AtomicBoolean(false);
        GatewayFilterChain chain = ex -> {
            chainCalled.set(true);
            return Mono.empty();
        };

        filter.filter(exchange, chain).block();

        assertThat(chainCalled.get()).isFalse();
        assertThat(exchange.getResponse().getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    @DisplayName("Kịch bản 14: VNPay callback (/payments/vnpay-return) là public và không bị chặn dù không có JWT")
    void vnpayReturnCallback_ShouldPassWithoutJwt() {
        MockServerHttpRequest request = MockServerHttpRequest
                .get("/payments/vnpay-return?vnp_TxnRef=BK123&vnp_ResponseCode=00")
                .build();
        ServerWebExchange exchange = MockServerWebExchange.from(request);

        AtomicBoolean chainCalled = new AtomicBoolean(false);
        GatewayFilterChain chain = ex -> {
            chainCalled.set(true);
            return Mono.empty();
        };

        filter.filter(exchange, chain).block();

        assertThat(chainCalled.get()).isTrue();
        assertThat(exchange.getResponse().getStatusCode()).isNull();
    }

    @Test
    @DisplayName("Kịch bản 15: VNPay callback qua proxy (/api/v1/booking/payments/vnpay-return) không bị chặn")
    void vnpayProxyReturnCallback_ShouldPassWithoutJwt() {
        MockServerHttpRequest request = MockServerHttpRequest
                .get("/api/v1/booking/payments/vnpay-return?vnp_TxnRef=BK123")
                .build();
        ServerWebExchange exchange = MockServerWebExchange.from(request);

        AtomicBoolean chainCalled = new AtomicBoolean(false);
        GatewayFilterChain chain = ex -> {
            chainCalled.set(true);
            return Mono.empty();
        };

        filter.filter(exchange, chain).block();

        assertThat(chainCalled.get()).isTrue();
    }

    @Test
    @DisplayName("Kịch bản 16: Route cinemas và showtimes là public")
    void cinemasAndShowtimes_ShouldBePublic() {
        MockServerHttpRequest req1 = MockServerHttpRequest.get("/cinemas").build();
        MockServerHttpRequest req2 = MockServerHttpRequest.get("/showtimes?cinemaId=1&movieId=2").build();
        MockServerHttpRequest req3 = MockServerHttpRequest.get("/api/v1/booking/cinemas").build();

        for (MockServerHttpRequest req : new MockServerHttpRequest[]{req1, req2, req3}) {
            ServerWebExchange exchange = MockServerWebExchange.from(req);
            AtomicBoolean called = new AtomicBoolean(false);
            filter.filter(exchange, ex -> {
                called.set(true);
                return Mono.empty();
            }).block();
            assertThat(called.get()).isTrue();
        }
    }

    @Test
    @DisplayName("Kịch bản 17: Khởi động với JWT secret rỗng hoặc thiếu phải ném exception rõ ràng")
    void missingJwtSecret_ShouldThrowConfigurationException() {
        assertThatThrownBy(() -> new JwtAuthFilter(""))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Cấu hình 'auth.jwt.secret'");

        assertThatThrownBy(() -> new JwtAuthFilter(null))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Cấu hình 'auth.jwt.secret'");
    }

    @Test
    @DisplayName("Kịch bản 18: Khởi động với JWT secret quá ngắn (< 32 bytes) phải bị từ chối")
    void shortJwtSecret_ShouldThrowException() {
        assertThatThrownBy(() -> new JwtAuthFilter("too-short-secret"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("độ dài tối thiểu 32 bytes");
    }

    @Test
    @DisplayName("Kịch bản 19: Chống bypass bằng biến thể URL double slashes (//admin/users) đòi hỏi ADMIN")
    void doubleSlashAdmin_ShouldRequireAdmin() {
        MockServerHttpRequest req = MockServerHttpRequest.get("/api/v1//admin/users").build();
        ServerWebExchange exchange = MockServerWebExchange.from(req);

        // Khong co token -> 401
        filter.filter(exchange, ex -> Mono.empty()).block();
        assertThat(exchange.getResponse().getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);

        // Co token USER -> 403 Forbidden
        String userToken = createToken("user@test.com", "USER", 1, "Tester", Duration.ofHours(1));
        MockServerHttpRequest userReq = MockServerHttpRequest.get("/api/v1//admin/users")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + userToken)
                .build();
        ServerWebExchange userExchange = MockServerWebExchange.from(userReq);
        filter.filter(userExchange, ex -> Mono.empty()).block();
        assertThat(userExchange.getResponse().getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
    }

    @Test
    @DisplayName("Kịch bản 20: Chống bypass bằng trailing slash (/bookings/) phải chặn 401")
    void trailingSlashBooking_ShouldRequireAuth() {
        MockServerHttpRequest req = MockServerHttpRequest.post("/bookings/").build();
        ServerWebExchange exchange = MockServerWebExchange.from(req);
        filter.filter(exchange, ex -> Mono.empty()).block();
        assertThat(exchange.getResponse().getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    @DisplayName("Kịch bản 21: Chống bypass bằng double slash (/api/v1/tickets//bookings) phải chặn 401")
    void doubleSlashTicketBooking_ShouldRequireAuth() {
        MockServerHttpRequest req = MockServerHttpRequest.post("/api/v1/tickets//bookings").build();
        ServerWebExchange exchange = MockServerWebExchange.from(req);
        filter.filter(exchange, ex -> Mono.empty()).block();
        assertThat(exchange.getResponse().getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    @DisplayName("Kịch bản 22: VNPay callback có trailing slash (/payments/vnpay-return/) vẫn là public")
    void trailingSlashVnPayCallback_ShouldPassPublic() {
        MockServerHttpRequest req = MockServerHttpRequest.get("/payments/vnpay-return/").build();
        ServerWebExchange exchange = MockServerWebExchange.from(req);
        AtomicBoolean called = new AtomicBoolean(false);
        filter.filter(exchange, ex -> {
            called.set(true);
            return Mono.empty();
        }).block();
        assertThat(called.get()).isTrue();
    }

    @Test
    @DisplayName("Kịch bản 23: GatewayStatusController không làm rò rỉ URL hoặc cổng nội bộ")
    void gatewayStatusController_ShouldNotLeakInternalPortsOrUrls() {
        com.moviestream.gateway.controller.GatewayStatusController controller =
                new com.moviestream.gateway.controller.GatewayStatusController();
        java.util.Map<String, Object> body = controller.getStatus().getBody();

        assertThat(body).isNotNull();
        assertThat(body.get("gateway")).isEqualTo("MovieLoom Spring Cloud API Gateway");
        assertThat(body.get("status")).isEqualTo("UP");
        String json = body.toString();
        assertThat(json).doesNotContain("8081");
        assertThat(json).doesNotContain("8002");
        assertThat(json).doesNotContain("8000");
        assertThat(json).doesNotContain("8001");
        assertThat(json).doesNotContain("http://localhost");
    }

    @Test
    @DisplayName("Kịch bản 24: Khi SWAGGER_ENABLED=false, truy cập Swagger/OpenAPI bị trả về 404")
    void swaggerDisabled_AccessingSwaggerDocs_ShouldReturn404() {
        JwtAuthFilter disabledFilter = new JwtAuthFilter(TEST_SECRET, false);
        MockServerHttpRequest req = MockServerHttpRequest.get("/swagger-ui/index.html").build();
        ServerWebExchange exchange = MockServerWebExchange.from(req);
        disabledFilter.filter(exchange, ex -> Mono.empty()).block();
        assertThat(exchange.getResponse().getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);

        MockServerHttpRequest docsReq = MockServerHttpRequest.get("/v3/api-docs").build();
        ServerWebExchange docsExchange = MockServerWebExchange.from(docsReq);
        disabledFilter.filter(docsExchange, ex -> Mono.empty()).block();
        assertThat(docsExchange.getResponse().getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    @DisplayName("Kịch bản 25: Khi SWAGGER_ENABLED=true, truy cập Swagger/OpenAPI được phép đi tiếp không cần JWT")
    void swaggerEnabled_AccessingSwaggerDocs_ShouldPassPublic() {
        JwtAuthFilter enabledFilter = new JwtAuthFilter(TEST_SECRET, true);
        MockServerHttpRequest req = MockServerHttpRequest.get("/swagger-ui/index.html").build();
        ServerWebExchange exchange = MockServerWebExchange.from(req);
        AtomicBoolean called = new AtomicBoolean(false);
        enabledFilter.filter(exchange, ex -> {
            called.set(true);
            return Mono.empty();
        }).block();
        assertThat(called.get()).isTrue();
    }

    @Test
    @DisplayName("Kịch bản 26: RateLimitConfig.ipKeyResolver luôn khóa theo IP thực (X-Real-IP) và bỏ qua X-User-Id xoay vòng")
    void ipKeyResolver_ShouldIgnoreUserIdAndPrioritizeRealIp() {
        com.moviestream.gateway.config.RateLimitConfig config = new com.moviestream.gateway.config.RateLimitConfig();
        MockServerHttpRequest req = MockServerHttpRequest.post("/api/v1/auth/register")
                .header("X-User-Id", "999")
                .header("X-Real-IP", "203.0.113.50")
                .header("X-Forwarded-For", "1.1.1.1")
                .build();
        ServerWebExchange exchange = MockServerWebExchange.from(req);

        String ipKey = config.ipKeyResolver().resolve(exchange).block();
        String clientKey = config.clientKeyResolver().resolve(exchange).block();

        assertThat(ipKey).isEqualTo("ip:203.0.113.50");
        assertThat(clientKey).isEqualTo("user:999");
    }

    @Test
    @DisplayName("Kịch bản 28: Sau khi gọi POST /api/v1/auth/logout, JWT cũ bị thu hồi và trả về 401 ngay lập tức")
    void logoutRevokesJwt_SubsequentRequestsShouldReturn401() {
        String token = createToken("user@example.com", "USER", 101, "Nguyen Van A", Duration.ofHours(1));

        // 1. Truoc khi logout, token truy cap binh thuong
        MockServerHttpRequest beforeLogout = MockServerHttpRequest.get("/api/v1/user/profile")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .build();
        ServerWebExchange beforeExchange = MockServerWebExchange.from(beforeLogout);
        AtomicBoolean beforeCalled = new AtomicBoolean(false);
        filter.filter(beforeExchange, ex -> {
            beforeCalled.set(true);
            return Mono.empty();
        }).block();
        assertThat(beforeCalled.get()).isTrue();

        // 2. Goi POST /api/v1/auth/logout voi token do
        MockServerHttpRequest logoutReq = MockServerHttpRequest.post("/api/v1/auth/logout")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .build();
        ServerWebExchange logoutExchange = MockServerWebExchange.from(logoutReq);
        AtomicBoolean logoutForwarded = new AtomicBoolean(false);
        filter.filter(logoutExchange, ex -> {
            logoutForwarded.set(true);
            return Mono.empty();
        }).block();
        assertThat(logoutForwarded.get()).isTrue();

        // 3. Dung lai JWT cu sau khi logout -> bi chan 401 Unauthorized ngay tai Gateway
        MockServerHttpRequest afterLogout = MockServerHttpRequest.get("/api/v1/user/profile")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .build();
        ServerWebExchange afterExchange = MockServerWebExchange.from(afterLogout);
        AtomicBoolean afterCalled = new AtomicBoolean(false);
        filter.filter(afterExchange, ex -> {
            afterCalled.set(true);
            return Mono.empty();
        }).block();
        assertThat(afterCalled.get()).isFalse();
        assertThat(afterExchange.getResponse().getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @org.junit.jupiter.api.Nested
    @org.springframework.boot.test.context.SpringBootTest(webEnvironment = org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT)
    class GatewaySpringContextTest {

        @org.springframework.beans.factory.annotation.Autowired
        private org.springframework.cloud.gateway.route.RouteLocator routeLocator;

        @Test
        @DisplayName("Kịch bản 27: Spring Context và toàn bộ Route (bao gồm Redis RequestRateLimiter + SpEL ipKeyResolver) khởi tạo không lỗi")
        void gatewayContextAndRoutesLoadCleanly() {
            java.util.List<String> routeIds = routeLocator.getRoutes()
                    .map(org.springframework.cloud.gateway.route.Route::getId)
                    .collectList()
                    .block();
            assertThat(routeIds).isNotNull();
            assertThat(routeIds).contains("identity-service-auth-register", "identity-service-auth", "ai-service-recommend-chat");
        }
    }
}
