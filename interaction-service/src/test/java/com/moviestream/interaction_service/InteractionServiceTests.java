package com.moviestream.interaction_service;

import com.moviestream.interaction_service.config.InternalSecretFilter;
import com.moviestream.interaction_service.controller.InternalRatingController;
import com.moviestream.interaction_service.controller.InternalUserProfileController;
import com.moviestream.interaction_service.controller.MovieRatingController;
import com.moviestream.interaction_service.controller.UserMovieController;
import com.moviestream.interaction_service.dto.MovieDTO;
import com.moviestream.interaction_service.dto.RatingRequestDTO;
import com.moviestream.interaction_service.dto.RatingResponseDTO;
import com.moviestream.interaction_service.entity.MovieFavorite;
import com.moviestream.interaction_service.entity.MovieRating;
import com.moviestream.interaction_service.entity.WatchHistory;
import com.moviestream.interaction_service.entity.WatchList;
import com.moviestream.interaction_service.repository.MovieFavoriteRepository;
import com.moviestream.interaction_service.repository.MovieRatingRepository;
import com.moviestream.interaction_service.repository.WatchHistoryRepository;
import com.moviestream.interaction_service.repository.WatchlistRepository;
import com.moviestream.interaction_service.service.JwtService;
import com.moviestream.interaction_service.service.MovieRatingService;
import com.moviestream.interaction_service.service.MovieServiceClient;
import com.moviestream.interaction_service.service.UserMovieService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestTemplate;

import java.lang.reflect.Proxy;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.*;

class InteractionServiceTests {

    private Map<Long, MovieRating> ratingStore;
    private Map<Long, WatchList> watchlistStore;
    private Map<Long, MovieFavorite> favoriteStore;
    private Map<Long, WatchHistory> historyStore;

    private MovieRatingRepository ratingRepository;
    private WatchlistRepository watchlistRepository;
    private MovieFavoriteRepository favoriteRepository;
    private WatchHistoryRepository historyRepository;

    private FakeMovieServiceClient movieServiceClient;
    private MovieRatingService ratingService;
    private UserMovieService userMovieService;
    private JwtService jwtService;

    private MovieRatingController ratingController;
    private UserMovieController userMovieController;

    private static final String TEST_SECRET = "01234567890123456789012345678901";

    @BeforeEach
    void setUp() {
        ratingStore = new ConcurrentHashMap<>();
        watchlistStore = new ConcurrentHashMap<>();
        favoriteStore = new ConcurrentHashMap<>();
        historyStore = new ConcurrentHashMap<>();

        ratingRepository = createRatingRepoProxy(ratingStore);
        watchlistRepository = createWatchlistRepoProxy(watchlistStore);
        favoriteRepository = createFavoriteRepoProxy(favoriteStore);
        historyRepository = createHistoryRepoProxy(historyStore);

        movieServiceClient = new FakeMovieServiceClient();
        ratingService = new MovieRatingService(ratingRepository, movieServiceClient);
        userMovieService = new UserMovieService(watchlistRepository, historyRepository, favoriteRepository);
        jwtService = new JwtService(TEST_SECRET);

        ratingController = new MovieRatingController(ratingService, jwtService);
        userMovieController = new UserMovieController(userMovieService, movieServiceClient, jwtService);
    }

    // Kiem thu chuc nang danh gia phim

    @Test
    @DisplayName("Chấm điểm phim thành công (Điểm 1-10) và tính đúng điểm trung bình")
    void testRateMovieValidScore() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("X-User-Id", "10");

        RatingRequestDTO dto = new RatingRequestDTO();
        dto.setScore(9);

