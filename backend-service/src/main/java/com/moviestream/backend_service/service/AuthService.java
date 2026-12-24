package com.moviestream.backend_service.service;

import com.moviestream.backend_service.dto.AuthResponseDTO;
import com.moviestream.backend_service.dto.LoginRequestDTO;
import com.moviestream.backend_service.dto.RegisterRequestDTO;
import com.moviestream.backend_service.entity.User;
import com.moviestream.backend_service.repository.UserRepository;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.beans.factory.annotation.Value;
import java.util.Arrays;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Service
public class AuthService {

    private static final Pattern EMAIL_PATTERN = Pattern.compile(
            "^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$");
    private static final int MAX_FULL_NAME_LENGTH = 100;
    private static final int MAX_EMAIL_LENGTH = 150;
    private static final int MAX_PASSWORD_LENGTH = 128;

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final Set<String> adminEmails;

    public AuthService(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            @Value("${auth.admin-emails:}") String configuredAdminEmails) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        adminEmails = Arrays.stream(configuredAdminEmails.split(","))
                .map(this::normalize)
                .filter(StringUtils::hasText)
                .collect(Collectors.toUnmodifiableSet());
    }

    public AuthResponseDTO register(RegisterRequestDTO request) {
        String fullName = normalize(request.getFullName());
        String email = normalize(request.getEmail());
        validateRegisterFields(fullName, email, request.getPassword());

        if (userRepository.existsByEmailIgnoreCase(email)) {
            throw new IllegalStateException("Email đã được sử dụng");
        }

        User user = new User();
        user.setFullName(fullName);
        user.setEmail(email);
        user.setPassword(passwordEncoder.encode(request.getPassword()));
        user.setRole(adminEmails.contains(email) ? "ADMIN" : "USER");
        return toResponse(userRepository.save(user));
    }

    public AuthResponseDTO login(LoginRequestDTO request) {
        String email = normalize(request.getEmail());
        String password = request.getPassword();
        if (!StringUtils.hasText(email) || !StringUtils.hasText(password)) {
            throw new IllegalArgumentException("Vui lòng nhập đầy đủ thông tin");
        }

        User user = userRepository.findByEmailIgnoreCase(email)
                .orElseThrow(() -> new IllegalArgumentException("Email hoặc mật khẩu không chính xác"));

        if (!passwordEncoder.matches(password, user.getPassword())) {
            throw new IllegalArgumentException("Email hoặc mật khẩu không chính xác");
        }

        if (adminEmails.contains(email) && !"ADMIN".equals(user.getRole())) {
            user.setRole("ADMIN");
            userRepository.save(user);
        }

        return toResponse(user);
    }

    private AuthResponseDTO toResponse(User user) {
        return new AuthResponseDTO(
                jwtService.generateToken(user),
                user.getId(),
                user.getFullName(),
                user.getEmail(),
                user.getRole());
    }

    private void validateRegisterFields(String fullName, String email, String password) {
        if (!StringUtils.hasText(fullName) || !StringUtils.hasText(email) || !StringUtils.hasText(password)) {
            throw new IllegalArgumentException("Vui lòng nhập đầy đủ thông tin");
        }
        if (fullName.length() > MAX_FULL_NAME_LENGTH) {
            throw new IllegalArgumentException("Họ tên không được vượt quá " + MAX_FULL_NAME_LENGTH + " ký tự");
        }
        if (email.length() > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.matcher(email).matches()) {
            throw new IllegalArgumentException("Định dạng email không hợp lệ");
        }
        if (password.length() < 6 || password.length() > MAX_PASSWORD_LENGTH) {
            throw new IllegalArgumentException("Mật khẩu phải từ 6 đến " + MAX_PASSWORD_LENGTH + " ký tự");
        }
    }

    private String normalize(String value) {
        return value == null ? "" : value.trim();
    }
}
