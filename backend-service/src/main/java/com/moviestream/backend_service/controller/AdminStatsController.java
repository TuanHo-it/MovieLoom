package com.moviestream.backend_service.controller;

import com.moviestream.backend_service.dto.AdminStatsDTO;
import com.moviestream.backend_service.dto.MovieDTO;
import com.moviestream.backend_service.repository.MovieRatingRepository;
import com.moviestream.backend_service.repository.MovieRepository;
import com.moviestream.backend_service.repository.UserRepository;
import com.moviestream.backend_service.service.TicketServiceClient;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/v1/admin")
public class AdminStatsController {

    private final MovieRepository movieRepository;
    private final UserRepository userRepository;
    private final MovieRatingRepository ratingRepository;
    private final TicketServiceClient ticketServiceClient;

    public AdminStatsController(MovieRepository movieRepository,
                                UserRepository userRepository,
                                MovieRatingRepository ratingRepository,
                                TicketServiceClient ticketServiceClient) {
        this.movieRepository = movieRepository;
        this.userRepository = userRepository;
        this.ratingRepository = ratingRepository;
        this.ticketServiceClient = ticketServiceClient;
    }

    // GET /api/v1/admin/stats
    @GetMapping("/stats")
    public ResponseEntity<AdminStatsDTO> getStats() {
        long totalMovies = movieRepository.count();
        long totalUsers = userRepository.count();
        long totalRatings = ratingRepository.count();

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

        // 5 phim mới nhất
        List<MovieDTO> recentMovies = movieRepository
                .findAll(PageRequest.of(0, 5, Sort.by(Sort.Direction.DESC, "createdAt")))
                .getContent()
                .stream()
                .map(MovieDTO::fromEntity)
                .collect(Collectors.toList());

        AdminStatsDTO stats = new AdminStatsDTO(totalMovies, totalUsers, totalRatings, totalBookings, totalRevenue, recentMovies);
        return ResponseEntity.ok(stats);
    }
}
