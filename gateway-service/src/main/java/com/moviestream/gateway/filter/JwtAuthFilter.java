package com.moviestream.gateway.filter;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.core.Ordered;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.server.reactive.ServerHttpRequest;
import org.springframework.http.server.reactive.ServerHttpResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.List;

@Component
public class JwtAuthFilter implements GlobalFilter, Ordered {

    private static final Logger log = LoggerFactory.getLogger(JwtAuthFilter.class);

    private final SecretKey signingKey;

    // Các đường dẫn bắt buộc phải có JWT hợp lệ tại tầng Gateway
    private static final List<String> PROTECTED_PREFIXES = List.of(
            "/api/v1/admin/",
            "/api/v1/user/",
            "/api/v1/user-movies/"
    );

    public JwtAuthFilter(@Value("${auth.jwt.secret:9a2fa593bf921cfc33fa217b4792167a26093b0171cf007bae1b57b4d72e1ef4}") String secret) {
        this.signingKey = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        ServerHttpRequest request = exchange.getRequest();
        String path = request.getURI().getPath();

        String authHeader = request.getHeaders().getFirst(HttpHeaders.AUTHORIZATION);

        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            String token = authHeader.substring(7).trim();
            try {
                Claims claims = Jwts.parser()
                        .verifyWith(signingKey)
                        .build()
                        .parseSignedClaims(token)
                        .getPayload();

                String email = claims.getSubject();
                Object userId = claims.get("userId");
                String role = claims.get("role", String.class);
                String fullName = claims.get("fullName", String.class);

                // Kiểm tra quyền Admin cho các route /api/v1/admin/**
                if (path.startsWith("/api/v1/admin/") && !"ADMIN".equalsIgnoreCase(role)) {
                    log.warn("[GATEWAY AUTH] Quyền truy cập bị từ chối cho {}: Cần quyền ADMIN", email);
                    return unauthorizedResponse(exchange.getResponse(), HttpStatus.FORBIDDEN, "Bạn không có quyền truy cập quản trị");
                }

                // Gắn thêm claims vào Request Headers gửi tới downstream microservices
                ServerHttpRequest.Builder mutatedRequest = request.mutate()
                        .header("X-User-Email", email != null ? email : "")
                        .header("X-User-Id", userId != null ? String.valueOf(userId) : "")
                        .header("X-User-Role", role != null ? role : "USER")
                        .header("X-User-FullName", fullName != null ? fullName : "");

                return chain.filter(exchange.mutate().request(mutatedRequest.build()).build());

            } catch (Exception e) {
                log.warn("[GATEWAY AUTH] JWT không hợp lệ trên {}: {}", path, e.getMessage());
                if (isProtectedPath(path)) {
                    return unauthorizedResponse(exchange.getResponse(), HttpStatus.UNAUTHORIZED, "Token xác thực không hợp lệ hoặc đã hết hạn");
                }
            }
        } else if (isProtectedPath(path)) {
            log.warn("[GATEWAY AUTH] Thiếu Authorization Header trên protected path: {}", path);
            return unauthorizedResponse(exchange.getResponse(), HttpStatus.UNAUTHORIZED, "Yêu cầu đăng nhập để truy cập tài nguyên này");
        }

        return chain.filter(exchange);
    }

    private boolean isProtectedPath(String path) {
        for (String prefix : PROTECTED_PREFIXES) {
            if (path.startsWith(prefix)) {
                return true;
            }
        }
        return false;
    }

    private Mono<Void> unauthorizedResponse(ServerHttpResponse response, HttpStatus status, String message) {
        response.setStatusCode(status);
        response.getHeaders().setContentType(MediaType.APPLICATION_JSON);
        String body = String.format("{\"error\":\"%s\",\"status\":%d,\"timestamp\":\"%s\"}",
                message, status.value(), java.time.Instant.now().toString());
        return response.writeWith(Mono.just(response.bufferFactory().wrap(body.getBytes(StandardCharsets.UTF_8))));
    }

    @Override
    public int getOrder() {
        return -10; // Chạy trước LoggingFilter
    }
}
