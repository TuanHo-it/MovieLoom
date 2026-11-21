package com.moviestream.movie_service.controller;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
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
import com.moviestream.movie_service.repository.MovieRepository;
import com.moviestream.movie_service.service.JwtService;
import io.swagger.v3.oas.annotations.tags.Tag;

@Tag(name = "Collaborative Filtering Proxy", description = "Đề xuất theo hành vi")
@RestController
@RequestMapping("/api/v1/collaborative")
@CrossOrigin(origins = "*")
public class CollaborativeFilteringController {

    private final MovieRepository movieRepository;
    private final JwtService jwtService;
    private final RestTemplate restTemplate;

    @Value("${ai.cf.url:http://localhost:8001/api/v1/cf/recommend}")
    private String collaborativeServiceUrl;

    public CollaborativeFilteringController(
            MovieRepository movieRepository,
            JwtService jwtService
    ) {
        this.movieRepository = movieRepository;
        this.jwtService = jwtService;
        this.restTemplate = new RestTemplate();
    }

    @GetMapping("/recommendations")
    public ResponseEntity<?> getRecommendations(
            HttpServletRequest servletRequest,
            Authentication authentication,
            @RequestParam(defaultValue = "10") int topK
    ) {
        Long userId = getUserId(servletRequest);
        CollaborativeRequestDTO request = new CollaborativeRequestDTO(
                userId,
                Math.max(1, Math.min(topK, 50))
        );

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);

        HttpEntity<CollaborativeRequestDTO> entity
                = new HttpEntity<>(request, headers);

        ResponseEntity<CollaborativeResponseDTO> aiResponse
                = restTemplate.postForEntity(
                        collaborativeServiceUrl,
                        entity,
                        CollaborativeResponseDTO.class
                );

        CollaborativeResponseDTO body = aiResponse.getBody();

        if (body == null) {
            return ResponseEntity.ok(Map.of(
                    "algorithm",
                    "item-based-collaborative-filtering",
                    "recommendations",
                    List.of()
            ));
        }

        List<Map<String, Object>> results = new ArrayList<>();

        for (CollaborativeRecommendationDTO recommendation : body.recommendations()) {

            movieRepository.findById(recommendation.movieId())
                    .ifPresent(movie -> {
                        Map<String, Object> item = new HashMap<>();
                        item.put("movie", MovieDTO.fromEntity(movie));
                        item.put(
                                "predictedScore",
                                recommendation.predictedScore()
                        );
                        item.put(
                                "similaritySupport",
                                recommendation.similaritySupport()
                        );
                        results.add(item);
                    });
        }

        return ResponseEntity.ok(Map.of(
                "algorithm", body.algorithm(),
                "userId", body.userId(),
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

