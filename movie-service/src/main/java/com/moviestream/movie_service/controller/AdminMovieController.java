package com.moviestream.movie_service.controller;

import com.moviestream.movie_service.service.ReleaseCalendar;
import com.moviestream.movie_service.config.RedisCacheConfig;
import com.moviestream.movie_service.dto.MovieDTO;
import com.moviestream.movie_service.entity.Movie;
import com.moviestream.movie_service.repository.MovieRepository;
import com.moviestream.movie_service.repository.MovieSpecification;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Caching;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.Objects;

@Tag(name = "Admin Movie Management", description = "Quản trị danh mục phim")
@RestController
@RequestMapping("/api/v1/admin/movies")
public class AdminMovieController {

    private static final Logger log = LoggerFactory.getLogger(AdminMovieController.class);

    private final MovieRepository movieRepository;
    private final RecommendationController recommendationController;

    public AdminMovieController(MovieRepository movieRepository) {
        this(movieRepository, null);
    }

    @Autowired
    public AdminMovieController(MovieRepository movieRepository, RecommendationController recommendationController) {
        this.movieRepository = movieRepository;
        this.recommendationController = recommendationController;
    }

    @GetMapping
    public ResponseEntity<Page<MovieDTO>> listMovies(
            @RequestParam(value = "keyword", required = false) String keyword,
            @RequestParam(value = "genre", required = false) String genre,
            @RequestParam(value = "page", defaultValue = "0") int page,
            @RequestParam(value = "size", defaultValue = "20") int size) {

        Pageable pageable = PageRequest.of(page, size, Sort.by(Sort.Direction.DESC, "createdAt"));
        var spec = MovieSpecification.filterMovies(keyword, genre, null);
        Page<MovieDTO> result = movieRepository.findAll(spec, pageable).map(MovieDTO::fromEntity);
        return ResponseEntity.ok(result);
    }

    @PostMapping
    @Caching(evict = {
            @CacheEvict(value = RedisCacheConfig.CACHE_TOP10, allEntries = true),
            @CacheEvict(value = RedisCacheConfig.CACHE_UPCOMING, allEntries = true)
    })
    public ResponseEntity<MovieDTO> createMovie(@RequestBody MovieDTO request) {
        Movie movie = new Movie();
        applyDtoToEntity(request, movie);
        if (movie.getId() == null || movie.getId() <= 0) {
            movie.setId(generateNextMovieId());
        }
        Movie saved = movieRepository.save(movie);
        syncSavedMovieSafely(saved);
        return ResponseEntity.status(HttpStatus.CREATED).body(MovieDTO.fromEntity(saved));
    }

    @PutMapping("/{id}")
    @Caching(evict = {
            @CacheEvict(value = RedisCacheConfig.CACHE_TOP10, allEntries = true),
            @CacheEvict(value = RedisCacheConfig.CACHE_UPCOMING, allEntries = true),
            @CacheEvict(value = RedisCacheConfig.CACHE_DETAIL, key = "#id")
    })
    public ResponseEntity<MovieDTO> updateMovie(@PathVariable Long id, @RequestBody MovieDTO request) {
        Movie movie = movieRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("Movie not found: " + id));
        request.setId(id);
        applyDtoToEntity(request, movie);
        Movie saved = movieRepository.save(movie);
        syncSavedMovieSafely(saved);
        return ResponseEntity.ok(MovieDTO.fromEntity(saved));
    }

    private synchronized Long generateNextMovieId() {
        Long maxId = null;
        Page<Movie> topPage = movieRepository.findAll(
                PageRequest.of(0, 1, Sort.by(Sort.Direction.DESC, "id"))
        );
        if (topPage != null && !topPage.isEmpty()) {
            maxId = topPage.getContent().stream()
                    .map(Movie::getId)
                    .filter(Objects::nonNull)
                    .max(Long::compareTo)
                    .orElse(null);
        }
        long candidate = (maxId != null && maxId > 0) ? (maxId + 1L) : Math.max(System.currentTimeMillis() / 1000L, 1L);
        while (movieRepository.existsById(candidate)) {
            candidate++;
        }
        return candidate;
    }

    private void syncSavedMovieSafely(Movie saved) {
        if (recommendationController == null || saved == null) {
            return;
        }
        try {
            recommendationController.syncSingleMovieToAi(saved);
        } catch (Exception ex) {
            log.warn("Không thể đồng bộ phim id={} sang AI Service (MySQL đã lưu thành công): {}",
                    saved.getId(), ex.getMessage());
        }
    }

    @DeleteMapping("/{id}")
    @Caching(evict = {
            @CacheEvict(value = RedisCacheConfig.CACHE_TOP10, allEntries = true),
            @CacheEvict(value = RedisCacheConfig.CACHE_UPCOMING, allEntries = true),
            @CacheEvict(value = RedisCacheConfig.CACHE_DETAIL, key = "#id")
    })
    public ResponseEntity<?> deleteMovie(@PathVariable Long id) {
        if (!movieRepository.existsById(id)) {
            return ResponseEntity.notFound().build();
        }
        movieRepository.deleteById(id);
        return ResponseEntity.ok(Map.of("message", "Đã xóa phim id=" + id));
    }

    // Sao chep du lieu tu DTO sang Entity
    private void applyDtoToEntity(MovieDTO dto, Movie movie) {
        if (dto.getId() != null) movie.setId(dto.getId());
        if (dto.getTitle() != null) movie.setTitle(dto.getTitle());
        if (dto.getOriginalTitle() != null) movie.setOriginalTitle(dto.getOriginalTitle());
        if (dto.getOverview() != null) movie.setOverview(dto.getOverview());
        if (dto.getReleaseDate() != null) movie.setReleaseDate(dto.getReleaseDate());
        if (dto.getRuntime() != null) movie.setRuntime(dto.getRuntime());
        if (dto.getVoteAverage() != null) movie.setVoteAverage(dto.getVoteAverage());
        if (dto.getVoteCount() != null) movie.setVoteCount(dto.getVoteCount());
        if (dto.getPopularity() != null) movie.setPopularity(dto.getPopularity());
        if (dto.getPosterPath() != null) movie.setPosterPath(dto.getPosterPath());
        if (dto.getBackdropPath() != null) movie.setBackdropPath(dto.getBackdropPath());
        if (dto.getTrailerYoutubeKey() != null) movie.setTrailerYoutubeKey(dto.getTrailerYoutubeKey());
        if (dto.getDirector() != null) movie.setDirector(dto.getDirector());
        if (dto.getTopCast() != null) movie.setTopCast(dto.getTopCast());
        if (dto.getGenresText() != null) movie.setGenresText(dto.getGenresText());
        String status = dto.getStatus();
        movie.setStatus(ReleaseCalendar.status(movie.getReleaseDate(), status == null ? movie.getStatus() : status));
    }
}

