package com.moviestream.backend_service.dto;

import com.fasterxml.jackson.annotation.JsonProperty;

public record CollaborativeRequestDTO(
        @JsonProperty("user_id")
        Long userId,
        @JsonProperty("top_k")
        Integer topK
        ) {

}
