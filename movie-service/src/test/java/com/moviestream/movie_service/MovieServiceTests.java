package com.moviestream.movie_service;

import com.moviestream.movie_service.service.ReleaseCalendar;
import com.moviestream.movie_service.controller.AdminMovieController;
import com.moviestream.movie_service.controller.CollaborativeFilteringController;
import com.moviestream.movie_service.controller.MovieController;
import com.moviestream.movie_service.controller.RecommendationController;
import com.moviestream.movie_service.dto.ChatHistoryItemDTO;
import com.moviestream.movie_service.dto.CollaborativeRecommendationDTO;
import com.moviestream.movie_service.dto.CollaborativeResponseDTO;
import com.moviestream.movie_service.dto.MovieDTO;
import com.moviestream.movie_service.dto.RecommendationRequestDTO;
import com.moviestream.movie_service.entity.Movie;
import com.moviestream.movie_service.repository.MovieRepository;
import com.moviestream.movie_service.repository.MovieSpecification;
import com.moviestream.movie_service.service.JwtService;
import com.moviestream.movie_service.service.MovieService;
import com.moviestream.movie_service.service.impl.MovieServiceImpl;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Expression;
import jakarta.persistence.criteria.Path;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.lang.reflect.Proxy;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Function;

import static org.junit.jupiter.api.Assertions.*;

class MovieServiceTests {

    @Test
    void scheduleRespectsDatesAndMissingMetadata() {
        var today = ReleaseCalendar.today();
        assertEquals("upcoming", ReleaseCalendar.status(today.plusDays(1), "released"));
        assertEquals("released", ReleaseCalendar.status(today, "upcoming"));
        assertEquals("released", ReleaseCalendar.status(today.minusDays(1), "upcoming"));
        assertEquals("upcoming", ReleaseCalendar.status(null, "upcoming"));
        assertEquals("hidden", ReleaseCalendar.status(today, "hidden"));
    }

    @Test
    void upcomingCacheUsesAllAndSkipsMoviesReleasedSinceCacheFill() throws Exception {
        var annotation = MovieServiceImpl.class.getMethod("getUpcomingMovies")
                .getAnnotation(org.springframework.cache.annotation.Cacheable.class);
        assertEquals("'all'", annotation.key());

        Movie premiere = createMovie(701L, "Premiere", "Drama", 0.0, 0.0, "upcoming");
        premiere.setReleaseDate(ReleaseCalendar.today());
        Movie future = createMovie(702L, "Later", "Drama", 0.0, 0.0, "upcoming");
        future.setReleaseDate(ReleaseCalendar.today().plusDays(1));
        var cached = List.of(MovieDTO.fromEntity(premiere), MovieDTO.fromEntity(future));
        var service = new MovieServiceImpl(movieRepository) {
            @Override
            public List<MovieDTO> getUpcomingMovies() { return cached; }
        };
        var response = new MovieController(service, movieRepository).getUpcoming();
        assertEquals(List.of(702L), response.getBody().stream().map(MovieDTO::getId).toList());
    }

    @Test
    void similarUsesPopularOnlyWhenGenreHasNoOtherVisibleMovieAndServiceFails() {
        movieStore.put(1L, createMovie(1L, "Source", "Mystery", 8.0, 100.0, "released"));
        movieStore.put(2L, createMovie(2L, "Hidden", "Mystery", 8.0, 99.0, "hidden"));
        movieStore.put(3L, createMovie(3L, "Popular", "Drama", 8.0, 98.0, "released"));

        var empty = rankedController(List.of()).getSimilarMovies(1L, 12);
        assertEquals(List.of(), empty.getBody());

        var offline = new RestTemplate() {
            @Override
            public <T> ResponseEntity<T> getForEntity(String url, Class<T> type, Object... params) {
                throw new ResourceAccessException("offline");
            }
        };
        var controller = new RecommendationController(movieRepository, jwtService, offline);
        var result = (List<?>) controller.getSimilarMovies(1L, 12).getBody();
        assertEquals(1, result.size());
        assertEquals(3L, ((Map<?, ?>) result.get(0)).get("id"));
    }

    private Map<Long, Movie> movieStore;
    private MovieRepository movieRepository;
    private MovieService movieService;
    private MovieController movieController;
    private RecommendationController recommendationController;
    private AdminMovieController adminMovieController;
    private JwtService jwtService;
    private List<Object> syncedPayloads;
    private AtomicBoolean failAiSync;
    private AtomicInteger findByIdCallCount;
    private AtomicInteger findAllByIdCallCount;

    private static final String TEST_SECRET = "01234567890123456789012345678901";

    @BeforeEach
    void setUp() {
        movieStore = new ConcurrentHashMap<>();
        syncedPayloads = new ArrayList<>();
        failAiSync = new AtomicBoolean(false);
        findByIdCallCount = new AtomicInteger(0);
        findAllByIdCallCount = new AtomicInteger(0);
        movieRepository = createProxyMovieRepository(movieStore);
        movieService = new MovieServiceImpl(movieRepository);
        movieController = new MovieController(movieService, movieRepository);
        jwtService = new JwtService(TEST_SECRET);

        RestTemplate stubRestTemplate = new RestTemplate() {
            @Override
            public <T> ResponseEntity<T> postForEntity(String url, Object request, Class<T> responseType, Object... uriVariables) {
                if (failAiSync.get()) {
                    throw new RestClientException("Simulated AI Core offline");
                }
                if (request instanceof HttpEntity<?> httpEntity) {
                    syncedPayloads.add(httpEntity.getBody());
                } else {
                    syncedPayloads.add(request);
                }
                @SuppressWarnings("unchecked")
                T body = (T) Map.of("status", "success", "added_count", 1);
                return ResponseEntity.ok(body);
            }
        };

        recommendationController = new RecommendationController(movieRepository, jwtService, stubRestTemplate);
        adminMovieController = new AdminMovieController(movieRepository, recommendationController);
    }

    @Test
    @DisplayName("Lấy chi tiết phim theo ID (GET /api/v1/movies/{id})")
    void testGetMovieDetail() {
        Movie movie = createMovie(1L, "Inception", "Sci-Fi Action", 8.8, 100.0, "released");
        movieStore.put(1L, movie);

        ResponseEntity<MovieDTO> response = movieController.getMovieDetail(1L);
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertNotNull(response.getBody());
        assertEquals(1L, response.getBody().getId());
        assertEquals("Inception", response.getBody().getTitle());
        assertEquals(8.8, response.getBody().getVoteAverage());
    }

