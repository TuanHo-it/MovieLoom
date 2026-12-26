package com.moviestream.movie_service.controller;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;

import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestTemplate;

import com.moviestream.movie_service.dto.CollaborativeRecommendationDTO;
import com.moviestream.movie_service.dto.CollaborativeRequestDTO;
import com.moviestream.movie_service.dto.CollaborativeResponseDTO;
import com.moviestream.movie_service.dto.MovieDTO;
import com.moviestream.movie_service.entity.Movie;
import com.moviestream.movie_service.repository.MovieRepository;
import com.moviestream.movie_service.service.JwtService;
import io.swagger.v3.oas.annotations.tags.Tag;

@Tag(name = "Collaborative Filtering Proxy", description = "Đề xuất theo hành vi")
@RestController
@RequestMapping("/api/v1/collaborative")
@CrossOrigin(origins = "*")
public class CollaborativeFilteringController {

    private static final Logger log = LoggerFactory.getLogger(CollaborativeFilteringController.class);

    private final MovieRepository movieRepository;
    private final JwtService jwtService;
    private final RestTemplate restTemplate;

    @Value("${ai.cf.url:http://localhost:8001/api/v1/cf/recommend}")
    private String collaborativeServiceUrl;

    @Autowired
    public CollaborativeFilteringController(
            MovieRepository movieRepository,
            JwtService jwtService
    ) {
        this(movieRepository, jwtService, createDefaultRestTemplate());
    }

    public CollaborativeFilteringController(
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
        factory.setConnectTimeout(3000);
        factory.setReadTimeout(5000);
        return new RestTemplate(factory);
    }

    @GetMapping("/recommendations")
    public ResponseEntity<?> getRecommendations(
            HttpServletRequest servletRequest,
            Authentication authentication,
            @RequestParam(defaultValue = "10") int topK
    ) {
        Long userId = getUserId(servletRequest);
        int limit = Math.clamp(topK, 1, 50);
        CollaborativeRequestDTO request = new CollaborativeRequestDTO(
                userId,
                Math.min(limit + 5, 50)
        );

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        HttpEntity<CollaborativeRequestDTO> entity = new HttpEntity<>(request, headers);

        CollaborativeResponseDTO body;
        try {
            ResponseEntity<CollaborativeResponseDTO> aiResponse = restTemplate.postForEntity(
                    collaborativeServiceUrl,
                    entity,
                    CollaborativeResponseDTO.class
            );
            body = aiResponse.getBody();
        } catch (Exception ex) {
            log.warn("Collaborative Filtering service tạm thời không phản hồi cho userId={}: {}",
                    userId, ex.getMessage());
            return ResponseEntity.ok(Map.of(
                    "algorithm", "item-based-collaborative-filtering",
                    "userId", userId,
                    "recommendations", List.of()
            ));
        }

        if (body == null || body.recommendations() == null || body.recommendations().isEmpty()) {
            return ResponseEntity.ok(Map.of(
                    "algorithm", body != null && body.algorithm() != null
                            ? body.algorithm()
                            : "item-based-collaborative-filtering",
                    "userId", body != null && body.userId() != null ? body.userId() : userId,
                    "recommendations", List.of()
            ));
        }

        List<Long> movieIds = body.recommendations().stream()
                .filter(Objects::nonNull)
                .map(CollaborativeRecommendationDTO::movieId)
                .filter(Objects::nonNull)
                .distinct()
                .toList();

        Map<Long, Movie> movieMap = movieRepository.findAllById(movieIds).stream()
                .filter(m -> m != null && m.getId() != null)
                .collect(Collectors.toMap(Movie::getId, Function.identity(), (a, b) -> a));

        List<Map<String, Object>> results = new ArrayList<>();
        for (CollaborativeRecommendationDTO recommendation : body.recommendations()) {
            if (recommendation == null || recommendation.movieId() == null) {
                continue;
            }
            Movie movie = movieMap.remove(recommendation.movieId());
            if (movie != null && movie.canRecommend()) {
                Map<String, Object> item = new HashMap<>();
                item.put("movie", MovieDTO.fromEntity(movie));
                item.put("predictedScore", recommendation.predictedScore());
                item.put("similaritySupport", recommendation.similaritySupport());
                results.add(item);
                if (results.size() == limit) break;
            }
        }

        return ResponseEntity.ok(Map.of(
                "algorithm", body.algorithm() != null ? body.algorithm() : "item-based-collaborative-filtering",
                "userId", body.userId() != null ? body.userId() : userId,
                "recommendations", results
        ));
    }

    private Long getUserId(HttpServletRequest request) {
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
        throw new IllegalArgumentException("Không tìm thấy thông tin người dùng trong token");
    }
}

