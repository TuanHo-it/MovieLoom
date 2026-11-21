package com.moviestream.backend_service.controller;

import com.moviestream.backend_service.entity.User;
import com.moviestream.backend_service.repository.UserRepository;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "User Profile", description = "Thông tin cá nhân")
@RestController
@RequestMapping("/api/v1/user")
public class UserController {

    private final UserRepository userRepository;

    public UserController(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    @Operation(summary = "Lấy thông tin tài khoản hiện tại", description = "Yêu cầu JWT Bearer Token. Trả về userId, email, fullName, role.")
    @GetMapping("/me")
    public ResponseEntity<UserProfileResponse> getCurrentUser(Authentication authentication) {
        User user = userRepository.findByEmailIgnoreCase(authentication.getName()).orElseThrow();
        return ResponseEntity.ok(new UserProfileResponse(user.getId(), user.getFullName(), user.getEmail(), user.getRole()));
    }

    public record UserProfileResponse(Long userId, String fullName, String email, String role) {

    }
}