    @Test
    @DisplayName("Lấy Top 10 phim thịnh hành (GET /api/v1/movies/top10)")
    void testGetTop10Movies() {
        for (long i = 1; i <= 15; i++) {
            Movie m = createMovie(i, "Movie " + i, "Action", 7.0 + (i * 0.1), i * 10.0, "released");
            movieStore.put(i, m);
        }

        ResponseEntity<List<MovieDTO>> response = movieController.getTop10();
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertNotNull(response.getBody());
        assertEquals(10, response.getBody().size());
        assertEquals(150.0, response.getBody().get(0).getPopularity());
    }

    @Test
    @DisplayName("Lấy danh sách phim sắp chiếu (GET /api/v1/movies/upcoming)")
    void testGetUpcomingMovies() {
        Movie m1 = createMovie(1L, "Now Playing Movie", "Drama", 7.5, 50.0, "released");
        Movie m2 = createMovie(2L, "Upcoming Movie", "Action", 8.0, 70.0, "upcoming");
        m2.setReleaseDate(ReleaseCalendar.today().plusDays(1));
        movieStore.put(1L, m1);
        movieStore.put(2L, m2);

        ResponseEntity<List<MovieDTO>> response = movieController.getUpcoming();
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertNotNull(response.getBody());
        assertEquals(1, response.getBody().size());
        assertEquals("Upcoming Movie", response.getBody().get(0).getTitle());
    }

    @Test
    @DisplayName("Lấy danh sách phim theo mảng IDs (POST /api/v1/movies/batch) - Chống N+1 query")
    void testGetMoviesBatch() {
        Movie m1 = createMovie(101L, "Interstellar", "Sci-Fi", 8.6, 95.0, "released");
        Movie m2 = createMovie(102L, "Dunkirk", "War", 7.9, 80.0, "released");
        Movie m3 = createMovie(103L, "Oppenheimer", "Biography", 8.9, 110.0, "released");
        movieStore.put(101L, m1);
        movieStore.put(102L, m2);
        movieStore.put(103L, m3);

        ResponseEntity<List<MovieDTO>> response = movieController.getMoviesByIds(List.of(101L, 103L));
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertNotNull(response.getBody());
        assertEquals(2, response.getBody().size());
        List<String> titles = response.getBody().stream().map(MovieDTO::getTitle).toList();
        assertTrue(titles.contains("Interstellar"));
        assertTrue(titles.contains("Oppenheimer"));
        assertFalse(titles.contains("Dunkirk"));
    }

    @Test
    @DisplayName("Thống kê phim phục vụ API Composition (GET /api/v1/movies/stats/summary)")
    void testGetMovieStatsSummary() {
        Movie m1 = createMovie(1L, "Movie 1", "Action", 7.0, 10.0, "released");
        Movie m2 = createMovie(2L, "Movie 2", "Comedy", 6.5, 20.0, "released");
        movieStore.put(1L, m1);
        movieStore.put(2L, m2);

        ResponseEntity<Map<String, Object>> response = movieController.getMovieStats();
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertNotNull(response.getBody());
        assertEquals(2L, response.getBody().get("totalMovies"));
        assertTrue(response.getBody().containsKey("recentMovies"));
    }

    // Kiem thu CRUD phim cho admin

    @Test
    @DisplayName("Admin tạo phim mới thành công (POST /api/v1/admin/movies)")
    void testAdminCreateMovie() {
        MovieDTO request = new MovieDTO();
        request.setId(200L);
        request.setTitle("Avatar 3");
        request.setDirector("James Cameron");
        request.setGenresText("Sci-Fi Adventure");
        request.setPopularity(99.0);
        request.setVoteAverage(8.5);

        ResponseEntity<MovieDTO> response = adminMovieController.createMovie(request);
        assertEquals(HttpStatus.CREATED, response.getStatusCode());
        assertNotNull(response.getBody());
        assertEquals(200L, response.getBody().getId());
        assertEquals("Avatar 3", response.getBody().getTitle());
        assertTrue(movieStore.containsKey(200L));
    }

    @Test
    @DisplayName("Đổi tiêu đề giữ nguyên trạng thái phim chưa có ngày phát hành")
    void updateTitleKeepsReleaseStatus() {
        Movie movie = createMovie(301L, "Old title", "Drama", 0.0, 0.0, "upcoming");
        movie.setReleaseDate(null);
        movieStore.put(301L, movie);
        MovieDTO request = new MovieDTO();
        request.setTitle("New title");
        MovieDTO result = adminMovieController.updateMovie(301L, request).getBody();
        assertEquals("New title", result.getTitle());
        assertEquals("upcoming", result.getStatus());
        assertEquals("upcoming", movieStore.get(301L).getStatus());
    }

    @Test
    @DisplayName("Admin cập nhật thông tin phim (PUT /api/v1/admin/movies/{id})")
    void testAdminUpdateMovie() {
        Movie movie = createMovie(300L, "Old Title", "Action", 7.0, 10.0, "released");
        movieStore.put(300L, movie);

        MovieDTO updateRequest = new MovieDTO();
        updateRequest.setTitle("New Updated Title");
        updateRequest.setVoteAverage(8.0);

        ResponseEntity<MovieDTO> response = adminMovieController.updateMovie(300L, updateRequest);
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertNotNull(response.getBody());
        assertEquals("New Updated Title", response.getBody().getTitle());
        assertEquals(8.0, response.getBody().getVoteAverage());
    }

    @Test
    @DisplayName("Admin xóa phim thành công và xử lý khi không tìm thấy phim")
    void testAdminDeleteMovie() {
        Movie movie = createMovie(400L, "To Delete", "Drama", 6.0, 5.0, "released");
        movieStore.put(400L, movie);

        ResponseEntity<?> response = adminMovieController.deleteMovie(400L);
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertFalse(movieStore.containsKey(400L));

        ResponseEntity<?> notFoundResponse = adminMovieController.deleteMovie(400L);
        assertEquals(HttpStatus.NOT_FOUND, notFoundResponse.getStatusCode());
    }

    @Test
    @DisplayName("[BUG-03] toAiSyncPayload bao gồm đầy đủ backdrop_path và runtime")
    void testToAiSyncPayloadIncludesBackdropAndRuntime() {
        Movie movie = createMovie(550L, "Fight Club", "Drama Thriller", 8.4, 92.5, "released");
        movie.setOriginalTitle("Fight Club Original");
        movie.setBackdropPath("/fight_club_backdrop.jpg");
        movie.setPosterPath("/fight_club_poster.jpg");
        movie.setRuntime(139);

        Map<String, Object> payload = recommendationController.toAiSyncPayload(movie);
        assertEquals(550L, payload.get("id"));
        assertEquals("Fight Club", payload.get("title"));
        assertEquals("Fight Club Original", payload.get("original_title"));
        assertEquals("/fight_club_backdrop.jpg", payload.get("backdrop_path"));
        assertEquals(139, payload.get("runtime"));

        Movie movieWithNulls = createMovie(551L, "Untitled", "Drama", 7.0, 10.0, "upcoming");
        movieWithNulls.setBackdropPath(null);
        movieWithNulls.setRuntime(null);
        Map<String, Object> fallbackPayload = recommendationController.toAiSyncPayload(movieWithNulls);
        assertEquals("", fallbackPayload.get("backdrop_path"));
        assertEquals(0, fallbackPayload.get("runtime"));
    }

