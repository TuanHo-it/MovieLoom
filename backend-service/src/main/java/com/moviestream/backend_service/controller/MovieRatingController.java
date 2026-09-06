package com.moviestream.backend_service.controller;

import java.util.Map;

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

import com.moviestream.backend_service.dto.RatingRequestDTO;
import com.moviestream.backend_service.dto.RatingResponseDTO;
import com.moviestream.backend_service.repository.UserRepository;
import com.moviestream.backend_service.service.MovieRatingService;

@RestController
@RequestMapping("/api/v1/ratings")
@CrossOrigin(origins = "*")
public class MovieRatingController {

    private final MovieRatingService ratingService;
    private final UserRepository userRepository;

    public MovieRatingController(
            MovieRatingService ratingService,
            UserRepository userRepository
    ) {
        this.ratingService = ratingService;
        this.userRepository = userRepository;
    }

    @GetMapping("/movie/{movieId}")
    public ResponseEntity<RatingResponseDTO> getMovieRating(
            @PathVariable Long movieId,
            Authentication authentication
    ) {
        Long userId = authentication == null ? null : getUserId(authentication);
        return ResponseEntity.ok(
                ratingService.getRating(movieId, userId)
        );
    }

    @PutMapping("/movie/{movieId}")
    public ResponseEntity<RatingResponseDTO> rateMovie(
            @PathVariable Long movieId,
            @RequestBody RatingRequestDTO request,
            Authentication authentication
    ) {
        Long userId = getUserId(authentication);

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
            Authentication authentication
    ) {
        Long userId = getUserId(authentication);
        ratingService.deleteRating(userId, movieId);

        return ResponseEntity.ok(
                Map.of("message", "Đã xóa đánh giá")
        );
    }

    private Long getUserId(Authentication authentication) {
        return userRepository
                .findByEmailIgnoreCase(authentication.getName())
                .map(user -> user.getId())
                .orElseThrow(()
                        -> new IllegalArgumentException("Không tìm thấy người dùng")
                );
    }
}
