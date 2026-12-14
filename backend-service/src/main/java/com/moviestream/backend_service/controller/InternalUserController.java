package com.moviestream.backend_service.controller;

import com.moviestream.backend_service.repository.UserRepository;
import io.swagger.v3.oas.annotations.Hidden;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

// API noi bo giua cac service, bao ve bang X-Internal-Secret
@Hidden
@RestController
@RequestMapping("/internal")
public class InternalUserController {

    private final UserRepository userRepository;

    public InternalUserController(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    // Tra ve id va email de Recommend Service anh xa user_id
    @GetMapping("/users/{id}")
    public ResponseEntity<?> getInternalUserLookup(@PathVariable Long id) {
        return userRepository.findById(id)
                .<ResponseEntity<?>>map(user -> ResponseEntity.ok(Map.of(
                        "id", user.getId(),
                        "email", user.getEmail() != null ? user.getEmail() : ""
                )))
                .orElseGet(() -> ResponseEntity.status(HttpStatus.NOT_FOUND)
                        .body(Map.of("error", "User not found")));
    }

    @PostMapping("/users/batch")
    public ResponseEntity<List<UserLookup>> getInternalUsers(@RequestBody UserBatch request) {
        List<Long> ids = request.userIds();
        if (ids == null || ids.size() > 50 || ids.stream().anyMatch(id -> id == null || id <= 0)) {
            return ResponseEntity.badRequest().build();
        }
        return ResponseEntity.ok(userRepository.findAllById(ids).stream()
                .map(user -> new UserLookup(user.getId(), user.getFullName(), user.getEmail()))
                .toList());
    }

    public record UserBatch(List<Long> userIds) {}

    public record UserLookup(Long id, String fullName, String email) {}
}
