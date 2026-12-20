package com.moviestream.interaction_service.service;

import java.time.LocalDateTime;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import com.moviestream.interaction_service.entity.MovieRating;
import com.moviestream.interaction_service.entity.MovieReview;
import com.moviestream.interaction_service.repository.MovieRatingRepository;
import com.moviestream.interaction_service.repository.MovieReviewRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class MovieReviewService {

    private final MovieReviewRepository reviews;
    private final MovieRatingRepository ratings;
    private final MovieServiceClient movies;
    private final ReviewDirectoryClient directory;
    private final ReviewModerationClient moderation;

    public MovieReviewService(MovieReviewRepository reviews, MovieRatingRepository ratings,
            MovieServiceClient movies, ReviewDirectoryClient directory, ReviewModerationClient moderation) {
        this.reviews = reviews;
        this.ratings = ratings;
        this.movies = movies;
        this.directory = directory;
        this.moderation = moderation;
    }

    public ReviewPage getReviews(Long movieId, Long viewerId, int page, int size) {
        Page<MovieReview> result = reviews.findByMovieIdAndModerationStatusOrderByUpdatedAtDescIdDesc(
                movieId, ReviewStatus.APPROVED.name(), reviewPageRequest(page, size));
        List<Long> authors = result.getContent().stream().map(MovieReview::getUserId).toList();
        Map<Long, ReviewDirectoryClient.Reviewer> profiles = directory.findReviewers(authors);
        Set<String> identifiers = authors.stream().map(String::valueOf).collect(Collectors.toCollection(HashSet::new));
        for (var profile : profiles.values()) {
            if (profile.email() != null && !profile.email().isBlank()) {
                identifiers.add(ReviewDirectoryClient.normalizeIdentifier(profile.email()));
            }
        }

        Set<String> buyers = directory.findVerifiedBuyers(movieId, identifiers);
        Map<Long, Integer> scores = authors.isEmpty() ? Map.of() : ratings.findAllByMovieIdAndUserIdIn(movieId, authors)
                .stream().collect(Collectors.toMap(MovieRating::getUserId, MovieRating::getScore));

        List<ReviewItem> items = result.getContent().stream()
                .map(review -> toItem(review, profiles.get(review.getUserId()), scores.get(review.getUserId()), buyers))
                .toList();
        ReviewDraft myReview = viewerId == null ? null : reviews.findByUserIdAndMovieId(viewerId, movieId)
                .map(review -> new ReviewDraft(review.getId(), review.getComment(),
                        review.getModerationStatus(), review.getModerationReason()))
                .orElse(null);

        return new ReviewPage(items, result.getTotalElements(), result.hasNext(), myReview);
    }

    public void saveReview(Long userId, Long movieId, String text) {
        String comment = text == null ? "" : text.strip();
        if (comment.isEmpty() || comment.codePointCount(0, comment.length()) > 1000) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Nhận xét phải dài từ 1 đến 1.000 ký tự.");
        }
        if (!movies.movieExists(movieId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy phim.");
        }
        var existing = reviews.findByUserIdAndMovieId(userId, movieId);
        if (existing.isPresent() && comment.equals(existing.get().getComment())) {
            return;
        }
        ReviewModerationClient.Decision decision = moderation.evaluate(movieId, comment);
        if (decision == null || decision.status() == null) {
            decision = ReviewModerationClient.Decision.pending();
        }
        String reason = decision.status() == ReviewStatus.REJECTED && decision.reason() != null && !decision.reason().isBlank()
                ? decision.reason().strip()
                : null;
        reviews.upsert(userId, movieId, comment, decision.status().name(), reason);
    }

    @Transactional
    public void deleteReview(Long userId, Long movieId) {
        reviews.deleteOwnReview(userId, movieId);
    }

    public ModerationPage getModerationQueue(ReviewStatus status, int page, int size) {
        Page<MovieReview> result = reviews.findByModerationStatusOrderByUpdatedAtDescIdDesc(
                status.name(), reviewPageRequest(page, size));
        List<Long> authors = result.getContent().stream().map(MovieReview::getUserId).distinct().toList();
        Map<Long, ReviewDirectoryClient.Reviewer> profiles = directory.findReviewers(authors);
        List<ModerationItem> items = result.getContent().stream()
                .map(review -> new ModerationItem(review.getId(), review.getMovieId(),
                        authorName(review.getUserId(), profiles.get(review.getUserId())), review.getComment(),
                        review.getModerationReason(), review.getRevision(), review.getUpdatedAt()))
                .toList();
        return new ModerationPage(items, result.getTotalElements(), result.hasNext());
    }

    @Transactional
    public void moderate(Long id, int revision, ReviewStatus status, String reason) {
        if (id <= 0 || revision < 1 || status == null || status == ReviewStatus.PENDING) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Quyết định kiểm duyệt không hợp lệ.");
        }
        String note = reason == null || status == ReviewStatus.APPROVED ? "" : reason.strip();
        if (note.codePointCount(0, note.length()) > 500) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Lý do tối đa 500 ký tự.");
        }
        if (reviews.moderate(id, revision, status.name(), note.isEmpty() ? null : note) == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Nhận xét đã thay đổi hoặc đã được xử lý. Vui lòng tải lại danh sách.");
        }
    }

    private PageRequest reviewPageRequest(int page, int size) {
        if (page < 0 || size < 1 || size > 50 || page > Integer.MAX_VALUE / size) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Thông tin phân trang không hợp lệ.");
        }
        return PageRequest.of(page, size);
    }

    private ReviewItem toItem(MovieReview review, ReviewDirectoryClient.Reviewer author, Integer score,
            Set<String> buyers) {
        Long userId = review.getUserId();
        boolean verified = buyers.contains(userId.toString()) || (author != null && author.email() != null
                && buyers.contains(ReviewDirectoryClient.normalizeIdentifier(author.email())));
        return new ReviewItem(review.getId(), authorName(userId, author), score, review.getComment(), verified,
                review.getCreatedAt(), review.getUpdatedAt());
    }

    private String authorName(Long userId, ReviewDirectoryClient.Reviewer author) {
        return author == null || author.fullName() == null || author.fullName().isBlank()
                ? "Thành viên #" + userId : author.fullName();
    }

    public record ReviewItem(Long id, String authorName, Integer score, String comment, boolean verifiedBuyer,
                             LocalDateTime createdAt, LocalDateTime updatedAt) {}

    public record ReviewDraft(Long id, String comment, String moderationStatus, String moderationReason) {}

    public record ReviewPage(List<ReviewItem> reviews, long totalReviews, boolean hasNext, ReviewDraft myReview) {}

    public enum ReviewStatus { PENDING, APPROVED, REJECTED }

    public record ModerationItem(Long id, Long movieId, String authorName, String comment, String reason,
                                 int revision, LocalDateTime updatedAt) {}

    public record ModerationPage(List<ModerationItem> reviews, long totalReviews, boolean hasNext) {}
}
