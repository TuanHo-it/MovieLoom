package com.moviestream.backend_service.dto;

import com.fasterxml.jackson.annotation.JsonProperty;

public record CollaborativeRecommendationDTO(
        @JsonProperty("movie_id")
        Long movieId,
        @JsonProperty("predicted_score")
        Double predictedScore,
        @JsonProperty("similarity_support")
        Integer similaritySupport
        ) {

}
