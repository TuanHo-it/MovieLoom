package com.moviestream.backend_service.controller;

import com.moviestream.backend_service.dto.MovieDTO;
import com.moviestream.backend_service.service.MovieService;
import org.springframework.data.domain.Page;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/movies")
@CrossOrigin(origins = "*") // Hoặc cấu hình domain frontend React của bạn
public class MovieController {

    private final MovieService movieService;

    public MovieController(MovieService movieService) {
        this.movieService = movieService;
    }

    // GET /api/v1/movies/{id} -> Cho MovieDetailPage (/movie/:id) và MovieModal
    @GetMapping("/{id}")
    public ResponseEntity<MovieDTO> getMovieDetail(@PathVariable Long id) {
        return ResponseEntity.ok(movieService.getMovieById(id));
    }

    // GET /api/v1/movies/top10 -> Cho Top10Row và Spotlight
    @GetMapping("/top10")
    public ResponseEntity<List<MovieDTO>> getTop10() {
        return ResponseEntity.ok(movieService.getTop10Movies());
    }

    // GET /api/v1/movies/upcoming
    @GetMapping("/upcoming")
    public ResponseEntity<List<MovieDTO>> getUpcoming() {
        return ResponseEntity.ok(movieService.getUpcomingMovies());
    }

    // GET /api/v1/movies/search?q=avatar&page=0&size=10 -> Cho thanh ⌘K và trang /search
    @GetMapping("/search")
    public ResponseEntity<Page<MovieDTO>> search(
            @RequestParam("q") String keyword,
            @RequestParam(value = "page", defaultValue = "0") int page,
            @RequestParam(value = "size", defaultValue = "10") int size) {
        return ResponseEntity.ok(movieService.searchMovies(keyword, page, size));
    }
}