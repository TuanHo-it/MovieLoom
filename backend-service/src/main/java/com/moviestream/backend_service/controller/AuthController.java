package com.moviestream.backend_service.controller;

import com.moviestream.backend_service.dto.LoginRequestDTO;
import com.moviestream.backend_service.dto.RegisterRequestDTO;
import com.moviestream.backend_service.service.AuthService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.*;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Tag(name = "Authentication", description = "Xác thực & Tài khoản")
@RestController
@RequestMapping("/api/v1/auth")
@CrossOrigin(origins = "*")
public class AuthController {

    private static final long WINDOW_MS = 60_000L;
    private static final int MAX_TRACKED_KEYS = 4096;

    private final AuthService authService;
    private final int maxRegisterPerMinute;
    private final int maxLoginPerMinute;
    private final Map<String, Deque<Long>> requestWindows = new ConcurrentHashMap<>();

    public AuthController(AuthService authService) {
        this(authService, 5, 15);
    }

    @Autowired
    public AuthController(
            AuthService authService,
            @Value("${auth.rate-limit.register-per-minute:5}") int maxRegisterPerMinute,
            @Value("${auth.rate-limit.login-per-minute:15}") int maxLoginPerMinute) {
        this.authService = authService;
        this.maxRegisterPerMinute = maxRegisterPerMinute;
        this.maxLoginPerMinute = maxLoginPerMinute;
    }

    public ResponseEntity<?> register(RegisterRequestDTO request) {
        return register(request, null);
    }

    @Operation(summary = "Đăng ký tài khoản mới", description = "Tạo tài khoản người dùng với email, password và fullName.")
    @PostMapping("/register")
    public ResponseEntity<?> register(@RequestBody RegisterRequestDTO request, HttpServletRequest servletRequest) {
        if (!allowRequest("register:" + extractClientIp(servletRequest), maxRegisterPerMinute)) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .body(error("Bạn đã đăng ký quá nhiều lần. Vui lòng thử lại sau 1 phút."));
        }
        try {
            return ResponseEntity.status(HttpStatus.CREATED).body(authService.register(request));
        } catch (IllegalStateException exception) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(error(exception.getMessage()));
        } catch (IllegalArgumentException exception) {
            return ResponseEntity.badRequest().body(error(exception.getMessage()));
        }
    }

    public ResponseEntity<?> login(LoginRequestDTO request) {
        return login(request, null);
    }

    @Operation(summary = "Đăng nhập hệ thống", description = "Xác thực thông tin tài khoản và trả về JWT Bearer token kèm thông tin user.")
    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody LoginRequestDTO request, HttpServletRequest servletRequest) {
        if (!allowRequest("login:" + extractClientIp(servletRequest), maxLoginPerMinute)) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .body(error("Thao tác đăng nhập quá nhanh. Vui lòng thử lại sau 1 phút."));
        }
        try {
            return ResponseEntity.ok(authService.login(request));
        } catch (IllegalArgumentException exception) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(error(exception.getMessage()));
        }
    }

    @Operation(summary = "Đăng xuất hệ thống", description = "Kết thúc phiên làm việc hiện tại. Gateway sẽ thu hồi hiệu lực của JWT Bearer token.")
    @PostMapping("/logout")
    public ResponseEntity<Map<String, String>> logout() {
        return ResponseEntity.ok(Map.of("message", "Đăng xuất thành công"));
    }

    private boolean allowRequest(String key, int maxRequests) {
        if (maxRequests <= 0) {
            return true;
        }
        long now = System.currentTimeMillis();
        if (requestWindows.size() > MAX_TRACKED_KEYS) {
            requestWindows.entrySet().removeIf(entry -> {
                Deque<Long> q = entry.getValue();
                synchronized (q) {
                    while (!q.isEmpty() && now - q.peekFirst() > WINDOW_MS) {
                        q.pollFirst();
                    }
                    return q.isEmpty();
                }
            });
        }
        Deque<Long> timestamps = requestWindows.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (timestamps) {
            while (!timestamps.isEmpty() && now - timestamps.peekFirst() > WINDOW_MS) {
                timestamps.pollFirst();
            }
            if (timestamps.size() >= maxRequests) {
                return false;
            }
            timestamps.addLast(now);
            return true;
        }
    }

    private String extractClientIp(HttpServletRequest request) {
        if (request == null) {
            return "local-direct";
        }
        String realIp = request.getHeader("X-Real-IP");
        if (StringUtils.hasText(realIp)) {
            return realIp.trim();
        }
        String forwardedFor = request.getHeader("X-Forwarded-For");
        if (StringUtils.hasText(forwardedFor)) {
            return forwardedFor.split(",")[0].trim();
        }
        return StringUtils.hasText(request.getRemoteAddr()) ? request.getRemoteAddr() : "unknown";
    }

    private Map<String, String> error(String message) {
        return Map.of("message", message);
    }
}