    @Test
    @DisplayName("[BUG-02] Admin tạo phim trống TMDB ID tự sinh ID hợp lệ và tự động sync sang AI an toàn")
    @SuppressWarnings("unchecked")
    void testAdminCreateMovieAutoGeneratesIdAndSyncsSafely() {
        movieStore.put(500L, createMovie(500L, "Existing Movie", "Action", 7.5, 45.0, "released"));
        syncedPayloads.clear();

        MovieDTO requestWithoutId = new MovieDTO();
        requestWithoutId.setId(null);
        requestWithoutId.setTitle("Admin Custom Movie");
        requestWithoutId.setGenresText("Sci-Fi Action");
        requestWithoutId.setBackdropPath("/custom_bg.jpg");
        requestWithoutId.setRuntime(128);
        requestWithoutId.setStatus("upcoming");

        ResponseEntity<MovieDTO> response = adminMovieController.createMovie(requestWithoutId);
        assertEquals(HttpStatus.CREATED, response.getStatusCode());
        assertNotNull(response.getBody());
        assertNotNull(response.getBody().getId());
        assertEquals(501L, response.getBody().getId());
        assertTrue(movieStore.containsKey(501L));

        assertEquals(1, syncedPayloads.size());
        List<Map<String, Object>> batch = (List<Map<String, Object>>) syncedPayloads.get(0);
        assertEquals(1, batch.size());
        assertEquals(501L, batch.get(0).get("id"));
        assertEquals("/custom_bg.jpg", batch.get(0).get("backdrop_path"));
        assertEquals(128, batch.get(0).get("runtime"));

        // Khi AI Service tat, thao tac luu MySQL cua admin van thanh cong
        failAiSync.set(true);
        MovieDTO secondRequest = new MovieDTO();
        secondRequest.setTitle("Offline AI Resilient Movie");
        ResponseEntity<MovieDTO> resilientRes = adminMovieController.createMovie(secondRequest);
        assertEquals(HttpStatus.CREATED, resilientRes.getStatusCode());
        assertEquals(502L, resilientRes.getBody().getId());
    }

    @Test
    @DisplayName("[BUG-06] GET /api/v1/movies/{id} trả về 404 Not Found khi không tìm thấy phim")
    void testGetMovieDetailNotFoundReturns404() {
        ResponseStatusException ex = assertThrows(
                ResponseStatusException.class,
                () -> movieController.getMovieDetail(999999L)
        );
        assertEquals(HttpStatus.NOT_FOUND, ex.getStatusCode());
    }

    @Test
    @DisplayName("[BUG-02] CollaborativeFilteringController: chịu lỗi khi recommend-service tắt & enrich batch chống N+1")
    @SuppressWarnings("unchecked")
    void testCollaborativeFilteringGracefulFallbackAndBatchEnrichment() {
        movieStore.put(10L, createMovie(10L, "The Matrix", "Action Science Fiction", 8.7, 98.0, "released"));
        movieStore.put(20L, createMovie(20L, "Blade Runner 2049", "Science Fiction Drama", 8.0, 85.0, "released"));

        AtomicBoolean cfOffline = new AtomicBoolean(false);
        RestTemplate cfRestTemplate = new RestTemplate() {
            @Override
            public <T> ResponseEntity<T> postForEntity(String url, Object request, Class<T> responseType, Object... uriVariables) {
                if (cfOffline.get()) {
                    throw new ResourceAccessException("Connection refused: recommend-service:8001");
                }
                CollaborativeResponseDTO dto = new CollaborativeResponseDTO(
                        "item-based-collaborative-filtering",
                        7L,
                        List.of(
                                new CollaborativeRecommendationDTO(20L, 9.2, 4),
                                new CollaborativeRecommendationDTO(10L, 8.8, 3)
                        )
                );
                return ResponseEntity.ok((T) dto);
            }
        };

        CollaborativeFilteringController cfController =
                new CollaborativeFilteringController(movieRepository, jwtService, cfRestTemplate);

        MockHttpServletRequest servletReq = new MockHttpServletRequest();
        servletReq.addHeader("X-User-Id", "7");

        // Luong thanh cong: chi goi findAllById theo batch va giu thu tu predictedScore
        findByIdCallCount.set(0);
        findAllByIdCallCount.set(0);
        ResponseEntity<?> okRes = cfController.getRecommendations(servletReq, null, 10);
        assertEquals(HttpStatus.OK, okRes.getStatusCode());
        assertEquals(0, findByIdCallCount.get(), "Không được gọi findById trong vòng lặp (N+1)");
        assertEquals(1, findAllByIdCallCount.get(), "Phải gom truy vấn bằng 1 lệnh findAllById");

        Map<String, Object> okBody = (Map<String, Object>) okRes.getBody();
        List<Map<String, Object>> recs = (List<Map<String, Object>>) okBody.get("recommendations");
        assertEquals(2, recs.size());
        assertEquals(20L, ((MovieDTO) recs.get(0).get("movie")).getId());
        assertEquals(9.2, recs.get(0).get("predictedScore"));
        assertEquals(10L, ((MovieDTO) recs.get(1).get("movie")).getId());

        // Khi recommend-service tat, tra ve 200 OK kem danh sach rong
        cfOffline.set(true);
        ResponseEntity<?> fallbackRes = cfController.getRecommendations(servletReq, null, 10);
        assertEquals(HttpStatus.OK, fallbackRes.getStatusCode());
        Map<String, Object> fbBody = (Map<String, Object>) fallbackRes.getBody();
        assertEquals(7L, fbBody.get("userId"));
        assertTrue(((List<?>) fbBody.get("recommendations")).isEmpty());
    }

    private RecommendationController rankedController(List<?> candidates) {
        RestTemplate upstream = new RestTemplate() {
            @Override
            public <T> ResponseEntity<T> getForEntity(String url, Class<T> type, Object... args) {
                return ResponseEntity.ok(type.cast(Map.of("similar_movies", candidates,
                        "recommendations", candidates, "total_recommendations", candidates.size(),
                        "algorithm", "hybrid")));
            }

            @Override
            public <T> ResponseEntity<T> postForEntity(String url, Object request, Class<T> type, Object... args) {
                return ResponseEntity.ok(type.cast(Map.of("recommended_movies", candidates,
                        "ai_explanation", "Gợi ý phim")));
            }
        };
        return new RecommendationController(movieRepository, jwtService, upstream);
    }

