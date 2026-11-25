package com.moviestream.interaction_service.service;

import com.moviestream.interaction_service.dto.MovieDTO;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestTemplate;

import java.util.Collections;
import java.util.List;

@Service
public class MovieServiceClient {

    private final RestTemplate restTemplate;
    private final String movieServiceUrl;

    public MovieServiceClient(
            RestTemplate restTemplate,
            @Value("${movie.service.url:http://localhost:8082}") String movieServiceUrl
    ) {
        this.restTemplate = restTemplate;
        this.movieServiceUrl = movieServiceUrl;
    }

    public MovieDTO getMovieById(Long movieId) {
        try {
            String url = movieServiceUrl + "/api/v1/movies/" + movieId;
            return restTemplate.getForObject(url, MovieDTO.class);
        } catch (Exception e) {
            return null;
        }
    }

    /**
     * Lấy danh sách phim theo mảng IDs bằng 1 HTTP call (chống N+1 query)
     */
    public List<MovieDTO> getMoviesByIds(List<Long> movieIds) {
        if (movieIds == null || movieIds.isEmpty()) {
            return Collections.emptyList();
        }
        try {
            String url = movieServiceUrl + "/api/v1/movies/batch";
            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.APPLICATION_JSON);
            HttpEntity<List<Long>> entity = new HttpEntity<>(movieIds, headers);
            ResponseEntity<List<MovieDTO>> response = restTemplate.exchange(
                    url,
                    HttpMethod.POST,
                    entity,
                    new ParameterizedTypeReference<List<MovieDTO>>() {}
            );
            return response.getBody() != null ? response.getBody() : Collections.emptyList();
        } catch (Exception e) {
            // Fallback: gọi từng id nếu batch endpoint tạm thời gặp sự cố
            return movieIds.stream()
                    .map(this::getMovieById)
                    .filter(java.util.Objects::nonNull)
                    .toList();
        }
    }

    public boolean movieExists(Long movieId) {
        if (movieId == null || movieId <= 0) {
            return false;
        }
        try {
            String url = movieServiceUrl + "/api/v1/movies/" + movieId;
            MovieDTO movie = restTemplate.getForObject(url, MovieDTO.class);
            return movie != null && movie.getId() != null;
        } catch (HttpClientErrorException.NotFound e) {
            return false;
        } catch (ResourceAccessException e) {
            return true; // Fallback: allow rating if movie service is unreachable
        } catch (Exception e) {
            return false;
        }
    }
}
