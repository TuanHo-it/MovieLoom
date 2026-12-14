package com.moviestream.interaction_service;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import com.moviestream.interaction_service.controller.MovieReviewController;
import com.moviestream.interaction_service.entity.MovieRating;
import com.moviestream.interaction_service.entity.MovieReview;
import com.moviestream.interaction_service.repository.MovieRatingRepository;
import com.moviestream.interaction_service.repository.MovieReviewRepository;
import com.moviestream.interaction_service.service.JwtService;
import com.moviestream.interaction_service.service.MovieReviewService;
import com.moviestream.interaction_service.service.MovieServiceClient;
import com.moviestream.interaction_service.service.ReviewDirectoryClient;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class MovieReviewTests {

    private static final String TEST_SECRET = "01234567890123456789012345678901";

    private final MovieReviewRepository reviews = mock(MovieReviewRepository.class);
    private final MovieRatingRepository ratings = mock(MovieRatingRepository.class);
    private final MovieServiceClient movies = mock(MovieServiceClient.class);
    private final ReviewDirectoryClient directory = mock(ReviewDirectoryClient.class);
    private final MovieReviewService service = new MovieReviewService(reviews, ratings, movies, directory);

    @Test
    void reviewWritesUseSignedUserIdAndNeverAccessRatings() {
        MovieReviewController controller = new MovieReviewController(service, new JwtService(TEST_SECRET));
        when(movies.movieExists(550L)).thenReturn(true);
        String authorization = "Bearer " + Jwts.builder().subject("buyer@example.com").claim("userId", 11)
                .signWith(Keys.hmacShaKeyFor(TEST_SECRET.getBytes(StandardCharsets.UTF_8))).compact();

        assertEquals(HttpStatus.NO_CONTENT, controller.saveReview(
                550L, authorization, new MovieReviewController.EditReview("  Một bộ phim hay  ")).getStatusCode());
        verify(reviews).upsert(11L, 550L, "Một bộ phim hay");

        assertEquals(HttpStatus.NO_CONTENT, controller.deleteReview(550L, authorization).getStatusCode());
        verify(reviews).deleteOwnReview(11L, 550L);
        assertEquals(HttpStatus.UNAUTHORIZED,
                assertThrows(ResponseStatusException.class, () -> controller.deleteReview(550L, "Bearer ")).getStatusCode());
        verifyNoInteractions(ratings);
    }

    @Test
    void rejectsBlankAndOverLimitReviews() {
        assertEquals(HttpStatus.BAD_REQUEST,
                assertThrows(ResponseStatusException.class, () -> service.saveReview(11L, 550L, "  ")).getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST,
                assertThrows(ResponseStatusException.class, () -> service.saveReview(11L, 550L, "a".repeat(1001))).getStatusCode());
        verifyNoInteractions(reviews, ratings, movies);
    }

    @Test
    void reviewsShowExistingScoresAndMatchTicketIdentifiersWithoutExposingEmails() {
        MovieReview first = mock(MovieReview.class);
        MovieReview second = mock(MovieReview.class);
        when(first.getUserId()).thenReturn(11L);
        when(second.getUserId()).thenReturn(12L);
        var pageable = PageRequest.of(0, 10);
        var authors = List.of(11L, 12L);
        when(reviews.findByMovieIdAndModerationStatusOrderByUpdatedAtDescIdDesc(550L, "APPROVED", pageable))
                .thenReturn(new PageImpl<>(List.of(first, second), pageable, 2));
        when(directory.findReviewers(authors)).thenReturn(Map.of(
                11L, new ReviewDirectoryClient.Reviewer(11L, "Người xem", "Buyer@Example.com")
        ));
        when(directory.findVerifiedBuyers(550L, Set.of("11", "12", "buyer@example.com")))
                .thenReturn(Set.of("buyer@example.com"));
        MovieRating rating = new MovieRating();
        rating.setUserId(11L);
        rating.setScore(8);
        when(ratings.findAllByMovieIdAndUserIdIn(550L, authors)).thenReturn(List.of(rating));

        var page = service.getReviews(550L, null, 0, 10);
        assertEquals(2, page.totalReviews());
        assertEquals(8, page.reviews().getFirst().score());
        assertEquals("Người xem", page.reviews().getFirst().authorName());
        assertTrue(page.reviews().getFirst().verifiedBuyer());
        assertEquals("Thành viên #12", page.reviews().getLast().authorName());
        assertFalse(page.reviews().getLast().verifiedBuyer());
    }

    @Test
    void rejectedCommentAndReasonAreVisibleOnlyInTheOwnersDraft() {
        var pageable = PageRequest.of(0, 10);
        when(reviews.findByMovieIdAndModerationStatusOrderByUpdatedAtDescIdDesc(550L, "APPROVED", pageable))
                .thenReturn(Page.empty(pageable));
        MovieReview review = mock(MovieReview.class);
        when(review.getComment()).thenReturn("Nội dung đang sửa");
        when(review.getModerationStatus()).thenReturn("REJECTED");
        when(review.getModerationReason()).thenReturn("Vui lòng sửa cách diễn đạt");
        when(reviews.findByUserIdAndMovieId(11L, 550L)).thenReturn(Optional.of(review));

        var owner = service.getReviews(550L, 11L, 0, 10);
        assertTrue(owner.reviews().isEmpty());
        assertEquals("REJECTED", owner.myReview().moderationStatus());
        assertEquals("Vui lòng sửa cách diễn đạt", owner.myReview().moderationReason());
        assertEquals(null, service.getReviews(550L, 12L, 0, 10).myReview());
        verifyNoInteractions(ratings);
    }

    @Test
    void moderatorMustDecideOnTheVersionTheyRead() {
        when(reviews.moderate(5L, 2, "REJECTED", "Lý do")).thenReturn(1);
        service.moderate(5L, 2, MovieReviewService.ReviewStatus.REJECTED, "  Lý do  ");

        assertEquals(HttpStatus.CONFLICT, assertThrows(ResponseStatusException.class,
                () -> service.moderate(5L, 1, MovieReviewService.ReviewStatus.APPROVED, null)).getStatusCode());
        verifyNoInteractions(ratings);
    }
}
