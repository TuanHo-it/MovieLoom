package com.moviestream.movie_service.controller;

import com.moviestream.movie_service.dto.MovieDTO;
import com.moviestream.movie_service.entity.Movie;
import com.moviestream.movie_service.repository.MovieRepository;
import com.moviestream.movie_service.service.MovieService;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@Tag(name = "Movie Catalog", description = "Danh mục phim")
@RestController
@RequestMapping("/api/v1/movies")
@CrossOrigin(origins = "*")
public class MovieController {

    private final MovieService movieService;
    private final MovieRepository movieRepository;

    public MovieController(MovieService movieService, MovieRepository movieRepository) {
        this.movieService = movieService;
        this.movieRepository = movieRepository;
    }

    // GET /api/v1/movies -> Lấy toàn bộ phim có phân trang, lọc đa tiêu chí, sắp xếp
    @GetMapping
    public ResponseEntity<Page<MovieDTO>> getAllMovies(
            @RequestParam(value = "keyword", required = false) String keyword,
            @RequestParam(value = "genre", required = false) String genre,
            @RequestParam(value = "status", required = false) String status,
            @RequestParam(value = "sortBy", defaultValue = "popularity") String sortBy,
            @RequestParam(value = "order", defaultValue = "desc") String order,
            @RequestParam(value = "page", defaultValue = "0") int page,
            @RequestParam(value = "size", defaultValue = "18") int size) {
        return ResponseEntity.ok(movieService.getAllMovies(keyword, genre, status, sortBy, order, page, size));
    }

    // GET /api/v1/movies/genres -> Danh sách thể loại
    @GetMapping("/genres")
    public ResponseEntity<List<String>> getGenres() {
        return ResponseEntity.ok(movieService.getAvailableGenres());
    }

    // GET /api/v1/movies/{id} -> Cho MovieDetailPage (/movie/:id) và MovieModal
    @GetMapping("/{id}")
    public ResponseEntity<MovieDTO> getMovieDetail(@PathVariable Long id) {
        return ResponseEntity.ok(movieService.getMovieById(id));
    }

    // POST /api/v1/movies/batch -> Lấy danh sách phim theo mảng ID (ngăn ngừa N+1 HTTP calls)
    @PostMapping("/batch")
    public ResponseEntity<List<MovieDTO>> getMoviesByIds(@RequestBody List<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            return ResponseEntity.ok(List.of());
        }
        List<MovieDTO> movies = movieRepository.findAllById(ids)
                .stream()
                .map(MovieDTO::fromEntity)
                .toList();
        return ResponseEntity.ok(movies);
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

    // GET /api/v1/movies/by-actor?name=Tom+Hanks -> Tìm phim có diễn viên này
    @GetMapping("/by-actor")
    public ResponseEntity<List<MovieDTO>> getMoviesByActor(@RequestParam("name") String name) {
        return ResponseEntity.ok(movieService.getMoviesByActor(name));
    }

    // GET /api/v1/movies/stats/summary -> Phục vụ AdminStats API Composition
    @GetMapping("/stats/summary")
    public ResponseEntity<Map<String, Object>> getMovieStats() {
        long totalMovies = movieRepository.count();
        List<MovieDTO> recentMovies = movieRepository
                .findAll(PageRequest.of(0, 5, Sort.by(Sort.Direction.DESC, "createdAt")))
                .getContent()
                .stream()
                .map(MovieDTO::fromEntity)
                .toList();
        return ResponseEntity.ok(Map.of(
                "totalMovies", totalMovies,
                "recentMovies", recentMovies
        ));
    }
}
