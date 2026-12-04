package com.moviestream.backend_service.controller;

import com.moviestream.backend_service.repository.UserRepository;
import io.swagger.v3.oas.annotations.Hidden;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Internal API phuc vu lien lac giua cac microservices (khong cong khai qua Gateway).
 * Duoc bao ve bat buoc boi InternalSecretFilter (X-Internal-Secret).
 */
@Hidden
@RestController
@RequestMapping("/internal")
public class InternalUserController {

    private final UserRepository userRepository;

    public InternalUserController(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    /**
     * GET /internal/users/{id}
     * Tra ve thong tin toi thieu (id, email) de Recommend Service anh xa legacy booking user_id.
     */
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
}
