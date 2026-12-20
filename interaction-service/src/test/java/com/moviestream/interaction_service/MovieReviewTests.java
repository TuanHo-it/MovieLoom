package com.moviestream.interaction_service;

import java.lang.reflect.Proxy;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

import com.moviestream.interaction_service.controller.MovieReviewController;
import com.moviestream.interaction_service.entity.MovieRating;
import com.moviestream.interaction_service.entity.MovieReview;
import com.moviestream.interaction_service.repository.MovieRatingRepository;
import com.moviestream.interaction_service.repository.MovieReviewRepository;
import com.moviestream.interaction_service.service.JwtService;
import com.moviestream.interaction_service.service.MovieReviewService;
import com.moviestream.interaction_service.service.MovieServiceClient;
import com.moviestream.interaction_service.service.ReviewDirectoryClient;
import com.moviestream.interaction_service.service.ReviewModerationClient;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.server.ResponseStatusException;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class MovieReviewTests {

    private static final String TEST_SECRET = "01234567890123456789012345678901";

    private FakeReviewState reviewState;
    private AtomicInteger ratingInteractions;
    private List<MovieRating> storedRatings;
    private FakeMovies movies;
    private FakeDirectory directory;
    private FakeModeration moderation;
    private MovieReviewService service;

    @BeforeEach
    void setUp() {
        reviewState = new FakeReviewState();
        ratingInteractions = new AtomicInteger();
        storedRatings = new ArrayList<>();
        movies = new FakeMovies();
        directory = new FakeDirectory();
        moderation = new FakeModeration();

        MovieReviewRepository reviewsRepo = createReviewRepoProxy(reviewState);
        MovieRatingRepository ratingsRepo = createRatingRepoProxy(storedRatings, ratingInteractions);
        service = new MovieReviewService(reviewsRepo, ratingsRepo, movies, directory, moderation);
    }

    @Test
    void reviewWritesUseSignedUserIdAutoApproveCleanReviewsAndNeverAccessRatings() {
        MovieReviewController controller = new MovieReviewController(service, new JwtService(TEST_SECRET));
        movies.existingMovies.add(550L);
        moderation.nextDecision = new ReviewModerationClient.Decision(MovieReviewService.ReviewStatus.APPROVED, null);

        String authorization = "Bearer " + Jwts.builder().subject("buyer@example.com").claim("userId", 11)
                .signWith(Keys.hmacShaKeyFor(TEST_SECRET.getBytes(StandardCharsets.UTF_8))).compact();

        assertEquals(HttpStatus.NO_CONTENT, controller.saveReview(
                550L, authorization, new MovieReviewController.EditReview("  Một bộ phim hay  ")).getStatusCode());

        MovieReview saved = reviewState.byUserAndMovie.get("11:550");
        assertNotNull(saved);
        assertEquals("Một bộ phim hay", saved.getComment());
        assertEquals("APPROVED", saved.getModerationStatus());
        assertNull(saved.getModerationReason());

        assertEquals(HttpStatus.NO_CONTENT, controller.deleteReview(550L, authorization).getStatusCode());
        assertFalse(reviewState.byUserAndMovie.containsKey("11:550"));
        assertEquals(HttpStatus.UNAUTHORIZED,
                assertThrows(ResponseStatusException.class, () -> controller.deleteReview(550L, "Bearer ")).getStatusCode());
        assertEquals(0, ratingInteractions.get());
    }

    @Test
    void aiRejectionStoresReasonAndUnchangedResubmissionSkipsModeration() {
        movies.existingMovies.add(550L);
        moderation.nextDecision = new ReviewModerationClient.Decision(
                MovieReviewService.ReviewStatus.REJECTED,
                "Nhận xét chứa ngôn từ không phù hợp."
        );

        service.saveReview(11L, 550L, "Nội dung vi phạm");
        MovieReview rejected = reviewState.byUserAndMovie.get("11:550");
        assertNotNull(rejected);
        assertEquals("REJECTED", rejected.getModerationStatus());
        assertEquals("Nhận xét chứa ngôn từ không phù hợp.", rejected.getModerationReason());
        assertEquals(1, moderation.callCount.get());
        assertEquals(1, reviewState.upsertCalls.get());

        // Gui lai dung noi dung cu (ke ca khoang trang) -> bo qua goi AI va khong ghi lai DB
        reviewState.seed(20L, 12L, 550L, "Đã duyệt trước đó", "APPROVED", null, 1);
        service.saveReview(12L, 550L, "  Đã duyệt trước đó  ");
        assertEquals(1, moderation.callCount.get());
        assertEquals(1, reviewState.upsertCalls.get());
    }

    @Test
    void moderationClientBlocksSpamLocallyAndFallsBackToPendingWhenAiUnavailable() {
        RestTemplate failingRest = new RestTemplate() {
            @Override
            public <T> T postForObject(String url, Object request, Class<T> responseType, Object... uriVariables) {
                throw new ResourceAccessException("AI Core timeout");
            }
        };
        ReviewModerationClient client = new ReviewModerationClient(failingRest, "http://localhost:8000", "internal-secret");

        // 1. Chan link spam va chuoi ky tu lap lai ngay tai tang so loc ma khong goi HTTP
        var spamDecision = client.evaluate(550L, "Xem phim miễn phí tại https://phimlau123.vip nhé");
        assertEquals(MovieReviewService.ReviewStatus.REJECTED, spamDecision.status());
        assertTrue(spamDecision.reason().contains("liên kết"));

        var floodDecision = client.evaluate(550L, "Hayyyyyyyyyyyyyyyyy quá!");
        assertEquals(MovieReviewService.ReviewStatus.REJECTED, floodDecision.status());
        assertTrue(floodDecision.reason().contains("lặp lại"));

        // 2. Khi AI Core timeout / mat ket noi -> fallback PENDING an toan
        var fallbackDecision = client.evaluate(550L, "Diễn xuất của dàn diễn viên chính cực kỳ thuyết phục!");
        assertEquals(MovieReviewService.ReviewStatus.PENDING, fallbackDecision.status());
        assertNull(fallbackDecision.reason());

        // 3. Khi AI Core phan hoi APPROVED -> nhan dung APPROVED
        RestTemplate okRest = new RestTemplate() {
            @Override
            @SuppressWarnings("unchecked")
            public <T> T postForObject(String url, Object request, Class<T> responseType, Object... uriVariables) {
                assertTrue(request instanceof HttpEntity<?>);
                try {
                    var ctor = responseType.getDeclaredConstructor(String.class, String.class, String.class);
                    ctor.setAccessible(true);
                    return ctor.newInstance("APPROVED", null, "gemini");
                } catch (Exception e) {
                    throw new RuntimeException(e);
                }
            }
        };
        ReviewModerationClient okClient = new ReviewModerationClient(okRest, "http://localhost:8000", "internal-secret");
        var approved = okClient.evaluate(550L, "Cảnh đấu trí trong sòng bạc casino rất kịch tính!");
        assertEquals(MovieReviewService.ReviewStatus.APPROVED, approved.status());
        assertNull(approved.reason());
    }

    @Test
    void rejectsBlankAndOverLimitReviews() {
        assertEquals(HttpStatus.BAD_REQUEST,
                assertThrows(ResponseStatusException.class, () -> service.saveReview(11L, 550L, "  ")).getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST,
                assertThrows(ResponseStatusException.class, () -> service.saveReview(11L, 550L, "a".repeat(1001))).getStatusCode());
        assertEquals(0, reviewState.upsertCalls.get());
        assertEquals(0, moderation.callCount.get());
        assertEquals(0, ratingInteractions.get());
    }

    @Test
    void reviewsShowExistingScoresAndMatchTicketIdentifiersWithoutExposingEmails() {
        reviewState.seed(1L, 11L, 550L, "Nhận xét 1", "APPROVED", null, 1);
        reviewState.seed(2L, 12L, 550L, "Nhận xét 2", "APPROVED", null, 1);

        directory.reviewers.put(11L, new ReviewDirectoryClient.Reviewer(11L, "Người xem", "Buyer@Example.com"));
        directory.verifiedBuyers.add("buyer@example.com");

        MovieRating rating = new MovieRating();
        rating.setMovieId(550L);
        rating.setUserId(11L);
        rating.setScore(8);
        storedRatings.add(rating);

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
        reviewState.seed(7L, 11L, 550L, "Nội dung đang sửa", "REJECTED", "Vui lòng sửa cách diễn đạt", 1);

        var owner = service.getReviews(550L, 11L, 0, 10);
        assertTrue(owner.reviews().isEmpty());
        assertEquals("REJECTED", owner.myReview().moderationStatus());
        assertEquals("Vui lòng sửa cách diễn đạt", owner.myReview().moderationReason());
        assertNull(service.getReviews(550L, 12L, 0, 10).myReview());
        assertEquals(0, ratingInteractions.get());
    }

    @Test
    void moderatorMustDecideOnTheVersionTheyReadAndCanReapproveRejectedReviews() {
        reviewState.seed(5L, 11L, 550L, "Nhận xét mẫu", "APPROVED", null, 2);

        // An nhan xet da duyet -> REJECTED + tang revision len 3
        service.moderate(5L, 2, MovieReviewService.ReviewStatus.REJECTED, "  Lý do ẩn  ");
        MovieReview hidden = reviewState.byId.get(5L);
        assertEquals("REJECTED", hidden.getModerationStatus());
        assertEquals("Lý do ẩn", hidden.getModerationReason());
        assertEquals(3, hidden.getRevision());

        // Sai revision -> 409 CONFLICT
        assertEquals(HttpStatus.CONFLICT, assertThrows(ResponseStatusException.class,
                () -> service.moderate(5L, 2, MovieReviewService.ReviewStatus.APPROVED, null)).getStatusCode());

        // Admin duyet lai nhan xet REJECTED -> APPROVED va xoa sach moderationReason
        service.moderate(5L, 3, MovieReviewService.ReviewStatus.APPROVED, "Bỏ qua ghi chú");
        MovieReview reapproved = reviewState.byId.get(5L);
        assertEquals("APPROVED", reapproved.getModerationStatus());
        assertNull(reapproved.getModerationReason());
        assertEquals(4, reapproved.getRevision());
        assertEquals(0, ratingInteractions.get());
    }

    private static MovieReview buildReview(Long id, Long userId, Long movieId, String comment,
            String status, String reason, int revision) {
        MovieReview review = new MovieReview();
        LocalDateTime now = LocalDateTime.now();
        ReflectionTestUtils.setField(review, "id", id);
        ReflectionTestUtils.setField(review, "userId", userId);
        ReflectionTestUtils.setField(review, "movieId", movieId);
        ReflectionTestUtils.setField(review, "comment", comment);
        ReflectionTestUtils.setField(review, "moderationStatus", status);
        ReflectionTestUtils.setField(review, "moderationReason", reason);
        ReflectionTestUtils.setField(review, "revision", revision);
        ReflectionTestUtils.setField(review, "createdAt", now);
        ReflectionTestUtils.setField(review, "updatedAt", now);
        return review;
    }

    private static class FakeReviewState {
        final AtomicLong idSeq = new AtomicLong(100);
        final AtomicInteger upsertCalls = new AtomicInteger();
        final Map<Long, MovieReview> byId = new HashMap<>();
        final Map<String, MovieReview> byUserAndMovie = new HashMap<>();

        void seed(Long id, Long userId, Long movieId, String comment, String status, String reason, int revision) {
            MovieReview r = buildReview(id, userId, movieId, comment, status, reason, revision);
            byId.put(id, r);
            byUserAndMovie.put(userId + ":" + movieId, r);
        }
    }

    private static MovieReviewRepository createReviewRepoProxy(FakeReviewState state) {
        return (MovieReviewRepository) Proxy.newProxyInstance(
                MovieReviewRepository.class.getClassLoader(),
                new Class<?>[]{MovieReviewRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "findByUserIdAndMovieId" -> Optional.ofNullable(state.byUserAndMovie.get(args[0] + ":" + args[1]));
                    case "upsert" -> {
                        state.upsertCalls.incrementAndGet();
                        Long userId = (Long) args[0];
                        Long movieId = (Long) args[1];
                        String comment = (String) args[2];
                        String status = (String) args[3];
                        String reason = (String) args[4];
                        String key = userId + ":" + movieId;
                        MovieReview existing = state.byUserAndMovie.get(key);
                        Long id = existing != null ? existing.getId() : state.idSeq.incrementAndGet();
                        int rev = existing != null ? existing.getRevision() + 1 : 1;
                        MovieReview updated = buildReview(id, userId, movieId, comment, status, reason, rev);
                        state.byId.put(id, updated);
                        state.byUserAndMovie.put(key, updated);
                        yield null;
                    }
                    case "deleteOwnReview" -> {
                        MovieReview removed = state.byUserAndMovie.remove(args[0] + ":" + args[1]);
                        if (removed != null) {
                            state.byId.remove(removed.getId());
                            yield 1;
                        }
                        yield 0;
                    }
                    case "findByMovieIdAndModerationStatusOrderByUpdatedAtDescIdDesc" -> {
                        Long movieId = (Long) args[0];
                        String status = (String) args[1];
                        Pageable pageable = (Pageable) args[2];
                        List<MovieReview> list = state.byId.values().stream()
                                .filter(r -> r.getMovieId().equals(movieId) && r.getModerationStatus().equals(status))
                                .toList();
                        yield new PageImpl<>(list, pageable, list.size());
                    }
                    case "findByModerationStatusOrderByUpdatedAtDescIdDesc" -> {
                        String status = (String) args[0];
                        Pageable pageable = (Pageable) args[1];
                        List<MovieReview> list = state.byId.values().stream()
                                .filter(r -> r.getModerationStatus().equals(status))
                                .toList();
                        yield new PageImpl<>(list, pageable, list.size());
                    }
                    case "moderate" -> {
                        Long id = (Long) args[0];
                        int revision = (Integer) args[1];
                        String targetStatus = (String) args[2];
                        String reason = (String) args[3];
                        MovieReview r = state.byId.get(id);
                        if (r == null || r.getRevision() != revision) {
                            yield 0;
                        }
                        String cur = r.getModerationStatus();
                        boolean allowed = ("PENDING".equals(cur) && ("APPROVED".equals(targetStatus) || "REJECTED".equals(targetStatus)))
                                || ("APPROVED".equals(cur) && "REJECTED".equals(targetStatus))
                                || ("REJECTED".equals(cur) && "APPROVED".equals(targetStatus));
                        if (!allowed) {
                            yield 0;
                        }
                        MovieReview next = buildReview(id, r.getUserId(), r.getMovieId(), r.getComment(),
                                targetStatus, reason, revision + 1);
                        state.byId.put(id, next);
                        state.byUserAndMovie.put(r.getUserId() + ":" + r.getMovieId(), next);
                        yield 1;
                    }
                    case "toString" -> "FakeMovieReviewRepository";
                    case "hashCode" -> System.identityHashCode(proxy);
                    case "equals" -> proxy == args[0];
                    default -> throw new UnsupportedOperationException("Unexpected method: " + method.getName());
                }
        );
    }

    private static MovieRatingRepository createRatingRepoProxy(List<MovieRating> ratings, AtomicInteger counter) {
        return (MovieRatingRepository) Proxy.newProxyInstance(
                MovieRatingRepository.class.getClassLoader(),
                new Class<?>[]{MovieRatingRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "findAllByMovieIdAndUserIdIn" -> {
                        counter.incrementAndGet();
                        Long movieId = (Long) args[0];
                        @SuppressWarnings("unchecked")
                        List<Long> users = (List<Long>) args[1];
                        yield ratings.stream()
                                .filter(r -> movieId.equals(r.getMovieId()) && users.contains(r.getUserId()))
                                .toList();
                    }
                    case "toString" -> "FakeMovieRatingRepository";
                    case "hashCode" -> System.identityHashCode(proxy);
                    case "equals" -> proxy == args[0];
                    default -> {
                        counter.incrementAndGet();
                        throw new UnsupportedOperationException("Unexpected rating interaction: " + method.getName());
                    }
                }
        );
    }

    private static class FakeMovies extends MovieServiceClient {
        final Set<Long> existingMovies = new java.util.HashSet<>();

        FakeMovies() {
            super(new RestTemplate(), "http://localhost:8082");
        }

        @Override
        public boolean movieExists(Long movieId) {
            return existingMovies.contains(movieId);
        }
    }

    private static class FakeDirectory extends ReviewDirectoryClient {
        final Map<Long, Reviewer> reviewers = new HashMap<>();
        final Set<String> verifiedBuyers = new java.util.HashSet<>();

        FakeDirectory() {
            super(new RestTemplate(), "http://localhost:8081", "http://localhost:3000", "secret");
        }

        @Override
        public Map<Long, Reviewer> findReviewers(List<Long> userIds) {
            Map<Long, Reviewer> out = new HashMap<>();
            for (Long id : userIds) {
                if (reviewers.containsKey(id)) {
                    out.put(id, reviewers.get(id));
                }
            }
            return out;
        }

        @Override
        public Set<String> findVerifiedBuyers(Long movieId, Set<String> identifiers) {
            return identifiers.stream().filter(verifiedBuyers::contains).collect(java.util.stream.Collectors.toSet());
        }
    }

    private static class FakeModeration extends ReviewModerationClient {
        final AtomicInteger callCount = new AtomicInteger();
        Decision nextDecision = Decision.pending();

        FakeModeration() {
            super(new RestTemplate(), "http://localhost:8000", "secret");
        }

        @Override
        public Decision evaluate(Long movieId, String comment) {
            callCount.incrementAndGet();
            return nextDecision;
        }
    }
}
