package com.moviestream.interaction_service.controller;

import com.moviestream.interaction_service.entity.MovieRating;
import com.moviestream.interaction_service.repository.MovieRatingRepository;
import io.swagger.v3.oas.annotations.Hidden;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

// API noi bo dong bo du lieu rating cho recommend-service
@Hidden
@RestController
@RequestMapping("/internal/ratings")
public class InternalRatingController {

    private final MovieRatingRepository ratingRepository;

    public InternalRatingController(MovieRatingRepository ratingRepository) {
        this.ratingRepository = ratingRepository;
    }

    // Phan trang dang cursor lay danh sach rating phuc vu cap nhat CF
    @GetMapping("/snapshot")
    public ResponseEntity<Map<String, Object>> getRatingsSnapshot(
            @RequestParam(value = "afterId", defaultValue = "0") long afterId,
            @RequestParam(value = "limit", defaultValue = "1000") int limit) {

        long safeAfterId = Math.max(0L, afterId);
        int safeLimit = Math.max(1, Math.min(limit, 2000));

        List<MovieRating> fetched = ratingRepository.findSnapshotPage(
                safeAfterId,
                PageRequest.of(0, safeLimit + 1)
        );

        boolean hasMore = fetched.size() > safeLimit;
        List<MovieRating> pageRows = hasMore ? fetched.subList(0, safeLimit) : fetched;

        List<Map<String, Object>> items = pageRows.stream()
                .map(r -> Map.<String, Object>of(
                        "userId", r.getUserId(),
                        "movieId", r.getMovieId(),
                        "score", r.getScore()
                ))
                .toList();

        long nextAfterId = pageRows.isEmpty()
                ? safeAfterId
                : pageRows.get(pageRows.size() - 1).getId();

        return ResponseEntity.ok(Map.of(
                "items", items,
                "nextAfterId", nextAfterId,
                "hasMore", hasMore
        ));
    }

    // Lay danh sach rating cua mot nguoi dung cho goi y hybrid
    @GetMapping("/user/{userId}")
    public ResponseEntity<Map<String, Object>> getUserRatings(@PathVariable Long userId) {
        List<Map<String, Object>> ratings = ratingRepository.findAllByUserId(userId)
                .stream()
                .filter(r -> r.getScore() != null)
                .map(r -> Map.<String, Object>of(
                        "movieId", r.getMovieId(),
                        "score", r.getScore()
                ))
                .toList();

        return ResponseEntity.ok(Map.of(
                "userId", userId,
                "ratings", ratings
        ));
    }
}
