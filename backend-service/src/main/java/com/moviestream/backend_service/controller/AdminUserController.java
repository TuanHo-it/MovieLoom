package com.moviestream.backend_service.controller;

import com.moviestream.backend_service.dto.UserDTO;
import com.moviestream.backend_service.entity.User;
import com.moviestream.backend_service.repository.UserRepository;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.ResponseEntity;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@Tag(name = "Admin Users", description = "Quản lý người dùng")
@RestController
@RequestMapping("/api/v1/admin/users")
public class AdminUserController {

    private final UserRepository userRepository;

    public AdminUserController(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    // GET /api/v1/admin/users?keyword=&page=0&size=20
    @GetMapping
    public ResponseEntity<Page<UserDTO>> listUsers(
            @RequestParam(value = "keyword", required = false) String keyword,
            @RequestParam(value = "page", defaultValue = "0") int page,
            @RequestParam(value = "size", defaultValue = "20") int size) {

        Pageable pageable = PageRequest.of(page, size, Sort.by(Sort.Direction.DESC, "createdAt"));
        Page<UserDTO> result;

        if (StringUtils.hasText(keyword)) {
            result = userRepository
                    .findByFullNameContainingIgnoreCaseOrEmailContainingIgnoreCase(keyword, keyword, pageable)
                    .map(UserDTO::fromEntity);
        } else {
            result = userRepository.findAll(pageable).map(UserDTO::fromEntity);
        }

        return ResponseEntity.ok(result);
    }

    // PUT /api/v1/admin/users/{id}/role
    @PutMapping("/{id}/role")
    public ResponseEntity<?> updateUserRole(
            @PathVariable Long id,
            @RequestBody Map<String, String> request) {

        User user = userRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("User not found: " + id));

        String newRole = request.get("role");
        if (newRole == null || (!newRole.equalsIgnoreCase("USER") && !newRole.equalsIgnoreCase("ADMIN"))) {
            return ResponseEntity.badRequest().body(Map.of("message", "Role phải là USER hoặc ADMIN"));
        }

        user.setRole(newRole.toUpperCase());
        userRepository.save(user);

        return ResponseEntity.ok(UserDTO.fromEntity(user));
    }

    // DELETE /api/v1/admin/users/{id}
    @DeleteMapping("/{id}")
    public ResponseEntity<?> deleteUser(@PathVariable Long id) {
        if (!userRepository.existsById(id)) {
            return ResponseEntity.notFound().build();
        }
        userRepository.deleteById(id);
        return ResponseEntity.ok(Map.of("message", "Đã xóa user id=" + id));
    }
}
