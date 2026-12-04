package com.moviestream.interaction_service.controller;

import java.util.Map;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.moviestream.interaction_service.dto.RatingRequestDTO;
import com.moviestream.interaction_service.dto.RatingResponseDTO;
import com.moviestream.interaction_service.service.JwtService;
import com.moviestream.interaction_service.service.MovieRatingService;
import io.swagger.v3.oas.annotations.tags.Tag;

@Tag(name = "Movie Ratings", description = "Đánh giá phim")
@RestController
@RequestMapping("/api/v1/ratings")
@CrossOrigin(origins = "*")
public class MovieRatingController {

    private final MovieRatingService ratingService;
    private final JwtService jwtService;

    public MovieRatingController(
            MovieRatingService ratingService,
            JwtService jwtService
    ) {
        this.ratingService = ratingService;
        this.jwtService = jwtService;
    }

    @GetMapping("/movie/{movieId}")
    public ResponseEntity<RatingResponseDTO> getMovieRating(
            @PathVariable Long movieId,
            HttpServletRequest request,
            Authentication authentication
    ) {
        Long userId = (authentication == null) ? null : resolveUserId(request);
        return ResponseEntity.ok(
                ratingService.getRating(movieId, userId)
        );
    }

    @PutMapping("/movie/{movieId}")
    public ResponseEntity<RatingResponseDTO> rateMovie(
            @PathVariable Long movieId,
            @RequestBody RatingRequestDTO request,
            HttpServletRequest servletRequest,
            Authentication authentication
    ) {
        Long userId = resolveUserId(servletRequest);

        return ResponseEntity.ok(
                ratingService.rateMovie(
                        userId,
                        movieId,
                        request.getScore()
                )
        );
    }

    @DeleteMapping("/movie/{movieId}")
    public ResponseEntity<?> deleteRating(
            @PathVariable Long movieId,
            HttpServletRequest servletRequest,
            Authentication authentication
    ) {
        Long userId = resolveUserId(servletRequest);
        ratingService.deleteRating(userId, movieId);

        return ResponseEntity.ok(
                Map.of("message", "Đã xóa đánh giá")
        );
    }

    // GET /api/v1/ratings/stats/count -> Phuc vu AdminStats API Composition
    @GetMapping("/stats/count")
    public ResponseEntity<Map<String, Object>> getRatingsCount() {
        return ResponseEntity.ok(Map.of("totalRatings", ratingService.getTotalRatingsCount()));
    }

    private Long resolveUserId(HttpServletRequest request) {
        String xUserId = request.getHeader("X-User-Id");
        if (xUserId != null && !xUserId.isBlank()) {
            try {
                return Long.parseLong(xUserId);
            } catch (NumberFormatException ignored) {}
        }
        String authHeader = request.getHeader("Authorization");
        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            Long extracted = jwtService.extractUserId(authHeader.substring(7));
            if (extracted != null) {
                return extracted;
            }
        }
        throw new IllegalArgumentException("Không tìm thấy thông tin người dùng trong token");
    }
}

