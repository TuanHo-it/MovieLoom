package com.moviestream.interaction_service.controller;

import com.moviestream.interaction_service.entity.MovieFavorite;
import com.moviestream.interaction_service.entity.MovieRating;
import com.moviestream.interaction_service.entity.WatchHistory;
import com.moviestream.interaction_service.repository.MovieFavoriteRepository;
import com.moviestream.interaction_service.repository.MovieRatingRepository;
import com.moviestream.interaction_service.repository.WatchHistoryRepository;
import io.swagger.v3.oas.annotations.Hidden;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

// API noi bo cung cap ho so tuong tac cua nguoi dung cho Chatbot Rocchio
@Hidden
@RestController
@RequestMapping("/internal/users")
public class InternalUserProfileController {

    private static final int DEFAULT_LIMIT = 50;
    private static final int MAX_LIMIT = 100;

    private final MovieRatingRepository ratingRepository;
    private final MovieFavoriteRepository favoriteRepository;
    private final WatchHistoryRepository watchHistoryRepository;

    public InternalUserProfileController(
            MovieRatingRepository ratingRepository,
            MovieFavoriteRepository favoriteRepository,
            WatchHistoryRepository watchHistoryRepository) {
        this.ratingRepository = ratingRepository;
        this.favoriteRepository = favoriteRepository;
        this.watchHistoryRepository = watchHistoryRepository;
    }

    @GetMapping("/{userId}/profile")
    public ResponseEntity<Map<String, Object>> getUserInteractionProfile(
            @PathVariable Long userId,
            @RequestParam(value = "limit", defaultValue = "50") int limit) {

        int safeLimit = Math.max(1, Math.min(limit, MAX_LIMIT));
        Map<Long, String> actionByMovieId = new LinkedHashMap<>();

        // 1. Uu tien tin hieu danh gia tuong minh (thang diem 1-10)
        List<MovieRating> ratings = ratingRepository.findAllByUserId(userId);
        if (ratings != null) {
            for (MovieRating rating : ratings) {
                if (rating == null || rating.getMovieId() == null || rating.getScore() == null) {
                    continue;
                }
                int score = rating.getScore();
                String action;
                if (score >= 7) {
                    action = "like";
                } else if (score <= 4) {
                    action = "dislike";
                } else {
                    action = "watch";
                }
                actionByMovieId.put(rating.getMovieId(), action);
            }
        }

        // 2. Phim yeu thich -> "like" (nang cap tu "watch", khong ghi de "dislike" tuong minh)
        List<MovieFavorite> favorites = favoriteRepository.findByUserIdOrderByAddedAtDesc(userId);
        if (favorites != null) {
            for (MovieFavorite fav : favorites) {
                if (fav == null || fav.getMovieId() == null) {
                    continue;
                }
                String existing = actionByMovieId.get(fav.getMovieId());
                if (!"dislike".equals(existing)) {
                    actionByMovieId.put(fav.getMovieId(), "like");
                }
            }
        }

        // 3. Lich su da xem -> "watch" (neu chua co tin hieu manh hon)
        List<WatchHistory> watchHistory = watchHistoryRepository.findByUserIdOrderByWatchedAtDesc(userId);
        if (watchHistory != null) {
            for (WatchHistory item : watchHistory) {
                if (item == null || item.getMovieId() == null) {
                    continue;
                }
                actionByMovieId.putIfAbsent(item.getMovieId(), "watch");
            }
        }

        List<Map<String, Object>> items = new ArrayList<>();
        for (Map.Entry<Long, String> entry : actionByMovieId.entrySet()) {
            if (items.size() >= safeLimit) {
                break;
            }
            items.add(Map.of(
                    "movieId", entry.getKey(),
                    "action", entry.getValue()
            ));
        }

        return ResponseEntity.ok(Map.of(
                "userId", userId,
                "total", items.size(),
                "items", items
        ));
    }
}
