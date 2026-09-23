package com.moviestream.backend_service.controller;

import com.moviestream.backend_service.dto.AdminStatsDTO;
import com.moviestream.backend_service.dto.MovieDTO;
import com.moviestream.backend_service.repository.MovieRatingRepository;
import com.moviestream.backend_service.repository.MovieRepository;
import com.moviestream.backend_service.repository.UserRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/v1/admin")
public class AdminStatsController {

    private final MovieRepository movieRepository;
    private final UserRepository userRepository;
    private final MovieRatingRepository ratingRepository;

    public AdminStatsController(MovieRepository movieRepository,
                                UserRepository userRepository,
                                MovieRatingRepository ratingRepository) {
        this.movieRepository = movieRepository;
        this.userRepository = userRepository;
        this.ratingRepository = ratingRepository;
    }

    // GET /api/v1/admin/stats
    @GetMapping("/stats")
    public ResponseEntity<AdminStatsDTO> getStats() {
        long totalMovies = movieRepository.count();
        long totalUsers = userRepository.count();
        long totalRatings = ratingRepository.count();

        // 5 phim mới nhất
        List<MovieDTO> recentMovies = movieRepository
                .findAll(PageRequest.of(0, 5, Sort.by(Sort.Direction.DESC, "createdAt")))
                .getContent()
                .stream()
                .map(MovieDTO::fromEntity)
                .collect(Collectors.toList());

        AdminStatsDTO stats = new AdminStatsDTO(totalMovies, totalUsers, totalRatings, recentMovies);
        return ResponseEntity.ok(stats);
    }
}
