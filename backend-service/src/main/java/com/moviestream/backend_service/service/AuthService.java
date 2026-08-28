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
import java.util.stream.Collectors;

@Service
public class AuthService {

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
        validateCommonFields(fullName, email, request.getPassword());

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
        validateCommonFields("Tên người dùng", email, request.getPassword());

        User user = userRepository.findByEmailIgnoreCase(email)
                .orElseThrow(() -> new IllegalArgumentException("Email hoặc mật khẩu không chính xác"));

        if (!passwordEncoder.matches(request.getPassword(), user.getPassword())) {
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

    private void validateCommonFields(String fullName, String email, String password) {
        if (!StringUtils.hasText(fullName) || !StringUtils.hasText(email) || !StringUtils.hasText(password)) {
            throw new IllegalArgumentException("Vui lòng nhập đầy đủ thông tin");
        }
        if (password.length() < 6) {
            throw new IllegalArgumentException("Mật khẩu phải có ít nhất 6 ký tự");
        }
    }

    private String normalize(String value) {
        return value == null ? "" : value.trim();
    }
}