    @Test
    void similarFiltersUnavailableFilmsAndKeepsRankedReserveInOneQuery() {
        movieStore.put(1L, createMovie(1L, "Source", "Drama", 8.0, 10.0, "released"));
        movieStore.put(2L, createMovie(2L, "Next", "Drama", 8.0, 10.0, "upcoming"));
        movieStore.put(3L, createMovie(3L, "First", "Drama", 8.0, 10.0, "released"));
        movieStore.put(4L, createMovie(4L, "Hidden", "Drama", 8.0, 10.0, "hidden"));
        var first = Map.of("id", 3, "final_ranking_score", 0.97, "vote_average", 7.1, "voteAverage", 6.5);
        var next = Map.of("id", "2");
        var ctrl = rankedController(List.of(Map.of("id", 1), Map.of("id", 90), first,
                Map.of("id", 4), first, Map.of("id", "bad"), next));
        var ranked = (List<?>) ctrl.getSimilarMovies(1L, 2).getBody();
        assertEquals(2, ranked.size());
        assertEquals(3, ((Map<?, ?>) ranked.get(0)).get("id"));
        assertEquals(0.97, ((Map<?, ?>) ranked.get(0)).get("final_ranking_score"));
        assertEquals(8.0, ((Map<?, ?>) ranked.get(0)).get("vote_average"));
        assertFalse(((Map<?, ?>) ranked.get(0)).containsKey("voteAverage"));
        assertEquals("2", ((Map<?, ?>) ranked.get(1)).get("id"));
        assertEquals("released", ((Map<?, ?>) ranked.get(1)).get("status"));
        assertEquals(1, findAllByIdCallCount.get());
        assertEquals(0, findByIdCallCount.get());
        assertEquals(List.of(), ctrl.getSimilarMovies(999L, 2).getBody());
    }

    @Test
    void hybridAndChatOnlyReturnFilmsWithDetailPages() {
        movieStore.put(2L, createMovie(2L, "Upcoming", "Drama", 8.0, 10.0, "Upcoming"));
        movieStore.put(3L, createMovie(3L, "Other", "Drama", 8.0, 10.0, "released"));
        var first = Map.of("id", 2);
        var other = Map.of("id", 3);
        var ctrl = rankedController(List.of(Map.of("id", 99), first, other));
        var hybrid = (Map<?, ?>) ctrl.getHybridRecommendations(null, null, 1, null).getBody();
        assertEquals(List.of(2), ((List<?>) hybrid.get("recommendations")).stream().map(o -> ((Map<?, ?>) o).get("id")).toList());
        assertEquals(1, hybrid.get("total_recommendations"));
        assertEquals("hybrid", hybrid.get("algorithm"));
        var chat = (Map<?, ?>) ctrl.processChat(new RecommendationRequestDTO("Phim", "", 3)).getBody();
        assertEquals(List.of(2, 3), ((List<?>) chat.get("recommended_movies")).stream().map(o -> ((Map<?, ?>) o).get("id")).toList());
        assertEquals("Gợi ý phim", chat.get("ai_explanation"));
        assertEquals(2, findAllByIdCallCount.get());
    }

    @Test
    @DisplayName("[BUG-05] getFallbackSimilarMovies xử lý tốt thể loại có dấu phẩy 'Action, Adventure' và 'Science Fiction'")
    @SuppressWarnings("unchecked")
    void testFallbackSimilarMoviesHandlesCommaAndMultiWordGenres() {
        Movie adminAction = createMovie(1001L, "Admin Action Film", "Action, Adventure", 8.0, 50.0, "released");
        Movie tmdbActionLow = createMovie(1002L, "TMDB Action Low Pop", "Action Thriller", 7.0, 20.0, "released");
        Movie tmdbActionHigh = createMovie(1003L, "TMDB Action High Pop", "Action Drama", 8.5, 120.0, "released");
        Movie scifiTarget = createMovie(1004L, "Sci-Fi Target", "Science Fiction Thriller", 8.3, 90.0, "released");
        Movie scifiMatch = createMovie(1005L, "Dune Part Two", "Adventure Science Fiction", 8.8, 150.0, "released");
        Movie scienceDoc = createMovie(1006L, "Science Documentary", "Science Documentary", 7.5, 200.0, "released");

        movieStore.put(1001L, adminAction);
        movieStore.put(1002L, tmdbActionLow);
        movieStore.put(1003L, tmdbActionHigh);
        movieStore.put(1004L, scifiTarget);
        movieStore.put(1005L, scifiMatch);
        movieStore.put(1006L, scienceDoc);

        RestTemplate offlineRecRest = new RestTemplate() {
            @Override
            public <T> ResponseEntity<T> getForEntity(String url, Class<T> responseType, Object... uriVariables) {
                throw new ResourceAccessException("recommend-service offline");
            }
        };
        RecommendationController recCtrl = new RecommendationController(movieRepository, jwtService, offlineRecRest);

        // The loai co dau phay van khop phim TMDB va xep popularity giam dan
        ResponseEntity<Object> resComma = recCtrl.getSimilarMovies(1001L, 5);
        assertEquals(HttpStatus.OK, resComma.getStatusCode());
        List<Map<String, Object>> listComma = (List<Map<String, Object>>) resComma.getBody();
        assertEquals(2, listComma.size());
        assertEquals(1003L, listComma.get(0).get("id"));
        assertEquals(1002L, listComma.get(1).get("id"));

        // The loai ghep Science Fiction duoc giu nguyen cum
        ResponseEntity<Object> resSciFi = recCtrl.getSimilarMovies(1004L, 5);
        List<Map<String, Object>> listSciFi = (List<Map<String, Object>>) resSciFi.getBody();
        assertEquals(1, listSciFi.size());
        assertEquals(1005L, listSciFi.get(0).get("id"));
    }

