package com.moviestream.interaction_service.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;

/**
 * Filter bao ve cac endpoint /internal/** bang header X-Internal-Secret (fail-closed).
 */
public class InternalSecretFilter extends OncePerRequestFilter {

    private final String internalSecret;

    public InternalSecretFilter(String internalSecret) {
        this.internalSecret = internalSecret != null ? internalSecret : "";
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {
        String rawPath = request.getRequestURI();
        String path = rawPath == null ? "/" : rawPath.replaceAll("/+", "/");

        if ("/internal".equals(path) || path.startsWith("/internal/")) {
            String incoming = request.getHeader("X-Internal-Secret");
            if (internalSecret.isBlank() || incoming == null || incoming.isBlank()
                    || !MessageDigest.isEqual(
                            internalSecret.getBytes(StandardCharsets.UTF_8),
                            incoming.getBytes(StandardCharsets.UTF_8))) {
                response.setStatus(HttpServletResponse.SC_FORBIDDEN);
                response.setContentType("application/json;charset=UTF-8");
                response.getWriter().write("{\"error\":\"Forbidden\",\"message\":\"Truy cập nội bộ bị từ chối: Sai hoặc thiếu X-Internal-Secret\"}");
                return;
            }

            var auth = new UsernamePasswordAuthenticationToken(
                    "internal-service",
                    null,
                    List.of(new SimpleGrantedAuthority("ROLE_INTERNAL")));
            SecurityContextHolder.getContext().setAuthentication(auth);
        }

        filterChain.doFilter(request, response);
    }
}
