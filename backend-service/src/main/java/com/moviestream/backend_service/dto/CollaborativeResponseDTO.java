package com.moviestream.backend_service.dto;

import java.util.List;

import com.fasterxml.jackson.annotation.JsonProperty;

public record CollaborativeResponseDTO(
        String algorithm,
        @JsonProperty("user_id")
        Long userId,
        List<CollaborativeRecommendationDTO> recommendations
        ) {

}
