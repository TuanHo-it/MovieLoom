package com.moviestream.movie_service.controller;

import com.moviestream.movie_service.repository.MovieSpecification;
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

    // Lay danh sach phim co phan trang, loc va sap xep
    @GetMapping
    public ResponseEntity<Page<MovieDTO>> getAllMovies(
            @RequestParam(value = "keyword", required = false) String keyword,
            @RequestParam(value = "genre", required = false) String genre,
            @RequestParam(value = "status", required = false) String status,
            @RequestParam(value = "sortBy", required = false) String sortBy,
            @RequestParam(value = "order", defaultValue = "desc") String order,
            @RequestParam(value = "page", defaultValue = "0") int page,
            @RequestParam(value = "size", defaultValue = "18") int size) {
        return ResponseEntity.ok(movieService.getAllMovies(keyword, genre, status, sortBy, order, page, size));
    }

    // Kiểm tra trực tiếp danh mục trước khi mở bán, kể cả khi lịch chiếu đã được lưu đệm.
    @GetMapping("/{id}/bookable")
    public boolean isBookable(@PathVariable Long id) {
        var released = MovieSpecification.filterMovies(null, null, "released");
        return movieRepository.exists(released.and((root, query, cb) -> cb.equal(root.get("id"), id)));
    }

    // Lay danh sach the loai phim
    @GetMapping("/genres")
    public ResponseEntity<List<String>> getGenres() {
        return ResponseEntity.ok(movieService.getAvailableGenres());
    }

    // Lay chi tiet phim theo id
    @GetMapping("/{id}")
    public ResponseEntity<MovieDTO> getMovieDetail(@PathVariable Long id) {
        return ResponseEntity.ok(movieService.getMovieById(id));
    }

    // Lay danh sach phim theo mang id de tranh goi N+1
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

    // Lay top 10 phim thinh hanh
    @GetMapping("/top10")
    public ResponseEntity<List<MovieDTO>> getTop10() {
        return ResponseEntity.ok(movieService.getTop10Movies());
    }

    // Lay danh sach phim sap chieu
    @GetMapping("/upcoming")
    public ResponseEntity<List<MovieDTO>> getUpcoming() {
        // Bản sao có thể còn hiệu lực sau nửa đêm, khi một phim vừa phát hành.
        return ResponseEntity.ok(movieService.getUpcomingMovies().stream()
                .filter(movie -> "upcoming".equals(movie.getStatus()))
                .toList());
    }

    // Tim kiem phim theo tu khoa
    @GetMapping("/search")
    public ResponseEntity<Page<MovieDTO>> search(
            @RequestParam("q") String keyword,
            @RequestParam(value = "page", defaultValue = "0") int page,
            @RequestParam(value = "size", defaultValue = "10") int size) {
        return ResponseEntity.ok(movieService.searchMovies(keyword, page, size));
    }

    // Goi y tim kiem truc tiep (phim, dien vien / dao dien, the loai) khi nguoi dung dang go
    @GetMapping("/suggestions")
    public ResponseEntity<Map<String, Object>> getSuggestions(
            @RequestParam(value = "q", defaultValue = "") String query,
            @RequestParam(value = "limit", defaultValue = "8") int limit) {
        return ResponseEntity.ok(movieService.getSearchSuggestions(query, limit));
    }

    // Tim danh sach phim theo ten dien vien
    @GetMapping("/by-actor")
    public ResponseEntity<List<MovieDTO>> getMoviesByActor(@RequestParam("name") String name) {
        return ResponseEntity.ok(movieService.getMoviesByActor(name));
    }

    // Lay thong ke tong so phim va phim moi nhat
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
