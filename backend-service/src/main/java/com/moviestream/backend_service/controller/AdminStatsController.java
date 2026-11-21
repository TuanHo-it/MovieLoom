package com.moviestream.backend_service.controller;

import com.moviestream.backend_service.dto.AdminStatsDTO;
import com.moviestream.backend_service.dto.MovieDTO;
import com.moviestream.backend_service.repository.UserRepository;
import com.moviestream.backend_service.service.TicketServiceClient;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestTemplate;

import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Objects;

@Tag(name = "Admin Stats", description = "Thống kê hệ thống")
@RestController
@RequestMapping("/api/v1/admin")
public class AdminStatsController {

    private final UserRepository userRepository;
    private final TicketServiceClient ticketServiceClient;
    private final RestTemplate restTemplate;
    private final String movieServiceUrl;
    private final String interactionServiceUrl;

    public AdminStatsController(
            UserRepository userRepository,
            TicketServiceClient ticketServiceClient,
            RestTemplate restTemplate,
            @Value("${movie.service.url:http://localhost:8082}") String movieServiceUrl,
            @Value("${interaction.service.url:http://localhost:8083}") String interactionServiceUrl) {
        this.userRepository = userRepository;
        this.ticketServiceClient = ticketServiceClient;
        this.restTemplate = restTemplate;
        this.movieServiceUrl = (movieServiceUrl != null && !movieServiceUrl.isBlank()) ? movieServiceUrl : "http://localhost:8082";
        this.interactionServiceUrl = (interactionServiceUrl != null && !interactionServiceUrl.isBlank()) ? interactionServiceUrl : "http://localhost:8083";
    }

    // GET /api/v1/admin/stats
    @GetMapping("/stats")
    public ResponseEntity<AdminStatsDTO> getStats() {
        long totalUsers = userRepository.count();

        // 1. Fetch Movie stats from movie-service (Port 8082)
        long totalMovies = 0;
        List<MovieDTO> recentMovies = Collections.emptyList();
        try {
            Map<?, ?> movieStats = restTemplate.getForObject(movieServiceUrl + "/api/v1/movies/stats/summary", Map.class);
            if (movieStats != null) {
                if (movieStats.get("totalMovies") instanceof Number n) {
                    totalMovies = n.longValue();
                }
                if (movieStats.get("recentMovies") instanceof List<?> list) {
                    recentMovies = list.stream().map(item -> {
                        if (item instanceof Map<?, ?> m) {
                            MovieDTO dto = new MovieDTO();
                            if (m.get("id") instanceof Number id) dto.setId(id.longValue());
                            if (m.get("title") instanceof String title) dto.setTitle(title);
                            if (m.get("posterPath") instanceof String poster) dto.setPosterPath(poster);
                            if (m.get("voteAverage") instanceof Number va) dto.setVoteAverage(va.doubleValue());
                            if (m.get("releaseDate") instanceof String rd) {
                                try {
                                    dto.setReleaseDate(java.time.LocalDate.parse(rd));
                                } catch (Exception ignored) {}
                            }
                            return dto;
                        }
                        return null;
                    }).filter(Objects::nonNull).toList();
                }
            }
        } catch (Exception ignored) {
            // Graceful fallback nếu movie service chưa sẵn sàng
        }

        // 2. Fetch Rating stats from interaction-service (Port 8083)
        long totalRatings = 0;
        try {
            Map<?, ?> ratingStats = restTemplate.getForObject(interactionServiceUrl + "/api/v1/ratings/stats/count", Map.class);
            if (ratingStats != null && ratingStats.get("totalRatings") instanceof Number n) {
                totalRatings = n.longValue();
            }
        } catch (Exception ignored) {
            // Graceful fallback nếu interaction service chưa sẵn sàng
        }

        // 3. Fetch Booking stats from ticket-service (Port 8002)
        long totalBookings = 0;
        long totalRevenue = 0;
        try {
            Map<String, Object> bookingStats = ticketServiceClient.getAdminBookingStats();
            if (bookingStats != null) {
                if (bookingStats.get("totalBookings") instanceof Number n) {
                    totalBookings = n.longValue();
                }
                if (bookingStats.get("totalRevenue") instanceof Number n) {
                    totalRevenue = n.longValue();
                }
            }
        } catch (Exception ignored) {
            // Graceful fallback nếu ticket service chưa khởi động
        }

        AdminStatsDTO stats = new AdminStatsDTO(totalMovies, totalUsers, totalRatings, totalBookings, totalRevenue, recentMovies);
        return ResponseEntity.ok(stats);
    }
}
