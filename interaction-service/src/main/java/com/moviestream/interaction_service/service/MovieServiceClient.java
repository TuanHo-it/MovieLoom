package com.moviestream.interaction_service.service;

import com.moviestream.interaction_service.dto.MovieDTO;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;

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

    public boolean movieExists(Long movieId) {
        try {
            String url = movieServiceUrl + "/api/v1/movies/" + movieId;
            MovieDTO movie = restTemplate.getForObject(url, MovieDTO.class);
            return movie != null && movie.getId() != null;
        } catch (Exception e) {
            return true; // Fallback: allow rating if movie service is unreachable
        }
    }
}

