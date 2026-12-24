package com.moviestream.movie_service.service;

import com.moviestream.movie_service.dto.MovieDTO;
import org.springframework.data.domain.Page;

import java.util.List;
import java.util.Map;

public interface MovieService {
    MovieDTO getMovieById(Long id);
    List<MovieDTO> getTop10Movies();
    List<MovieDTO> getUpcomingMovies();
    Page<MovieDTO> searchMovies(String keyword, int page, int size);
    Map<String, Object> getSearchSuggestions(String keyword, int limit);
    Page<MovieDTO> getMoviesByGenre(String genre, int page, int size);
    Page<MovieDTO> getAllMovies(String keyword, String genre, String status, String sortBy, String order, int page, int size);
    List<String> getAvailableGenres();
    List<MovieDTO> getMoviesByActor(String actorName);
}