        ResponseEntity<RatingResponseDTO> response = ratingController.rateMovie(100L, dto, request, createAuth("user@test.com"));
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertNotNull(response.getBody());
        assertEquals(100L, response.getBody().movieId());
        assertEquals(9.0, response.getBody().averageScore());
        assertEquals(1L, response.getBody().ratingCount());
        assertEquals(9, response.getBody().myScore());
    }

    @Test
    @DisplayName("Chấm điểm phim thất bại khi điểm ngoài phạm vi (score < 1 hoặc > 10)")
    void testRateMovieInvalidScore() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("X-User-Id", "10");

        RatingRequestDTO invalidLow = new RatingRequestDTO();
        invalidLow.setScore(0);
        assertThrows(IllegalArgumentException.class, () ->
                ratingController.rateMovie(100L, invalidLow, request, createAuth("user@test.com")));

        RatingRequestDTO invalidHigh = new RatingRequestDTO();
        invalidHigh.setScore(11);
        assertThrows(IllegalArgumentException.class, () ->
                ratingController.rateMovie(100L, invalidHigh, request, createAuth("user@test.com")));
    }

    @Test
    @DisplayName("Cập nhật lại điểm đánh giá khi người dùng đã đánh giá phim trước đó")
    void testRateMovieUpdateExisting() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("X-User-Id", "10");

        RatingRequestDTO firstRate = new RatingRequestDTO();
        firstRate.setScore(7);
        ratingController.rateMovie(100L, firstRate, request, createAuth("user@test.com"));

        RatingRequestDTO secondRate = new RatingRequestDTO();
        secondRate.setScore(10);
        ResponseEntity<RatingResponseDTO> response = ratingController.rateMovie(100L, secondRate, request, createAuth("user@test.com"));

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(10.0, response.getBody().averageScore());
        assertEquals(1L, response.getBody().ratingCount()); // Khong tao ban ghi trung
        assertEquals(10, response.getBody().myScore());
    }

    @Test
    @DisplayName("Xóa đánh giá phim (DELETE /api/v1/ratings/movie/{movieId})")
    void testDeleteRating() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("X-User-Id", "10");

        RatingRequestDTO rate = new RatingRequestDTO();
        rate.setScore(8);
        ratingController.rateMovie(100L, rate, request, createAuth("user@test.com"));

        ResponseEntity<?> delResponse = ratingController.deleteRating(100L, request, createAuth("user@test.com"));
        assertEquals(HttpStatus.OK, delResponse.getStatusCode());

        ResponseEntity<RatingResponseDTO> queryResponse = ratingController.getMovieRating(100L, request, createAuth("user@test.com"));
        assertEquals(0.0, queryResponse.getBody().averageScore());
        assertEquals(0L, queryResponse.getBody().ratingCount());
        assertNull(queryResponse.getBody().myScore());
    }

    // Kiem thu watchlist, yeu thich va lich su xem

    @Test
    @DisplayName("Quản lý Watchlist: Thêm, kiểm tra, truy vấn danh sách và xóa")
    void testWatchlistFlow() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("X-User-Id", "25");
        Authentication auth = createAuth("user25@test.com");

        // Them vao watchlist voi movieId dang Integer
        Map<String, Object> addReq = Map.of("movieId", 501);
        userMovieController.addToWatchlist(addReq, request, auth);

        ResponseEntity<Map<String, Boolean>> check = userMovieController.checkInWatchlist(501L, request, auth);
        assertTrue(check.getBody().get("inWatchlist"));

        // Lay danh sach watchlist co bo sung thong tin phim
        movieServiceClient.seedMovie(501L, "Avatar 2");
        ResponseEntity<List<MovieDTO>> list = userMovieController.getWatchlist(request, auth);
        assertEquals(1, list.getBody().size());
        assertEquals("Avatar 2", list.getBody().get(0).getTitle());

        Map<String, Object> removeReq = Map.of("movieId", 501L);
        userMovieController.removeFromWatchlist(removeReq, request, auth);
        ResponseEntity<Map<String, Boolean>> checkAfter = userMovieController.checkInWatchlist(501L, request, auth);
        assertFalse(checkAfter.getBody().get("inWatchlist"));
    }

    @Test
    @DisplayName("Quản lý Favorites: Thêm, kiểm tra và truy vấn danh sách yêu thích")
    void testFavoritesFlow() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("X-User-Id", "30");
        Authentication auth = createAuth("user30@test.com");

        Map<String, Object> addReq = Map.of("movieId", 601L);
        userMovieController.addToFavorites(addReq, request, auth);

        ResponseEntity<Map<String, Boolean>> check = userMovieController.checkInFavorites(601L, request, auth);
        assertTrue(check.getBody().get("inFavorites"));

        movieServiceClient.seedMovie(601L, "Titanic");
        ResponseEntity<List<MovieDTO>> list = userMovieController.getFavorites(request, auth);
        assertEquals(1, list.getBody().size());
        assertEquals("Titanic", list.getBody().get(0).getTitle());
    }

    @Test
    @DisplayName("Lịch sử xem (Watch History): Đánh dấu đã xem và kiểm tra")
    void testWatchHistoryFlow() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("X-User-Id", "35");
        Authentication auth = createAuth("user35@test.com");

        Map<String, Object> markReq = Map.of("movieId", 701L);
        userMovieController.markAsWatched(markReq, request, auth);

        ResponseEntity<Map<String, Boolean>> check = userMovieController.checkInWatchHistory(701L, request, auth);
        assertTrue(check.getBody().get("inWatchHistory"));

        movieServiceClient.seedMovie(701L, "Gladiator");
        ResponseEntity<List<MovieDTO>> list = userMovieController.getWatchHistory(request, auth);
        assertEquals(1, list.getBody().size());
        assertEquals("Gladiator", list.getBody().get(0).getTitle());
    }

    @Test
    @DisplayName("Thống kê số lượng ratings phục vụ API Composition")
    void testRatingsCountForAdminStats() {
        MockHttpServletRequest r1 = new MockHttpServletRequest();
        r1.addHeader("X-User-Id", "1");
        RatingRequestDTO s1 = new RatingRequestDTO();
        s1.setScore(8);
        ratingController.rateMovie(101L, s1, r1, createAuth("u1@test.com"));

        MockHttpServletRequest r2 = new MockHttpServletRequest();
        r2.addHeader("X-User-Id", "2");
        RatingRequestDTO s2 = new RatingRequestDTO();
        s2.setScore(9);
        ratingController.rateMovie(102L, s2, r2, createAuth("u2@test.com"));

        ResponseEntity<Map<String, Object>> response = ratingController.getRatingsCount();
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(2L, response.getBody().get("totalRatings"));
    }

    @Test
    @DisplayName("InternalRatingController: Cursor snapshot phân trang & ratings theo userId (R4.DB-1)")
    void testInternalRatingsSnapshotAndUserRatings() throws Exception {
        for (int i = 1; i <= 3; i++) {
            MovieRating r = new MovieRating();
            r.setUserId((long) (i == 3 ? 1 : i));
            r.setMovieId((long) (100 + i));
            r.setScore(7 + i);
            ratingRepository.save(r);
        }

        InternalRatingController internalController = new InternalRatingController(ratingRepository);

        ResponseEntity<Map<String, Object>> page1 = internalController.getRatingsSnapshot(0L, 2);
        assertEquals(HttpStatus.OK, page1.getStatusCode());
        assertEquals(true, page1.getBody().get("hasMore"));
        assertEquals(2L, ((Number) page1.getBody().get("nextAfterId")).longValue());
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> items1 = (List<Map<String, Object>>) page1.getBody().get("items");
        assertEquals(2, items1.size());

        ResponseEntity<Map<String, Object>> page2 = internalController.getRatingsSnapshot(2L, 2);
        assertEquals(false, page2.getBody().get("hasMore"));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> items2 = (List<Map<String, Object>>) page2.getBody().get("items");
        assertEquals(1, items2.size());
        assertEquals(103L, items2.get(0).get("movieId"));

        ResponseEntity<Map<String, Object>> user1 = internalController.getUserRatings(1L);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> u1Ratings = (List<Map<String, Object>>) user1.getBody().get("ratings");
        assertEquals(2, u1Ratings.size());

        InternalSecretFilter filter = new InternalSecretFilter("test-secret");
        MockHttpServletRequest badReq = new MockHttpServletRequest("GET", "/internal/ratings/snapshot");
        MockHttpServletResponse badRes = new MockHttpServletResponse();
        filter.doFilter(badReq, badRes, new MockFilterChain());
        assertEquals(403, badRes.getStatus());
    }

    @Test
    @DisplayName("[BUG-06] MovieServiceClient.movieExists trả false khi gặp 404 Not Found và trả true khi movie-service mất kết nối")
    void testMovieServiceClientMovieExistsHandles404AndNetworkFailure() {
        RestTemplate stubRestTemplate = new RestTemplate() {
            @Override
            public <T> T getForObject(String url, Class<T> responseType, Object... uriVariables) {
                if (url.endsWith("/999999")) {
                    throw HttpClientErrorException.create(
                            HttpStatus.NOT_FOUND,
                            "Not Found",
                            HttpHeaders.EMPTY,
                            new byte[0],
                            null
                    );
                }
                if (url.endsWith("/888888")) {
                    throw new ResourceAccessException("Connection refused: movie-service:8082");
                }
                MovieDTO dto = new MovieDTO();
                dto.setId(100L);
                dto.setTitle("Valid Movie");
                return responseType.cast(dto);
            }
        };

        MovieServiceClient realClient = new MovieServiceClient(stubRestTemplate, "http://localhost:8082");

        // Phim khong ton tai (404) thi tu choi luu danh gia
        assertFalse(realClient.movieExists(999999L));
        MovieRatingService strictRatingService = new MovieRatingService(ratingRepository, realClient);
        assertThrows(
                IllegalArgumentException.class,
                () -> strictRatingService.rateMovie(10L, 999999L, 8)
        );

        // Mat ket noi tam thoi thi fallback cho phep danh gia
        assertTrue(realClient.movieExists(888888L));

        // Phim ton tai hop le
        assertTrue(realClient.movieExists(100L));
    }

    @Test
    @DisplayName("GET /internal/users/{userId}/profile tổng hợp rating, favorite và watch-history thành tín hiệu Rocchio")
    @SuppressWarnings("unchecked")
    void testInternalUserInteractionProfileForRocchio() throws Exception {
        // Rating 9 -> like; Rating 2 -> dislike; Rating 5 -> watch (sau do duoc favorite nang len like)
        ratingService.rateMovie(7L, 101L, 9);
        ratingService.rateMovie(7L, 102L, 2);
        ratingService.rateMovie(7L, 103L, 5);
        userMovieService.addToFavorites(7L, 102L); // Khong duoc ghi de dislike tuong minh
        userMovieService.addToFavorites(7L, 103L); // Nang tu watch len like
        userMovieService.addToFavorites(7L, 104L); // Favorite thuan -> like
        userMovieService.markAsWatched(7L, 105L);  // Watch thuan -> watch

        InternalUserProfileController profileController =
                new InternalUserProfileController(ratingRepository, favoriteRepository, historyRepository);
        ResponseEntity<Map<String, Object>> res = profileController.getUserInteractionProfile(7L, 50);
        assertEquals(HttpStatus.OK, res.getStatusCode());
        assertNotNull(res.getBody());
        assertEquals(7L, res.getBody().get("userId"));

        List<Map<String, Object>> items = (List<Map<String, Object>>) res.getBody().get("items");
        assertEquals(5, items.size());
        Map<Long, String> actionMap = new HashMap<>();
        for (Map<String, Object> item : items) {
            actionMap.put(((Number) item.get("movieId")).longValue(), (String) item.get("action"));
        }
        assertEquals("like", actionMap.get(101L));
        assertEquals("dislike", actionMap.get(102L));
        assertEquals("like", actionMap.get(103L));
        assertEquals("like", actionMap.get(104L));
        assertEquals("watch", actionMap.get(105L));

        // Kiem tra chan truy cap noi bo khi thieu X-Internal-Secret
        InternalSecretFilter filter = new InternalSecretFilter("test-secret");
        MockHttpServletRequest badReq = new MockHttpServletRequest("GET", "/internal/users/7/profile");
        MockHttpServletResponse badRes = new MockHttpServletResponse();
        filter.doFilter(badReq, badRes, new MockFilterChain());
        assertEquals(403, badRes.getStatus());
    }

    // Ham ho tro va gia lap repository

    private Authentication createAuth(String email) {
        return new UsernamePasswordAuthenticationToken(email, null, List.of());
    }

    private static class FakeMovieServiceClient extends MovieServiceClient {
        private final Map<Long, MovieDTO> movies = new ConcurrentHashMap<>();

        public FakeMovieServiceClient() {
            super(null, "http://localhost:8082");
        }

        public void seedMovie(Long id, String title) {
            MovieDTO dto = new MovieDTO();
            dto.setId(id);
            dto.setTitle(title);
            movies.put(id, dto);
        }

        @Override
        public MovieDTO getMovieById(Long movieId) {
            return movies.get(movieId);
        }

        @Override
        public List<MovieDTO> getMoviesByIds(List<Long> movieIds) {
            if (movieIds == null) return List.of();
            return movieIds.stream().map(movies::get).filter(Objects::nonNull).toList();
        }

        @Override
        public boolean movieExists(Long movieId) {
            return true;
        }
    }

    private void setEntityId(Object entity, Long id) {
        try {
            java.lang.reflect.Field field = entity.getClass().getDeclaredField("id");
            field.setAccessible(true);
            field.set(entity, id);
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    @SuppressWarnings("unchecked")
    private MovieRatingRepository createRatingRepoProxy(Map<Long, MovieRating> store) {
        AtomicLong idGen = new AtomicLong(1);
        return (MovieRatingRepository) Proxy.newProxyInstance(
                MovieRatingRepository.class.getClassLoader(),
                new Class<?>[]{MovieRatingRepository.class},
                (proxy, method, args) -> {
                    String name = method.getName();
                    if ("saveAndFlush".equals(name) || "save".equals(name)) {
                        MovieRating r = (MovieRating) args[0];
                        if (r.getId() == null) setEntityId(r, idGen.getAndIncrement());
                        store.put(r.getId(), r);
                        return r;
                    }
                    if ("findByUserIdAndMovieId".equals(name)) {
                        Long uid = (Long) args[0];
                        Long mid = (Long) args[1];
                        return store.values().stream()
                                .filter(r -> uid.equals(r.getUserId()) && mid.equals(r.getMovieId()))
                                .findFirst();
                    }
                    if ("findAverageScoreByMovieId".equals(name)) {
                        Long mid = (Long) args[0];
                        return store.values().stream()
                                .filter(r -> mid.equals(r.getMovieId()))
                                .mapToInt(MovieRating::getScore)
                                .average()
                                .orElse(0.0);
                    }
                    if ("countByMovieId".equals(name)) {
                        Long mid = (Long) args[0];
                        return store.values().stream().filter(r -> mid.equals(r.getMovieId())).count();
                    }
                    if ("count".equals(name)) {
                        return (long) store.size();
                    }
                    if ("findAllByUserId".equals(name)) {
                        Long uid = (Long) args[0];
                        return store.values().stream()
                                .filter(r -> uid.equals(r.getUserId()))
                                .toList();
                    }
                    if ("findSnapshotPage".equals(name)) {
                        Long afterId = (Long) args[0];
                        org.springframework.data.domain.Pageable pageable = (org.springframework.data.domain.Pageable) args[1];
                        return store.values().stream()
                                .filter(r -> r.getId() != null && r.getId() > afterId && r.getScore() != null)
                                .sorted(Comparator.comparing(MovieRating::getId))
                                .limit(pageable.getPageSize())
                                .toList();
                    }
                    if ("delete".equals(name)) {
                        MovieRating r = (MovieRating) args[0];
                        store.remove(r.getId());
                        return null;
                    }
                    if ("flush".equals(name)) {
                        return null;
                    }
                    return null;
                }
        );
    }

    @SuppressWarnings("unchecked")
    private WatchlistRepository createWatchlistRepoProxy(Map<Long, WatchList> store) {
        AtomicLong idGen = new AtomicLong(1);
        return (WatchlistRepository) Proxy.newProxyInstance(
                WatchlistRepository.class.getClassLoader(),
                new Class<?>[]{WatchlistRepository.class},
                (proxy, method, args) -> {
                    String name = method.getName();
                    if ("save".equals(name)) {
                        WatchList w = (WatchList) args[0];
                        if (w.getId() == null) setEntityId(w, idGen.getAndIncrement());
                        store.put(w.getId(), w);
                        return w;
                    }
                    if ("findByUserIdAndMovieId".equals(name)) {
                        Long uid = (Long) args[0];
                        Long mid = (Long) args[1];
                        return store.values().stream()
                                .filter(w -> uid.equals(w.getUserId()) && mid.equals(w.getMovieId()))
                                .findFirst();
                    }
                    if ("deleteByUserIdAndMovieId".equals(name)) {
                        Long uid = (Long) args[0];
                        Long mid = (Long) args[1];
                        store.values().removeIf(w -> uid.equals(w.getUserId()) && mid.equals(w.getMovieId()));
                        return null;
                    }
                    if ("findByUserIdOrderByAddedAtDesc".equals(name)) {
                        Long uid = (Long) args[0];
                        return store.values().stream().filter(w -> uid.equals(w.getUserId())).toList();
                    }
                    return null;
                }
        );
    }

    @SuppressWarnings("unchecked")
    private MovieFavoriteRepository createFavoriteRepoProxy(Map<Long, MovieFavorite> store) {
        AtomicLong idGen = new AtomicLong(1);
        return (MovieFavoriteRepository) Proxy.newProxyInstance(
                MovieFavoriteRepository.class.getClassLoader(),
                new Class<?>[]{MovieFavoriteRepository.class},
                (proxy, method, args) -> {
                    String name = method.getName();
                    if ("save".equals(name)) {
                        MovieFavorite f = (MovieFavorite) args[0];
                        if (f.getId() == null) setEntityId(f, idGen.getAndIncrement());
                        store.put(f.getId(), f);
                        return f;
                    }
                    if ("findByUserIdAndMovieId".equals(name)) {
                        Long uid = (Long) args[0];
                        Long mid = (Long) args[1];
                        return store.values().stream()
                                .filter(f -> uid.equals(f.getUserId()) && mid.equals(f.getMovieId()))
                                .findFirst();
                    }
                    if ("deleteByUserIdAndMovieId".equals(name)) {
                        Long uid = (Long) args[0];
                        Long mid = (Long) args[1];
                        store.values().removeIf(f -> uid.equals(f.getUserId()) && mid.equals(f.getMovieId()));
                        return null;
                    }
                    if ("findByUserIdOrderByAddedAtDesc".equals(name)) {
                        Long uid = (Long) args[0];
                        return store.values().stream().filter(f -> uid.equals(f.getUserId())).toList();
                    }
                    return null;
                }
        );
    }

    @SuppressWarnings("unchecked")
    private WatchHistoryRepository createHistoryRepoProxy(Map<Long, WatchHistory> store) {
        AtomicLong idGen = new AtomicLong(1);
        return (WatchHistoryRepository) Proxy.newProxyInstance(
                WatchHistoryRepository.class.getClassLoader(),
                new Class<?>[]{WatchHistoryRepository.class},
                (proxy, method, args) -> {
                    String name = method.getName();
                    if ("save".equals(name)) {
                        WatchHistory h = (WatchHistory) args[0];
                        if (h.getId() == null) setEntityId(h, idGen.getAndIncrement());
                        store.put(h.getId(), h);
                        return h;
                    }
                    if ("findByUserIdAndMovieId".equals(name)) {
                        Long uid = (Long) args[0];
                        Long mid = (Long) args[1];
                        return store.values().stream()
                                .filter(h -> uid.equals(h.getUserId()) && mid.equals(h.getMovieId()))
                                .findFirst();
                    }
                    if ("deleteByUserIdAndMovieId".equals(name)) {
                        Long uid = (Long) args[0];
                        Long mid = (Long) args[1];
                        store.values().removeIf(h -> uid.equals(h.getUserId()) && mid.equals(h.getMovieId()));
                        return null;
                    }
                    if ("findByUserIdOrderByWatchedAtDesc".equals(name)) {
                        Long uid = (Long) args[0];
                        return store.values().stream().filter(h -> uid.equals(h.getUserId())).toList();
                    }
                    return null;
                }
        );
    }
}
