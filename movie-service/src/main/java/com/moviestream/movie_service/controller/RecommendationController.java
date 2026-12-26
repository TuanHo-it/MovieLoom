package com.moviestream.movie_service.controller;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.RestTemplate;

import com.moviestream.movie_service.dto.RecommendationRequestDTO;
import com.moviestream.movie_service.entity.Movie;
import com.moviestream.movie_service.repository.MovieRepository;
import com.moviestream.movie_service.service.JwtService;
import io.swagger.v3.oas.annotations.tags.Tag;

@Tag(name = "Movie Recommendation Proxy", description = "Đề xuất phim")
@RestController
@RequestMapping("/api/v1/recommendation")
@CrossOrigin(origins = "*")
public class RecommendationController {

    private final MovieRepository movieRepository;
    private final JwtService jwtService;
    private final RestTemplate restTemplate;

    @Value("${ai.service.url:http://localhost:8000/api/v1/recommend}")
    private String fastApiUrl;

    @Value("${ai.similar.url:http://localhost:8001/api/v1/recommend/similar}")
    private String aiSimilarUrl;

    @Value("${ai.sync.url:http://localhost:8000/api/v1/movies/sync}")
    private String aiSyncUrl;

    @Value("${ai.hybrid.url:http://localhost:8001/api/v1/recommend/hybrid}")
    private String aiHybridUrl;

    @Value("${interaction.service.url:http://localhost:8083}")
    private String interactionServiceUrl = "http://localhost:8083";

    @Value("${internal.secret:}")
    private String internalSecret;

    @Value("${CF_INTERNAL_SECRET:}")
    private String cfInternalSecret;

    @Value("${ai.cf.secret:}")
    private String aiCfSecret;

    @Autowired
    public RecommendationController(
            MovieRepository movieRepository,
            JwtService jwtService
    ) {
        this(movieRepository, jwtService, createDefaultRestTemplate());
    }

    public RecommendationController(
            MovieRepository movieRepository,
            JwtService jwtService,
            RestTemplate restTemplate
    ) {
        this.movieRepository = movieRepository;
        this.jwtService = jwtService;
        this.restTemplate = restTemplate;
    }

    private static RestTemplate createDefaultRestTemplate() {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(5000); // 5 giay
        factory.setReadTimeout(60000);   // 60 giay de du thoi gian dong bo batch lon sang AI Service
        return new RestTemplate(factory);
    }

    @GetMapping("/hybrid")
    public ResponseEntity<Object> getHybridRecommendations(
            HttpServletRequest request,
            Authentication authentication,
            @RequestParam(value = "topK", defaultValue = "10") int topK,
            @RequestParam(value = "alpha", required = false) Double alpha
    ) {
        Long userId = resolveUserId(request, authentication);
        int limit = Math.clamp(topK, 1, 50);

        try {
            String targetUrl = aiHybridUrl + "/" + userId + "?top_k=" + Math.min(limit + 5, 50);
            if (alpha != null) {
                targetUrl += "&alpha=" + alpha;
            }

            ResponseEntity<Map> response = restTemplate.getForEntity(targetUrl, Map.class);
            if (response.getStatusCode().is2xxSuccessful() && response.getBody() != null) {
                Map<?, ?> body = response.getBody();
                if (body.get("recommendations") instanceof List<?> items) {
                    var ranked = availableMovies(items, null, limit);
                    Map<Object, Object> result = new LinkedHashMap<>(body);
                    result.put("recommendations", ranked);
                    result.put("total_recommendations", ranked.size());
                    return ResponseEntity.ok(result);
                }
            }
        } catch (Exception e) {
            System.err.println("AI Hybrid call failed, fallback to popularity: " + e.getMessage());
        }

        // Du phong tu MySQL khi AI service ban
        return ResponseEntity.ok(getFallbackHybridMovies(limit));
    }

