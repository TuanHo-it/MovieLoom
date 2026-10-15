package com.moviestream.backend_service.dto;

import java.util.List;

public record AdminStatsDTO(
        long totalMovies,
        long totalUsers,
        long totalRatings,
        long totalBookings,
        long totalRevenue,
        List<MovieDTO> recentMovies
) {
}
