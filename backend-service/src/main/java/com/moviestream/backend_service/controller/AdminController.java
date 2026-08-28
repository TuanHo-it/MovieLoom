package com.moviestream.backend_service.controller;

import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/v1/admin")
public class AdminController {

    @GetMapping("/me")
    public Map<String, String> getAdminProfile(Authentication authentication) {
        return Map.of("email", authentication.getName(), "role", "ADMIN");
    }
}