    @GetMapping("/similar/{movieId}")
    public ResponseEntity<Object> getSimilarMovies(
            @PathVariable Long movieId,
            @RequestParam(value = "topK", defaultValue = "10") int topK) {
        int limit = Math.clamp(topK, 1, 100);
        try {
            String targetUrl = aiSimilarUrl + "/" + movieId + "?top_k=" + Math.min(limit + 5, 100);
            ResponseEntity<Map> response = restTemplate.getForEntity(targetUrl, Map.class);
            if (response.getStatusCode().is2xxSuccessful() && response.getBody() != null) {
                Object similarMovies = response.getBody().get("similar_movies");
                if (similarMovies instanceof List<?> items) {
                    return ResponseEntity.ok(availableMovies(items, movieId, limit));
                }
            }
        } catch (Exception e) {
            System.err.println("AI similar call failed, fallback to DB: " + e.getMessage());
        }

        // Du phong lay phim cung the loai tu MySQL
        return ResponseEntity.ok(getFallbackSimilarMovies(movieId, limit));
    }

    // Giữ thứ tự xếp hạng, đối chiếu thông tin hiển thị với danh mục trong một truy vấn.
    private List<Map<?, ?>> availableMovies(List<?> items, Long sourceId, int limit) {
        Map<Long, Map<?, ?>> ranked = new LinkedHashMap<>();
        for (Object item : items) {
            if (!(item instanceof Map<?, ?> film)) continue;
            Object raw = film.get("id");
            if (raw == null) raw = film.get("movie_id");
            try {
                long id = Long.parseLong(String.valueOf(raw));
                if (id > 0 && !Long.valueOf(id).equals(sourceId)) ranked.putIfAbsent(id, film);
            } catch (NumberFormatException ignored) {
                // Bỏ qua mã phim không hợp lệ.
            }
        }
        if (ranked.isEmpty()) return List.of();
        Set<Long> ids = new LinkedHashSet<>(ranked.keySet());
        if (sourceId != null) ids.add(sourceId);
        Map<Long, Movie> available = movieRepository.findAllById(ids).stream()
                .filter(Movie::canRecommend)
                .collect(Collectors.toMap(Movie::getId, movie -> movie));
        if (sourceId != null && !available.containsKey(sourceId)) return List.of();
        return ranked.entrySet().stream().filter(e -> available.containsKey(e.getKey()))
                .limit(limit).<Map<?, ?>>map(e -> {
                    Movie film = available.get(e.getKey());
                    Map<Object, Object> item = new LinkedHashMap<>(e.getValue());
                    item.remove("voteAverage");
                    item.remove("voteCount");
                    item.remove("releaseDate");
                    item.put("vote_average", film.getVoteAverage());
                    item.put("vote_count", film.getVoteCount());
                    item.put("status", film.releaseStatus());
                    item.put("release_date", film.getReleaseDate() == null ? "" : film.getReleaseDate().toString());
                    return item;
                }).toList();
    }

    private List<Map<String, Object>> getFallbackSimilarMovies(Long movieId, int topK) {
        try {
            Optional<Movie> currentMovieOpt = movieRepository.findById(movieId);
            if (currentMovieOpt.isEmpty() || !currentMovieOpt.get().canRecommend()) {
                return Collections.emptyList();
            }

            Movie currentMovie = currentMovieOpt.get();
            String firstGenre = extractPrimaryGenre(currentMovie.getGenresText());

            List<Movie> candidates = Collections.emptyList();
            if (!firstGenre.isBlank()) {
                PageRequest sortedPage = PageRequest.of(
                        0,
                        topK + 5,
                        Sort.by(Sort.Direction.DESC, "popularity")
                );
                var genrePage = movieRepository.findByGenre(firstGenre, sortedPage);
                if (genrePage != null && genrePage.getContent() != null) {
                    candidates = genrePage.getContent().stream()
                            .filter(Movie::canRecommend)
                            .filter(film -> !movieId.equals(film.getId()))
                            .toList();
                }
            }
            if (candidates.isEmpty()) {
                candidates = movieRepository.findTop10ByOrderByPopularityDesc().stream()
                        .filter(Movie::canRecommend)
                        .filter(film -> !movieId.equals(film.getId()))
                        .toList();
            }

            return candidates.stream()
                    .limit(topK)
                    .map(m -> {
                        Map<String, Object> map = catalogFields(m);
                        map.put("genres", map.get("genres_text"));
                        map.put("similarity_score", 0.75);
                        map.put("final_ranking_score", 0.75);
                        return map;
                    })
                    .collect(Collectors.toList());
        } catch (Exception ex) {
            return Collections.emptyList();
        }
    }

