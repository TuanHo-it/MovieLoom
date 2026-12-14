package com.moviestream.interaction_service.controller;

import java.util.Map;

import com.moviestream.interaction_service.service.JwtService;
import com.moviestream.interaction_service.service.MovieReviewService;
import com.moviestream.interaction_service.service.MovieReviewService.ReviewPage;
import io.jsonwebtoken.JwtException;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/ratings/movie/{movieId}/reviews")
public class MovieReviewController {

    private final MovieReviewService reviewService;
    private final JwtService jwtService;

    public MovieReviewController(MovieReviewService reviewService, JwtService jwtService) {
        this.reviewService = reviewService;
        this.jwtService = jwtService;
    }

    @GetMapping
    public ResponseEntity<ReviewPage> getReviews(@PathVariable Long movieId,
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "10") int size) {
        validateMovieId(movieId);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(reviewService.getReviews(movieId, readUserId(authorization), page, size));
    }

    @PutMapping
    public ResponseEntity<Void> saveReview(@PathVariable Long movieId,
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization,
            @RequestBody EditReview request) {
        validateMovieId(movieId);
        reviewService.saveReview(requireUserId(authorization), movieId, request.comment());
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping
    public ResponseEntity<Void> deleteReview(@PathVariable Long movieId,
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization) {
        validateMovieId(movieId);
        reviewService.deleteReview(requireUserId(authorization), movieId);
        return ResponseEntity.noContent().build();
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, String>> handleReviewError(ResponseStatusException exception) {
        return ResponseEntity.status(exception.getStatusCode())
                .body(Map.of("message", exception.getReason()));
    }

    private void validateMovieId(Long movieId) {
        if (movieId <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Mã phim không hợp lệ.");
        }
    }

    private Long requireUserId(String authorization) {
        Long userId = readUserId(authorization);
        if (userId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Bạn cần đăng nhập để viết nhận xét.");
        }
        return userId;
    }

    private Long readUserId(String authorization) {
        if (authorization == null || !authorization.startsWith("Bearer ") || authorization.length() <= 7) {
            return null;
        }
        try {
            Long userId = jwtService.extractUserId(authorization.substring(7));
            return userId != null && userId > 0 ? userId : null;
        } catch (JwtException | IllegalArgumentException e) {
            return null;
        }
    }

    public record EditReview(String comment) {}
}
