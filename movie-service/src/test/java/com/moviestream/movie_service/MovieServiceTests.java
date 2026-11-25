package com.moviestream.movie_service;

import com.moviestream.movie_service.controller.AdminMovieController;
import com.moviestream.movie_service.controller.MovieController;
import com.moviestream.movie_service.controller.RecommendationController;
import com.moviestream.movie_service.dto.MovieDTO;
import com.moviestream.movie_service.entity.Movie;
import com.moviestream.movie_service.repository.MovieRepository;
import com.moviestream.movie_service.service.JwtService;
import com.moviestream.movie_service.service.MovieService;
import com.moviestream.movie_service.service.impl.MovieServiceImpl;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;

import java.lang.reflect.Proxy;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.junit.jupiter.api.Assertions.*;

class MovieServiceTests {

    private Map<Long, Movie> movieStore;
    private MovieRepository movieRepository;
    private MovieService movieService;
    private MovieController movieController;
    private RecommendationController recommendationController;
    private AdminMovieController adminMovieController;
    private JwtService jwtService;
    private List<Object> syncedPayloads;
    private AtomicBoolean failAiSync;

    private static final String TEST_SECRET = "01234567890123456789012345678901";

    @BeforeEach
    void setUp() {
        movieStore = new ConcurrentHashMap<>();
        syncedPayloads = new ArrayList<>();
        failAiSync = new AtomicBoolean(false);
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

    // ─── Admin Movie CRUD Tests ──────────────────────────────────────────────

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
        movie.setBackdropPath("/fight_club_backdrop.jpg");
        movie.setPosterPath("/fight_club_poster.jpg");
        movie.setRuntime(139);

        Map<String, Object> payload = recommendationController.toAiSyncPayload(movie);
        assertEquals(550L, payload.get("id"));
        assertEquals("Fight Club", payload.get("title"));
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

        // Ngay cả khi AI Service tạm tắt, thao tác tạo/cập nhật MySQL của Admin vẫn thành công 201/200
        failAiSync.set(true);
        MovieDTO secondRequest = new MovieDTO();
        secondRequest.setTitle("Offline AI Resilient Movie");
        ResponseEntity<MovieDTO> resilientRes = adminMovieController.createMovie(secondRequest);
        assertEquals(HttpStatus.CREATED, resilientRes.getStatusCode());
        assertEquals(502L, resilientRes.getBody().getId());
    }

    // ─── Helper Functions & Dynamic Proxy ───────────────────────────────────

    private Movie createMovie(Long id, String title, String genres, Double voteAvg, Double pop, String status) {
        Movie m = new Movie();
        m.setId(id);
        m.setTitle(title);
        m.setGenresText(genres);
        m.setVoteAverage(voteAvg);
        m.setPopularity(pop);
        m.setStatus(status);
        m.setReleaseDate(LocalDate.now());
        return m;
    }

    @SuppressWarnings("unchecked")
    private MovieRepository createProxyMovieRepository(Map<Long, Movie> store) {
        return (MovieRepository) Proxy.newProxyInstance(
                MovieRepository.class.getClassLoader(),
                new Class<?>[]{MovieRepository.class},
                (proxy, method, args) -> {
                    String name = method.getName();
                    if ("save".equals(name)) {
                        Movie m = (Movie) args[0];
                        store.put(m.getId(), m);
                        return m;
                    }
                    if ("findById".equals(name)) {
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
                        Iterable<Long> ids = (Iterable<Long>) args[0];
                        List<Movie> list = new ArrayList<>();
                        for (Long id : ids) {
                            if (store.containsKey(id)) list.add(store.get(id));
                        }
                        return list;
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
                        if (args != null && args.length > 0 && args[0] instanceof Pageable p) {
                            List<Movie> list = new ArrayList<>(store.values());
                            return new PageImpl<>(list, p, list.size());
                        }
                        return new PageImpl<>(new ArrayList<>(store.values()));
                    }
                    return null;
                }
        );
    }
}
