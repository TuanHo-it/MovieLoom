package com.moviestream.gateway.filter;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.core.Ordered;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.server.reactive.ServerHttpRequest;
import org.springframework.http.server.reactive.ServerHttpResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.cors.reactive.CorsUtils;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Instant;

@Component
public class JwtAuthFilter implements GlobalFilter, Ordered {

    private static final Logger log = LoggerFactory.getLogger(JwtAuthFilter.class);

    private final SecretKey signingKey;
    private final boolean swaggerEnabled;

    public JwtAuthFilter(String secret) {
        this(secret, false);
    }

    @Autowired
    public JwtAuthFilter(
            @Value("${auth.jwt.secret:}") String secret,
            @Value("${springdoc.swagger-ui.enabled:${SWAGGER_ENABLED:false}}") boolean swaggerEnabled) {
        if (secret == null || secret.isBlank()) {
            throw new IllegalStateException(
                    "Cấu hình 'auth.jwt.secret' (hoặc biến môi trường JWT_SECRET) chưa được thiết lập. " +
                    "Vui lòng cung cấp JWT_SECRET để Gateway khởi động và xác thực token bảo mật."
            );
        }
        byte[] keyBytes = secret.getBytes(StandardCharsets.UTF_8);
        if (keyBytes.length < 32) {
            throw new IllegalStateException(
                    "JWT Secret phải có độ dài tối thiểu 32 bytes (256 bits) cho thuật toán HMAC-SHA. " +
                    "Độ dài hiện tại: " + keyBytes.length + " bytes."
            );
        }
        this.signingKey = Keys.hmacShaKeyFor(keyBytes);
        this.swaggerEnabled = swaggerEnabled;
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        ServerHttpRequest request = exchange.getRequest();
        String path = normalizePath(request.getURI().getPath());
        HttpMethod method = request.getMethod();

        // 0. Chan toan bo Swagger UI va OpenAPI aggregation routes khi Swagger bi tat
        if (!swaggerEnabled && isSwaggerOrOpenApiPath(path)) {
            log.warn("[GATEWAY AUTH] Swagger/OpenAPI bị vô hiệu hóa trên môi trường hiện tại: {}", path);
            return errorResponse(exchange.getResponse(), HttpStatus.NOT_FOUND, "Swagger / OpenAPI documentation is disabled");
        }

        // 1. Loai bo toan bo client-supplied identity headers de chong gia mao danh tinh
        ServerHttpRequest.Builder requestBuilder = request.mutate();
        requestBuilder.headers(headers -> {
            headers.entrySet().removeIf(entry -> entry.getKey().toLowerCase().startsWith("x-user-"));
        });

        // 2. Bo qua xac thuc cho CORS Preflight request (OPTIONS)
        if (CorsUtils.isPreFlightRequest(request) || HttpMethod.OPTIONS.equals(method)) {
            return chain.filter(exchange.mutate().request(requestBuilder.build()).build());
        }

        String authHeader = request.getHeaders().getFirst(HttpHeaders.AUTHORIZATION);

        // 3. Xu ly Authorization Header neu co
        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            String token = authHeader.substring(7).trim();
            if (token.isEmpty()) {
                log.warn("[GATEWAY AUTH] Bearer token rỗng trên {} {}", method, path);
                return errorResponse(exchange.getResponse(), HttpStatus.UNAUTHORIZED, "Token xác thực không hợp lệ hoặc bị trống");
            }

            Claims claims;
            try {
                claims = Jwts.parser()
                        .verifyWith(signingKey)
                        .build()
                        .parseSignedClaims(token)
                        .getPayload();
            } catch (JwtException | IllegalArgumentException e) {
                log.warn("[GATEWAY AUTH] JWT không hợp lệ trên {} {}: {}", method, path, e.getMessage());
                return errorResponse(exchange.getResponse(), HttpStatus.UNAUTHORIZED, "Token xác thực không hợp lệ hoặc đã hết hạn");
            }

            String email = claims.getSubject();
            Object userId = claims.get("userId");
            String role = claims.get("role", String.class);
            String fullName = claims.get("fullName", String.class);
            String normalizedRole = (role != null && !role.isBlank()) ? role.trim().toUpperCase() : "USER";

            // Kiem tra quyen Admin cho cac route Admin
            if (isAdminPath(path) && !"ADMIN".equals(normalizedRole)) {
                log.warn("[GATEWAY AUTH] Quyền truy cập bị từ chối cho {} (Role: {}): Cần quyền ADMIN trên {}", email, normalizedRole, path);
                return errorResponse(exchange.getResponse(), HttpStatus.FORBIDDEN, "Bạn không có quyền truy cập quản trị");
            }

            // Gan trusted identity headers tu claims da duoc xac minh bang chu ky so
            requestBuilder.header("X-User-Email", email != null ? email : "");
            requestBuilder.header("X-User-Id", userId != null ? String.valueOf(userId) : "");
            requestBuilder.header("X-User-Role", normalizedRole);
            requestBuilder.header("X-User-FullName", fullName != null ? fullName : "");

            return chain.filter(exchange.mutate().request(requestBuilder.build()).build());
        }