    @Test
    @DisplayName("Ưu tiên ngày phát hành, dùng trạng thái lưu sẵn khi thiếu ngày")
    void testReleaseDateTakesPrecedence() {
        LocalDate today = ReleaseCalendar.today();

        Movie validReleased = createMovie(1L, "Valid Released", "Action", 8.0, 90.0, "released");
        validReleased.setReleaseDate(today.minusDays(10));

        Movie upcomingNullDate = createMovie(2L, "Upcoming Null Date", "Action", 7.5, 80.0, "upcoming");
        upcomingNullDate.setReleaseDate(null);

        Movie upcomingPastDate = createMovie(3L, "Upcoming Past Date", "Action", 7.8, 85.0, "upcoming");
        upcomingPastDate.setReleaseDate(today.minusDays(5));

        Movie releasedFutureDate = createMovie(4L, "Released Future Date", "Action", 8.2, 95.0, "released");
        releasedFutureDate.setReleaseDate(today.plusDays(30));

        movieStore.put(1L, validReleased);
        movieStore.put(2L, upcomingNullDate);
        movieStore.put(3L, upcomingPastDate);
        movieStore.put(4L, releasedFutureDate);

        Movie premiere = createMovie(5L, "Premiere Today", "Action", 7.4, 75.0, "showing");
        premiere.setReleaseDate(today);
        movieStore.put(5L, premiere);
        Movie hidden = createMovie(6L, "Hidden", "Action", 7.4, 70.0, "hidden");
        hidden.setReleaseDate(today.minusDays(1));
        movieStore.put(6L, hidden);

        Page<MovieDTO> releasedPage = movieController.getAllMovies(null, null, "released", "popularity", "desc", 0, 18).getBody();
        assertNotNull(releasedPage);
        List<Long> releasedIds = releasedPage.getContent().stream().map(MovieDTO::getId).toList();
        assertEquals(List.of(1L, 3L, 5L), releasedIds);
        var legacy = movieController.getAllMovies(null, null, "showing", "popularity", "desc", 0, 18).getBody();
        assertEquals(releasedIds, legacy.getContent().stream().map(MovieDTO::getId).toList());

        Page<MovieDTO> upcomingPage = movieController.getAllMovies(null, null, "upcoming", "popularity", "desc", 0, 18).getBody();
        assertNotNull(upcomingPage);
        List<Long> upcomingIds = upcomingPage.getContent().stream().map(MovieDTO::getId).toList();
        assertTrue(upcomingIds.containsAll(List.of(2L, 4L)));
        assertEquals(2, upcomingIds.size());

        // Kiem tra getUpcomingMovies dong bo voi MovieSpecification upcoming
        List<MovieDTO> homeUpcoming = movieController.getUpcoming().getBody();
        assertNotNull(homeUpcoming);
        List<Long> homeUpcomingIds = homeUpcoming.stream().map(MovieDTO::getId).toList();
        assertTrue(homeUpcomingIds.containsAll(List.of(2L, 4L)));
        assertEquals(2, homeUpcomingIds.size());
    }

    @Test
    @DisplayName("Spring IoC khởi tạo thành công toàn bộ Controllers có overloaded constructors (@Autowired)")
    void testSpringContextInstantiatesAllControllers() {
        try (AnnotationConfigApplicationContext ctx = new AnnotationConfigApplicationContext()) {
            ctx.registerBean(MovieRepository.class, () -> movieRepository);
            ctx.registerBean(MovieService.class, () -> movieService);
            ctx.registerBean(JwtService.class, () -> jwtService);
            ctx.register(
                    MovieController.class,
                    RecommendationController.class,
                    AdminMovieController.class,
                    CollaborativeFilteringController.class
            );
            ctx.refresh();

            assertNotNull(ctx.getBean(MovieController.class));
            assertNotNull(ctx.getBean(RecommendationController.class));
            assertNotNull(ctx.getBean(AdminMovieController.class));
            assertNotNull(ctx.getBean(CollaborativeFilteringController.class));
        }
    }

    @Test
    @DisplayName("POST /api/v1/recommendation/chat chuyển tiếp đầy đủ chat_history và conversation_summary sang AI Service")
    @SuppressWarnings("unchecked")
    void testProcessChatForwardsChatHistoryAndSummary() {
        syncedPayloads.clear();

        RecommendationRequestDTO chatReq = new RecommendationRequestDTO("còn phim nào khác không?", "Hào hứng", 3);
        chatReq.setConversationSummary("Người dùng đang tìm phim hành động Mỹ.");
        chatReq.setChatHistory(List.of(
                new ChatHistoryItemDTO("user", "Tìm phim hành động Mỹ", List.of(), List.of()),
                new ChatHistoryItemDTO("assistant", "Gợi ý cho bạn", List.of(101L, 102L), List.of("John Wick", "Mad Max"))
        ));

        ResponseEntity<Object> res = recommendationController.processChat(chatReq);
        assertEquals(HttpStatus.OK, res.getStatusCode());
        assertEquals(1, syncedPayloads.size());

        Map<String, Object> forwarded = (Map<String, Object>) syncedPayloads.get(0);
        assertEquals("còn phim nào khác không?", forwarded.get("user_query"));
        assertEquals("Người dùng đang tìm phim hành động Mỹ.", forwarded.get("conversation_summary"));

        List<Map<String, Object>> forwardedHistory = (List<Map<String, Object>>) forwarded.get("chat_history");
        assertNotNull(forwardedHistory);
        assertEquals(2, forwardedHistory.size());
        assertEquals("assistant", forwardedHistory.get(1).get("role"));
        assertEquals(List.of(101L, 102L), forwardedHistory.get(1).get("recommended_movie_ids"));
        assertEquals(List.of("John Wick", "Mad Max"), forwardedHistory.get(1).get("recommended_movie_titles"));
    }

