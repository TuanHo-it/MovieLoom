package com.moviestream.interaction_service.controller;

import com.moviestream.interaction_service.service.MovieReviewService;
import com.moviestream.interaction_service.service.MovieReviewService.ModerationPage;
import com.moviestream.interaction_service.service.MovieReviewService.ReviewStatus;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/admin/reviews")
public class AdminReviewController {

    private final MovieReviewService reviews;

    public AdminReviewController(MovieReviewService reviews) {
        this.reviews = reviews;
    }

    @GetMapping
    public ResponseEntity<ModerationPage> getQueue(@RequestParam(defaultValue = "PENDING") ReviewStatus status,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "10") int size) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(reviews.getModerationQueue(status, page, size));
    }

    @PutMapping("/{id}")
    public ResponseEntity<Void> moderate(@PathVariable Long id, @RequestBody Decision decision) {
        reviews.moderate(id, decision.revision(), decision.status(), decision.reason());
        return ResponseEntity.noContent().build();
    }

    public record Decision(int revision, ReviewStatus status, String reason) {}
}
