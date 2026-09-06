package com.moviestream.backend_service.dto;

public record RatingResponseDTO(
        Long movieId,
        Double averageScore,
        Long ratingCount,
        Integer myScore
        ) {

}