    @Test
    @DisplayName("POST /api/v1/recommendation/chat tự động nạp user_history và suy luận user_favorite_genres cho user đã đăng nhập")
    @SuppressWarnings("unchecked")
    void testProcessChatEnrichesAuthenticatedUserProfileForRocchio() {
        movieStore.put(101L, createMovie(101L, "Interstellar", "Science Fiction Drama", 8.7, 98.0, "released"));
        movieStore.put(102L, createMovie(102L, "Dune", "Science Fiction Adventure", 8.5, 95.0, "released"));
        movieStore.put(103L, createMovie(103L, "Bad Horror", "Horror", 4.0, 20.0, "released"));

        List<Map<String, Object>> capturedAiBodies = new ArrayList<>();
        AtomicBoolean interactionOffline = new AtomicBoolean(false);

        RestTemplate mockRest = new RestTemplate() {
            @Override
            public <T> ResponseEntity<T> exchange(String url, HttpMethod method, HttpEntity<?> requestEntity, Class<T> responseType, Object... uriVariables) {
                if (interactionOffline.get()) {
                    throw new ResourceAccessException("interaction-service offline");
                }
                assertTrue(url.contains("/internal/users/7/profile"));
                Map<String, Object> profileBody = Map.of(
                        "userId", 7L,
                        "items", List.of(
                                Map.of("movieId", 101L, "action", "like"),
                                Map.of("movieId", 102L, "action", "watch"),
                                Map.of("movieId", 103L, "action", "dislike")
                        )
                );
                return ResponseEntity.ok((T) profileBody);
            }

            @Override
            public <T> ResponseEntity<T> postForEntity(String url, Object request, Class<T> responseType, Object... uriVariables) {
                HttpEntity<?> entity = (HttpEntity<?>) request;
                capturedAiBodies.add((Map<String, Object>) entity.getBody());
                return ResponseEntity.ok((T) Map.of("status", "success", "personalized", true));
            }
        };

        RecommendationController recCtrl = new RecommendationController(movieRepository, jwtService, mockRest);
        MockHttpServletRequest httpReq = new MockHttpServletRequest();
        httpReq.addHeader("X-User-Id", "7");

        findAllByIdCallCount.set(0);
        RecommendationRequestDTO chatReq = new RecommendationRequestDTO("gợi ý phim hay cuối tuần", "Thư giãn", 3);
        ResponseEntity<Object> okRes = recCtrl.processChat(chatReq, httpReq, null);
        assertEquals(HttpStatus.OK, okRes.getStatusCode());
        assertEquals(1, findAllByIdCallCount.get(), "Phải suy luận thể loại yêu thích bằng 1 truy vấn batch findAllById");

        Map<String, Object> sent = capturedAiBodies.get(0);
        List<Map<String, Object>> userHistory = (List<Map<String, Object>>) sent.get("user_history");
        assertEquals(3, userHistory.size());

        List<String> favGenres = (List<String>) sent.get("user_favorite_genres");
        assertFalse(favGenres.isEmpty());
        assertEquals("Science Fiction", favGenres.get(0));
        assertFalse(favGenres.contains("Horror"), "Phim dislike không được cộng điểm vào thể loại yêu thích");

        // Khi interaction-service tat, chatbot van hoat dong binh thuong khong bi loi 500
        interactionOffline.set(true);
        ResponseEntity<Object> fallbackRes = recCtrl.processChat(chatReq, httpReq, null);
        assertEquals(HttpStatus.OK, fallbackRes.getStatusCode());
        List<Map<String, Object>> emptyHist = (List<Map<String, Object>>) capturedAiBodies.get(1).get("user_history");
        assertTrue(emptyHist.isEmpty());
    }

    @Test
    @DisplayName("Tìm kiếm thông minh & Gợi ý trực tiếp (/api/v1/movies/suggestions): khớp không dấu, thiếu dấu gạch, sai chính tả nhẹ, thể loại tiếng Việt và xếp hạng độ phù hợp")
    @SuppressWarnings("unchecked")
    void testSmartSearchAndLiveSuggestions() {
        Movie spider1 = createMovie(10L, "Spider-Man: No Way Home", "Action Adventure Science Fiction", 8.3, 180.0, "released");
        spider1.setDirector("Jon Watts");
        spider1.setTopCast("Tom Holland, Zendaya, Benedict Cumberbatch");

        Movie highPopMinorCast = createMovie(11L, "Random Mega Blockbuster", "Comedy", 7.0, 999.0, "released");
        highPopMinorCast.setTopCast("Some Actor, Spider Cameo");

        Movie interstellar = createMovie(12L, "Interstellar", "Adventure Drama Science Fiction", 8.7, 160.0, "released");
        interstellar.setDirector("Christopher Nolan");
        interstellar.setTopCast("Matthew McConaughey, Anne Hathaway");

        Movie horrorFilm = createMovie(13L, "The Conjuring", "Horror Mystery Thriller", 7.5, 110.0, "released");
        horrorFilm.setDirector("James Wan");

        movieStore.put(10L, spider1);
        movieStore.put(11L, highPopMinorCast);
        movieStore.put(12L, interstellar);
        movieStore.put(13L, horrorFilm);

        // 1. Go dinh chu khong dau gach "spiderman" hoac nhay tu "spider home" van tim ra Spider-Man va xep tren phim chi khop cast phu
        Map<String, Object> spiderSug = movieController.getSuggestions("spiderman", 6).getBody();
        assertNotNull(spiderSug);
        List<MovieDTO> spiderMovies = (List<MovieDTO>) spiderSug.get("movies");
        assertFalse(spiderMovies.isEmpty());
        assertEquals(10L, spiderMovies.get(0).getId());

        Page<MovieDTO> multiTokenPage = movieController.getAllMovies("spider home", null, null, "relevance", "desc", 0, 10).getBody();
        assertNotNull(multiTokenPage);
        assertEquals(1, multiTokenPage.getTotalElements());
        assertEquals(10L, multiTokenPage.getContent().get(0).getId());

        // 2. Go sai chinh ta nhe "interstelar" van goi y ra Interstellar
        Map<String, Object> typoSug = movieController.getSuggestions("interstelar", 6).getBody();
        assertNotNull(typoSug);
        List<MovieDTO> typoMovies = (List<MovieDTO>) typoSug.get("movies");
        assertEquals(1, typoMovies.size());
        assertEquals("Interstellar", typoMovies.get(0).getTitle());

        // 3. Go the loai tieng Viet "phim kinh dị" tra ve phim Horror kem chip the loai
        Map<String, Object> viGenreSug = movieController.getSuggestions("phim kinh dị", 6).getBody();
        assertNotNull(viGenreSug);
        List<MovieDTO> horrorMovies = (List<MovieDTO>) viGenreSug.get("movies");
        assertEquals(1, horrorMovies.size());
        assertEquals(13L, horrorMovies.get(0).getId());
        List<Map<String, String>> genres = (List<Map<String, String>>) viGenreSug.get("genres");
        assertFalse(genres.isEmpty());
        assertEquals("Horror", genres.get(0).get("key"));

        // 4. Go ten dao dien / dien vien "nolan" tra ve ca muc people (DIRECTOR) va danh sach phim cua Nolan
        Map<String, Object> personSug = movieController.getSuggestions("nolan", 6).getBody();
        assertNotNull(personSug);
        List<Map<String, Object>> people = (List<Map<String, Object>>) personSug.get("people");
        assertFalse(people.isEmpty());
        assertEquals("Christopher Nolan", people.get(0).get("name"));
        assertEquals("DIRECTOR", people.get(0).get("role"));

        // 5. Kiem tra khong phan biet chu thuong / chu HOA (ca tieng Anh IN HOA va tieng Viet co dau IN HOA)
        Movie upperEn = createMovie(14L, "AVATAR: THE WAY OF WATER", "Action Science Fiction", 7.7, 140.0, "released");
        upperEn.setDirector("JAMES CAMERON");
        upperEn.setTopCast("SAM WORTHINGTON, ZOE SALDANA");

        Movie upperVi = createMovie(15L, "ĐẤT RỪNG PHƯƠNG NAM", "Adventure Drama", 7.9, 130.0, "released");
        upperVi.setDirector("Nguyễn Quang Dũng");
        upperVi.setTopCast("Hồng Ánh, Tuấn Trần");

        movieStore.put(14L, upperEn);
        movieStore.put(15L, upperVi);

        // Nhap chu thuong tim ra phim ten IN HOA
        List<MovieDTO> lowerAvatar = (List<MovieDTO>) movieController.getSuggestions("avatar", 6).getBody().get("movies");
        assertFalse(lowerAvatar.isEmpty());
        assertEquals(14L, lowerAvatar.get(0).getId());

        // Nhap chu thuong (co dau hoac khong dau) tim ra phim tieng Viet IN HOA "ĐẤT RỪNG PHƯƠNG NAM"
        List<MovieDTO> lowerViAccented = (List<MovieDTO>) movieController.getSuggestions("đất rừng", 6).getBody().get("movies");
        assertFalse(lowerViAccented.isEmpty());
        assertEquals(15L, lowerViAccented.get(0).getId());

        List<MovieDTO> lowerViUnaccented = (List<MovieDTO>) movieController.getSuggestions("dat rung", 6).getBody().get("movies");
        assertFalse(lowerViUnaccented.isEmpty());
        assertEquals(15L, lowerViUnaccented.get(0).getId());

        // Nhap chu thuong tim ra dien vien / dao dien ten IN HOA
        List<Map<String, Object>> lowerDirector = (List<Map<String, Object>>) movieController.getSuggestions("james cameron", 6).getBody().get("people");
        assertFalse(lowerDirector.isEmpty());
        assertEquals("JAMES CAMERON", lowerDirector.get(0).get("name"));

        // Nhap chu IN HOA tim ra phim ten chu thuong / Title Case ("Interstellar")
        List<MovieDTO> upperQuery = (List<MovieDTO>) movieController.getSuggestions("INTERSTELLAR", 6).getBody().get("movies");
        assertFalse(upperQuery.isEmpty());
        assertEquals(12L, upperQuery.get(0).getId());

        // 6. Kiem tra go sai chinh ta "momonoke", dang go do "momono" va da tu "momonoke princess" van goi y ra "Princess Mononoke"
        Movie mononoke = createMovie(128L, "Princess Mononoke", "Adventure Fantasy Animation", 8.2, 60.7, "upcoming");
        mononoke.setOriginalTitle("もののけ姫");
        mononoke.setDirector("Hayao Miyazaki");
        movieStore.put(128L, mononoke);

        for (String typoQuery : List.of("momonoke", "momono", "momonoke princess", "hoat hinh momonoke")) {
            List<MovieDTO> monoHits = (List<MovieDTO>) movieController.getSuggestions(typoQuery, 6).getBody().get("movies");
            assertFalse(monoHits.isEmpty(), "Phải gợi ý ra Princess Mononoke cho từ khóa: " + typoQuery);
            assertEquals(128L, monoHits.get(0).getId(), "Princess Mononoke phải đứng đầu cho từ khóa: " + typoQuery);
        }
    }

