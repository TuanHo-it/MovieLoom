package com.moviestream.backend_service.service;

import com.moviestream.backend_service.dto.MovieDTO;
import org.springframework.data.domain.Page;

import java.util.List;

public interface MovieService {
    MovieDTO getMovieById(Long id);
    List<MovieDTO> getTop10Movies();
    List<MovieDTO> getUpcomingMovies();
    Page<MovieDTO> searchMovies(String keyword, int page, int size);
    Page<MovieDTO> getMoviesByGenre(String genre, int page, int size);
}