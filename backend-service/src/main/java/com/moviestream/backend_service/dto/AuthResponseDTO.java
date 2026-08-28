package com.moviestream.backend_service.dto;

public class AuthResponseDTO {

    private final String token;
    private final Long userId;
    private final String fullName;
    private final String email;
    private final String role;

    public AuthResponseDTO(String token, Long userId, String fullName, String email, String role) {
        this.token = token;
        this.userId = userId;
        this.fullName = fullName;
        this.email = email;
        this.role = role;
    }

    public String getToken() {
        return token;
    }

    public Long getUserId() {
        return userId;
    }

    public String getFullName() {
        return fullName;
    }

    public String getEmail() {
        return email;
    }

    public String getRole() {
        return role;
    }
}