    // Ham ho tro va dynamic proxy cho kiem thu

    private Movie createMovie(Long id, String title, String genres, Double voteAvg, Double pop, String status) {
        Movie m = new Movie();
        m.setId(id);
        m.setTitle(title);
        m.setGenresText(genres);
        m.setVoteAverage(voteAvg);
        m.setPopularity(pop);
        m.setStatus(status);
        m.setReleaseDate(ReleaseCalendar.today());
        return m;
    }

    @SuppressWarnings("unchecked")
    private MovieRepository createProxyMovieRepository(Map<Long, Movie> store) {
        return (MovieRepository) Proxy.newProxyInstance(
                MovieRepository.class.getClassLoader(),
                new Class<?>[]{MovieRepository.class},
                (proxy, method, args) -> {
                    String name = method.getName();
                    if ("hashCode".equals(name)) {
                        return System.identityHashCode(proxy);
                    }
                    if ("equals".equals(name)) {
                        return proxy == args[0];
                    }
                    if ("toString".equals(name)) {
                        return "ProxyMovieRepository";
                    }
                    if ("save".equals(name)) {
                        Movie m = (Movie) args[0];
                        store.put(m.getId(), m);
                        return m;
                    }
                    if ("findById".equals(name)) {
                        findByIdCallCount.incrementAndGet();
                        return Optional.ofNullable(store.get(args[0]));
                    }
                    if ("existsById".equals(name)) {
                        return store.containsKey(args[0]);
                    }
                    if ("count".equals(name)) {
                        return (long) store.size();
                    }
                    if ("deleteById".equals(name)) {
                        store.remove(args[0]);
                        return null;
                    }
                    if ("findAllById".equals(name)) {
                        findAllByIdCallCount.incrementAndGet();
                        Iterable<Long> ids = (Iterable<Long>) args[0];
                        List<Movie> list = new ArrayList<>();
                        for (Long id : ids) {
                            if (store.containsKey(id)) list.add(store.get(id));
                        }
                        return list;
                    }
                    if ("findByGenre".equals(name)) {
                        String genre = ((String) args[0]).toLowerCase();
                        Pageable p = (Pageable) args[1];
                        List<Movie> filtered = store.values().stream()
                                .filter(m -> m.getGenresText() != null && m.getGenresText().toLowerCase().contains(genre))
                                .sorted((a, b) -> Double.compare(
                                        b.getPopularity() != null ? b.getPopularity() : 0.0,
                                        a.getPopularity() != null ? a.getPopularity() : 0.0))
                                .limit(p.getPageSize())
                                .toList();
                        return new PageImpl<>(filtered, p, filtered.size());
                    }
                    if ("findTop10ByOrderByPopularityDesc".equals(name)) {
                        return store.values().stream()
                                .sorted((a, b) -> Double.compare(
                                        b.getPopularity() != null ? b.getPopularity() : 0.0,
                                        a.getPopularity() != null ? a.getPopularity() : 0.0))
                                .limit(10)
                                .toList();
                    }
                    if ("findByStatusOrderByReleaseDateDesc".equals(name)) {
                        String status = (String) args[0];
                        return store.values().stream()
                                .filter(m -> status.equalsIgnoreCase(m.getStatus()))
                                .toList();
                    }
                    if ("findAll".equals(name)) {
                        if (args != null && args.length == 2 && args[0] instanceof Specification<?> rawSpec && args[1] instanceof Pageable p) {
                            Specification<Movie> spec = (Specification<Movie>) rawSpec;
                            List<Movie> filtered = store.values().stream()
                                    .filter(m -> evaluateSpecification(spec, m))
                                    .toList();
                            return new PageImpl<>(filtered, p, filtered.size());
                        }
                        if (args != null && args.length == 2 && args[0] instanceof Specification<?> rawSpec && args[1] instanceof org.springframework.data.domain.Sort) {
                            Specification<Movie> spec = (Specification<Movie>) rawSpec;
                            return store.values().stream()
                                    .filter(m -> evaluateSpecification(spec, m))
                                    .toList();
                        }
                        if (args != null && args.length > 0 && args[0] instanceof Pageable p) {
                            List<Movie> list = new ArrayList<>(store.values());
                            return new PageImpl<>(list, p, list.size());
                        }
                        return new ArrayList<>(store.values());
                    }
                    return null;
                }
        );
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    private boolean evaluateSpecification(Specification<Movie> spec, Movie movie) {
        Map<Object, Function<Movie, Object>> exprMap = new IdentityHashMap<>();

        Root<Movie> root = (Root<Movie>) Proxy.newProxyInstance(
                Root.class.getClassLoader(),
                new Class<?>[]{Root.class},
                (p, m, a) -> {
                    if ("get".equals(m.getName()) && a != null && a.length == 1 && a[0] instanceof String field) {
                        Path<Object> path = (Path<Object>) Proxy.newProxyInstance(
                                Path.class.getClassLoader(),
                                new Class<?>[]{Path.class},
                                (pp, pm, pa) -> null
                        );
                        exprMap.put(path, mv -> readMovieField(mv, field));
                        return path;
                    }
                    return null;
                }
        );

        CriteriaQuery<?> query = (CriteriaQuery<?>) Proxy.newProxyInstance(
                CriteriaQuery.class.getClassLoader(),
                new Class<?>[]{CriteriaQuery.class},
                (p, m, a) -> null
        );

        CriteriaBuilder cb = (CriteriaBuilder) Proxy.newProxyInstance(
                CriteriaBuilder.class.getClassLoader(),
                new Class<?>[]{CriteriaBuilder.class},
                (p, m, a) -> {
                    String n = m.getName();
                    if ("lower".equals(n)) {
                        Function<Movie, Object> inner = exprMap.get(a[0]);
                        Expression<String> expr = makeDummyProxy(Expression.class);
                        exprMap.put(expr, mv -> {
                            Object v = inner.apply(mv);
                            return v != null ? v.toString().toLowerCase() : null;
                        });
                        return expr;
                    }
                    if ("equal".equals(n)) {
                        Function<Movie, Object> left = exprMap.get(a[0]);
                        Object right = a[1];
                        Predicate pred = makeDummyProxy(Predicate.class);
                        exprMap.put(pred, mv -> {
                            Object lv = left.apply(mv);
                            return lv != null && Objects.equals(lv, right);
                        });
                        return pred;
                    }
                    if ("notEqual".equals(n)) {
                        Function<Movie, Object> left = exprMap.get(a[0]);
                        Object right = a[1];
                        Predicate pred = makeDummyProxy(Predicate.class);
                        exprMap.put(pred, mv -> {
                            Object lv = left.apply(mv);
                            return lv != null && !Objects.equals(lv, right);
                        });
                        return pred;
                    }
                    if ("isNull".equals(n)) {
                        Function<Movie, Object> inner = exprMap.get(a[0]);
                        Predicate pred = makeDummyProxy(Predicate.class);
                        exprMap.put(pred, mv -> inner.apply(mv) == null);
                        return pred;
                    }
                    if ("like".equals(n)) {
                        Function<Movie, Object> left = exprMap.get(a[0]);
                        String pattern = ((String) a[1]).replace("%", "");
                        Predicate pred = makeDummyProxy(Predicate.class);
                        exprMap.put(pred, mv -> {
                            Object lv = left.apply(mv);
                            return lv != null && lv.toString().contains(pattern);
                        });
                        return pred;
                    }
                    if ("greaterThan".equals(n)) {
                        Function<Movie, Object> left = exprMap.get(a[0]);
                        Comparable right = (Comparable) a[1];
                        Predicate pred = makeDummyProxy(Predicate.class);
                        exprMap.put(pred, mv -> {
                            Comparable lv = (Comparable) left.apply(mv);
                            return lv != null && lv.compareTo(right) > 0;
                        });
                        return pred;
                    }
                    if ("lessThanOrEqualTo".equals(n)) {
                        Function<Movie, Object> left = exprMap.get(a[0]);
                        Comparable right = (Comparable) a[1];
                        Predicate pred = makeDummyProxy(Predicate.class);
                        exprMap.put(pred, mv -> {
                            Comparable lv = (Comparable) left.apply(mv);
                            return lv != null && lv.compareTo(right) <= 0;
                        });
                        return pred;
                    }
                    if ("and".equals(n)) {
                        Predicate[] preds = a.length == 1 && a[0] instanceof Predicate[] arr
                                ? arr
                                : Arrays.copyOf(a, a.length, Predicate[].class);
                        Predicate pred = makeDummyProxy(Predicate.class);
                        exprMap.put(pred, mv -> {
                            for (Predicate sub : preds) {
                                if (!Boolean.TRUE.equals(exprMap.get(sub).apply(mv))) return false;
                            }
                            return true;
                        });
                        return pred;
                    }
                    if ("or".equals(n)) {
                        Predicate[] preds = a.length == 1 && a[0] instanceof Predicate[] arr
                                ? arr
                                : Arrays.copyOf(a, a.length, Predicate[].class);
                        Predicate pred = makeDummyProxy(Predicate.class);
                        exprMap.put(pred, mv -> {
                            for (Predicate sub : preds) {
                                if (Boolean.TRUE.equals(exprMap.get(sub).apply(mv))) return true;
                            }
                            return false;
                        });
                        return pred;
                    }
                    return null;
                }
        );

        Predicate rootPred = spec.toPredicate(root, query, cb);
        return rootPred == null || Boolean.TRUE.equals(exprMap.get(rootPred).apply(movie));
    }

    private <T> T makeDummyProxy(Class<T> iface) {
        return iface.cast(Proxy.newProxyInstance(
                iface.getClassLoader(),
                new Class<?>[]{iface},
                (p, m, a) -> {
                    if ("equals".equals(m.getName())) return p == a[0];
                    if ("hashCode".equals(m.getName())) return System.identityHashCode(p);
                    return null;
                }
        ));
    }

    private Object readMovieField(Movie m, String field) {
        return switch (field) {
            case "id" -> m.getId();
            case "title" -> m.getTitle();
            case "originalTitle" -> m.getOriginalTitle();
            case "director" -> m.getDirector();
            case "topCast" -> m.getTopCast();
            case "genresText" -> m.getGenresText();
            case "overview" -> m.getOverview();
            case "status" -> m.getStatus();
            case "releaseDate" -> m.getReleaseDate();
            case "popularity" -> m.getPopularity();
            case "voteAverage" -> m.getVoteAverage();
            default -> null;
        };
    }
}