        // 4. Kiem tra endpoint yeu cau dang nhap neu khong co JWT
        if (isProtectedPath(method, path)) {
            log.warn("[GATEWAY AUTH] Thiếu Authorization Header trên protected path: {} {}", method, path);
            return errorResponse(exchange.getResponse(), HttpStatus.UNAUTHORIZED, "Yêu cầu đăng nhập để truy cập tài nguyên này");
        }

        // 5. Cho phep di tiep voi request public (da loai bo identity headers cua client)
        return chain.filter(exchange.mutate().request(requestBuilder.build()).build());
    }

    private String normalizePath(String rawPath) {
        if (rawPath == null || rawPath.isBlank()) return "/";
        // Chuan hoa multiple slashes thanh single slash (chong bypass bang //admin hoac ///bookings)
        String normalized = rawPath.replaceAll("/+", "/");
        // Bo trailing slash neu khong phai root path (vi du /bookings/ -> /bookings)
        if (normalized.length() > 1 && normalized.endsWith("/")) {
            normalized = normalized.substring(0, normalized.length() - 1);
        }
        return normalized;
    }

    private boolean isSwaggerOrOpenApiPath(String path) {
        if (path == null) return false;
        return path.equals("/swagger-ui.html")
                || path.startsWith("/swagger-ui")
                || path.startsWith("/v3/api-docs")
                || path.equals("/openapi.json")
                || path.startsWith("/webjars/swagger-ui");
    }

    private boolean isVnPayCallback(String path) {
        if (path == null) return false;
        return path.endsWith("/payments/vnpay-return")
                || path.endsWith("/payments/vnpay-ipn")
                || path.equals("/payments/vnpay-return")
                || path.equals("/payments/vnpay-ipn");
    }

    private boolean isAdminPath(String path) {
        if (path == null) return false;
        return path.startsWith("/api/v1/admin/") || path.equals("/api/v1/admin")
                || path.startsWith("/api/v1/tickets/admin/") || path.equals("/api/v1/tickets/admin")
                || path.startsWith("/admin/") || path.equals("/admin");
    }

    private boolean isProtectedPath(HttpMethod method, String path) {
        if (path == null) return false;

        // Admin paths luon yeu cau xac thuc va quyen ADMIN
        if (isAdminPath(path)) {
            return true;
        }

        // VNPay return / IPN callbacks la public de cong thanh toan hoac browser redirect ve
        if (isVnPayCallback(path)) {
            return false;
        }

        // User profile & movie watchlist/history/favorites
        if (path.startsWith("/api/v1/user/") || path.equals("/api/v1/user")
                || path.startsWith("/api/v1/users/") || path.equals("/api/v1/users")
                || path.startsWith("/api/v1/user-movies/") || path.equals("/api/v1/user-movies")) {
            return true;
        }

        // Collaborative filtering recommendations (ca nhan hoa theo user)
        if (path.startsWith("/api/v1/collaborative/") || path.equals("/api/v1/collaborative")) {
            return true;
        }

        // Ratings: GET xem danh gia phim la public, danh gia/sua danh gia la protected
        if (path.startsWith("/api/v1/ratings")) {
            if (HttpMethod.GET.equals(method) && path.startsWith("/api/v1/ratings/movie/")) {
                return false;
            }
            return true;
        }

        // Booking routes (ca direct routes lan backend proxy)
        if (path.startsWith("/bookings")
                || path.startsWith("/api/v1/tickets/bookings")
                || path.startsWith("/api/v1/booking/bookings")) {
            return true;
        }

        // Payments routes (ngoai tru VNPay callback da loc o tren)
        if (path.startsWith("/payments")
                || path.startsWith("/api/v1/tickets/payments")
                || path.startsWith("/api/v1/booking/payments")) {
            return true;
        }

        return false;
    }

    private Mono<Void> errorResponse(ServerHttpResponse response, HttpStatus status, String message) {
        response.setStatusCode(status);
        response.getHeaders().setContentType(MediaType.APPLICATION_JSON);
        String body = String.format("{\"error\":\"%s\",\"status\":%d,\"timestamp\":\"%s\"}",
                escapeJson(message), status.value(), Instant.now().toString());
        return response.writeWith(Mono.just(response.bufferFactory().wrap(body.getBytes(StandardCharsets.UTF_8))));
    }

    private String escapeJson(String raw) {
        if (raw == null) return "";
        return raw.replace("\\", "\\\\")
                .replace("\"", "\\\"")
                .replace("\b", "\\b")
                .replace("\f", "\\f")
                .replace("\n", "\\n")
                .replace("\r", "\\r")
                .replace("\t", "\\t");
    }

    @Override
    public int getOrder() {
        return -10; // Chay truoc LoggingFilter
    }
}