    public ResponseEntity<Object> processChat(RecommendationRequestDTO request) {
        return processChat(request, null, null);
    }

    @PostMapping("/chat")
    public ResponseEntity<Object> processChat(
            @RequestBody RecommendationRequestDTO request,
            HttpServletRequest httpRequest,
            Authentication authentication) {
        try {
            Map<String, Object> aiRequestBody = new HashMap<>();
            aiRequestBody.put("user_query", request.getUserQuery());
            aiRequestBody.put("user_mood", request.getUserMood() != null ? request.getUserMood() : "Bình thường");
            aiRequestBody.put("top_k", request.getTopK() != null ? request.getTopK() : 5);
            aiRequestBody.put("release_year_min", request.getReleaseYearMin());
            aiRequestBody.put("original_language", request.getOriginalLanguage());

            List<Map<String, Object>> historyList = new ArrayList<>();
            Set<Long> seenMovieIds = new LinkedHashSet<>();

            if (request.getUserHistory() != null && !request.getUserHistory().isEmpty()) {
                for (var item : request.getUserHistory()) {
                    if (item == null) {
                        continue;
                    }
                    Map<String, Object> hMap = new HashMap<>();
                    hMap.put("movie_id", item.getMovieId());
                    hMap.put("title", item.getTitle());
                    hMap.put("action", item.getAction());
                    historyList.add(hMap);
                    if (item.getMovieId() != null) {
                        seenMovieIds.add(item.getMovieId().longValue());
                    }
                }
            }

            // Tu dong nap lich su tuong tac cho nguoi dung da dang nhap de kich hoat Rocchio
            Long userId = resolveUserId(httpRequest, authentication);
            if (userId != null && userId > 0L) {
                List<Map<String, Object>> dbProfileItems = fetchUserInteractionProfile(userId);
                for (Map<String, Object> dbItem : dbProfileItems) {
                    Object rawMovieId = dbItem.get("movie_id");
                    if (rawMovieId instanceof Number num && seenMovieIds.add(num.longValue())) {
                        historyList.add(dbItem);
                    }
                }
            }
            aiRequestBody.put("user_history", historyList);

            List<String> favoriteGenres = request.getUserFavoriteGenres() != null
                    ? new ArrayList<>(request.getUserFavoriteGenres())
                    : new ArrayList<>();
            if (favoriteGenres.isEmpty() && !historyList.isEmpty()) {
                favoriteGenres = inferFavoriteGenres(historyList);
            }
            aiRequestBody.put("user_favorite_genres", favoriteGenres);

            if (request.getChatHistory() != null && !request.getChatHistory().isEmpty()) {
                List<Map<String, Object>> chatHistoryList = new ArrayList<>();
                for (var item : request.getChatHistory()) {
                    if (item == null) {
                        continue;
                    }
                    Map<String, Object> cMap = new HashMap<>();
                    cMap.put("role", item.getRole());
                    cMap.put("text", item.getText() != null ? item.getText() : "");
                    cMap.put("recommended_movie_ids",
                            item.getRecommendedMovieIds() != null ? item.getRecommendedMovieIds() : Collections.emptyList());
                    cMap.put("recommended_movie_titles",
                            item.getRecommendedMovieTitles() != null ? item.getRecommendedMovieTitles() : Collections.emptyList());
                    chatHistoryList.add(cMap);
                }
                aiRequestBody.put("chat_history", chatHistoryList);
            } else {
                aiRequestBody.put("chat_history", Collections.emptyList());
            }
            if (request.getConversationSummary() != null && !request.getConversationSummary().isBlank()) {
                aiRequestBody.put("conversation_summary", request.getConversationSummary().trim());
            }

            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.APPLICATION_JSON);
            HttpEntity<Map<String, Object>> entity = new HttpEntity<>(aiRequestBody, headers);

            ResponseEntity<Object> response = restTemplate.postForEntity(fastApiUrl, entity, Object.class);
            if (response.getBody() instanceof Map<?, ?> body
                    && body.get("recommended_movies") instanceof List<?> items) {
                Map<Object, Object> result = new LinkedHashMap<>(body);
                result.put("recommended_movies", availableMovies(items, null, items.size()));
                return ResponseEntity.ok(result);
            }
            return ResponseEntity.ok(response.getBody());

        } catch (HttpStatusCodeException e) {
            return ResponseEntity.status(e.getStatusCode()).body(e.getResponseBodyAsString());
        } catch (Exception e) {
            Map<String, String> error = new HashMap<>();
            error.put("error", "Lỗi khi kết nối tới AI Engine: " + e.getMessage());
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(error);
        }
    }

    @PostMapping("/sync-ai")
    public ResponseEntity<Object> syncDbMoviesToAi() {
        try {
            List<Map<String, Object>> payload = movieRepository.findAll()
                    .stream()
                    .map(this::toAiSyncPayload)
                    .collect(Collectors.toList());

            HttpEntity<List<Map<String, Object>>> entity = new HttpEntity<>(payload, buildAiInternalHeaders());

            ResponseEntity<Object> response = restTemplate.postForEntity(aiSyncUrl, entity, Object.class);

            Map<String, Object> body = new HashMap<>();
            body.put("status", "success");
            body.put("synced_movies", payload.size());
            body.put("ai_response", response.getBody());
            return ResponseEntity.ok(body);
        } catch (HttpStatusCodeException e) {
            return ResponseEntity.status(e.getStatusCode()).body(e.getResponseBodyAsString());
        } catch (Exception e) {
            Map<String, String> error = new HashMap<>();
            error.put("error", "Lỗi khi đồng bộ dữ liệu sang AI Engine: " + e.getMessage());
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(error);
        }
    }

    public void syncSingleMovieToAi(Movie movie) {
        if (movie == null || movie.getId() == null) {
            return;
        }
        List<Map<String, Object>> payload = List.of(toAiSyncPayload(movie));
        HttpEntity<List<Map<String, Object>>> entity = new HttpEntity<>(payload, buildAiInternalHeaders());
        restTemplate.postForEntity(aiSyncUrl, entity, Object.class);
    }

    private HttpHeaders buildAiInternalHeaders() {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        String secret = resolveInternalSecret();
        if (!secret.isEmpty()) {
            headers.set("X-Internal-Secret", secret);
        }
        return headers;
    }

    private String resolveInternalSecret() {
        if (internalSecret != null && !internalSecret.isBlank()) {
            return internalSecret.trim();
        }
        if (cfInternalSecret != null && !cfInternalSecret.isBlank()) {
            return cfInternalSecret.trim();
        }
        if (aiCfSecret != null && !aiCfSecret.isBlank()) {
            return aiCfSecret.trim();
        }
        return "";
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> fetchUserInteractionProfile(Long userId) {
        if (userId == null || userId <= 0L || interactionServiceUrl == null || interactionServiceUrl.isBlank()) {
            return Collections.emptyList();
        }
        try {
            String baseUrl = interactionServiceUrl.replaceAll("/+$", "");
            String url = baseUrl + "/internal/users/" + userId + "/profile?limit=50";
            HttpEntity<Void> entity = new HttpEntity<>(buildAiInternalHeaders());
            ResponseEntity<Map> response = restTemplate.exchange(url, HttpMethod.GET, entity, Map.class);
            if (!response.getStatusCode().is2xxSuccessful() || response.getBody() == null) {
                return Collections.emptyList();
            }
            Object rawItems = response.getBody().get("items");
            if (!(rawItems instanceof List<?> list)) {
                return Collections.emptyList();
            }
            List<Map<String, Object>> result = new ArrayList<>();
            for (Object obj : list) {
                if (!(obj instanceof Map<?, ?> rawMap)) {
                    continue;
                }
                Object movieIdObj = rawMap.get("movieId");
                Object actionObj = rawMap.get("action");
                if (!(movieIdObj instanceof Number) || actionObj == null) {
                    continue;
                }
                String action = String.valueOf(actionObj).trim().toLowerCase();
                if (!"like".equals(action) && !"watch".equals(action) && !"dislike".equals(action)) {
                    continue;
                }
                Map<String, Object> mapped = new HashMap<>();
                mapped.put("movie_id", ((Number) movieIdObj).longValue());
                mapped.put("action", action);
                result.add(mapped);
            }
            return result;
        } catch (Exception e) {
            System.err.println("Không thể nạp hồ sơ tương tác cho user " + userId + ", tiếp tục không cá nhân hóa: " + e.getMessage());
            return Collections.emptyList();
        }
    }

    private List<String> inferFavoriteGenres(List<Map<String, Object>> historyItems) {
        Map<Long, Integer> weightByMovieId = new LinkedHashMap<>();
        for (Map<String, Object> item : historyItems) {
            Object idObj = item.get("movie_id");
            String action = item.get("action") != null ? String.valueOf(item.get("action")).toLowerCase() : "";
            if (!(idObj instanceof Number)) {
                continue;
            }
            int weight = "like".equals(action) ? 2 : ("watch".equals(action) ? 1 : 0);
            if (weight > 0) {
                weightByMovieId.merge(((Number) idObj).longValue(), weight, Math::max);
            }
        }
        if (weightByMovieId.isEmpty()) {
            return Collections.emptyList();
        }

        List<Movie> movies = movieRepository.findAllById(weightByMovieId.keySet());
        if (movies == null || movies.isEmpty()) {
            return Collections.emptyList();
        }

        Map<String, Integer> genreScores = new HashMap<>();
        for (Movie movie : movies) {
            if (movie == null || movie.getId() == null) {
                continue;
            }
            int weight = weightByMovieId.getOrDefault(movie.getId(), 1);
            for (String genre : parseGenreTokens(movie.getGenresText())) {
                genreScores.merge(genre, weight, Integer::sum);
            }
        }

        return genreScores.entrySet().stream()
                .sorted((a, b) -> {
                    int cmp = Integer.compare(b.getValue(), a.getValue());
                    return cmp != 0 ? cmp : a.getKey().compareTo(b.getKey());
                })
                .limit(3)
                .map(Map.Entry::getKey)
                .collect(Collectors.toList());
    }

    private List<String> parseGenreTokens(String rawGenres) {
        if (rawGenres == null || rawGenres.isBlank()) {
            return Collections.emptyList();
        }
        String normalized = rawGenres
                .replaceAll("(?i)science\\s+fiction", "Science_Fiction")
                .replaceAll("(?i)tv\\s+movie", "TV_Movie")
                .replaceAll("(?i)sci-fi|scifi", "Science_Fiction")
                .replace(",", " ");
        List<String> genres = new ArrayList<>();
        for (String token : normalized.trim().split("\\s+")) {
            if (token.isBlank()) {
                continue;
            }
            String clean = token.replace("_", " ").trim();
            if (!clean.isEmpty() && !genres.contains(clean)) {
                genres.add(clean);
            }
        }
        return genres;
    }

    private Long resolveUserId(HttpServletRequest request, Authentication authentication) {
        if (request == null) {
            return 0L;
        }
        String xUserId = request.getHeader("X-User-Id");
        if (xUserId != null && !xUserId.isBlank()) {
            try {
                return Long.parseLong(xUserId);
            } catch (NumberFormatException ignored) {}
        }
        String authHeader = request.getHeader("Authorization");
        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            Long extracted = jwtService.extractUserId(authHeader.substring(7));
            if (extracted != null) {
                return extracted;
            }
        }
        return 0L;
    }

    public Map<String, Object> toAiSyncPayload(Movie movie) {
        Map<String, Object> fields = catalogFields(movie);
        fields.put("original_title", valueOrEmpty(movie.getOriginalTitle()));
        return fields;
    }

    private Map<String, Object> catalogFields(Movie movie) {
        Map<String, Object> m = new HashMap<>();
        m.put("id", movie.getId());
        m.put("title", valueOrEmpty(movie.getTitle()));
        m.put("overview", valueOrEmpty(movie.getOverview()));
        m.put("genres_text", valueOrEmpty(movie.getGenresText()));
        m.put("release_date", movie.getReleaseDate() != null ? movie.getReleaseDate().toString() : "");
        m.put("popularity", movie.getPopularity() != null ? movie.getPopularity() : 0.0);
        m.put("vote_count", movie.getVoteCount());
        m.put("vote_average", movie.getVoteAverage() != null ? movie.getVoteAverage() : 0.0);
        m.put("director", valueOrEmpty(movie.getDirector()));
        m.put("top_cast", valueOrEmpty(movie.getTopCast()));
        m.put("poster_path", valueOrEmpty(movie.getPosterPath()));
        m.put("backdrop_path", valueOrEmpty(movie.getBackdropPath()));
        m.put("runtime", movie.getRuntime() != null ? movie.getRuntime() : 0);
        m.put("trailer_youtube_key", valueOrEmpty(movie.getTrailerYoutubeKey()));
        m.put("status", movie.releaseStatus());
        return m;
    }

    private String extractPrimaryGenre(String rawGenres) {
        if (rawGenres == null || rawGenres.isBlank()) {
            return "";
        }
        String cleaned = rawGenres.replace(",", " ").replaceAll("\\s+", " ").trim();
        if (cleaned.isEmpty()) {
            return "";
        }
        String lower = cleaned.toLowerCase();
        if (lower.startsWith("science fiction")) {
            return "Science Fiction";
        }
        if (lower.startsWith("tv movie")) {
            return "TV Movie";
        }
        String firstToken = cleaned.split(" ")[0];
        if ("sci-fi".equalsIgnoreCase(firstToken) || "scifi".equalsIgnoreCase(firstToken)) {
            return "Science Fiction";
        }
        return firstToken;
    }

    private String valueOrEmpty(String input) {
        return input == null ? "" : input;
    }

    private Map<String, Object> getFallbackHybridMovies(int topK) {
        List<Movie> topMovies = movieRepository.findTop10ByOrderByPopularityDesc();
        List<Map<String, Object>> recs = topMovies.stream().filter(Movie::canRecommend).limit(topK).map(m -> {
            Map<String, Object> item = catalogFields(m);
            item.put("genres", item.get("genres_text"));
            item.put("cb_score", 0.75);
            item.put("cf_predicted_score", 7.5);
            item.put("cf_norm_score", 0.72);
            item.put("hybrid_score", 0.75);
            item.put("booking_boosted", false);
            item.put("final_score", 0.75);
            item.put("match_percentage", 75);
            item.put("explanation", "Gợi ý các tác phẩm thịnh hành được yêu thích nhất hệ thống.");
            return item;
        }).collect(Collectors.toList());

        Map<String, Object> result = new HashMap<>();
        result.put("status", "success");
        result.put("user_id", 0);
        result.put("algorithm", "fallback_popularity");
        result.put("applied_alpha", 1.0);
        result.put("cf_weight", 0.0);
        result.put("user_ratings_count", 0);
        result.put("user_bookings_count", 0);
        result.put("user_status_label", "Dự phòng (Fallback Popularity)");
        result.put("total_recommendations", recs.size());
        result.put("recommendations", recs);
        return result;
    }
}

