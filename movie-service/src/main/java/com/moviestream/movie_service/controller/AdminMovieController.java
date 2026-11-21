package com.moviestream.movie_service.controller;

import com.moviestream.movie_service.dto.MovieDTO;
import com.moviestream.movie_service.entity.Movie;
import com.moviestream.movie_service.repository.MovieRepository;
import com.moviestream.movie_service.repository.MovieSpecification;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@Tag(name = "Admin Movie Management", description = "Quản trị danh mục phim")
@RestController
@RequestMapping("/api/v1/admin/movies")
public class AdminMovieController {

    private final MovieRepository movieRepository;

    public AdminMovieController(MovieRepository movieRepository) {
        this.movieRepository = movieRepository;
    }

    // GET /api/v1/admin/movies?keyword=&genre=&page=0&size=20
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

    // POST /api/v1/admin/movies
    @PostMapping
    public ResponseEntity<MovieDTO> createMovie(@RequestBody MovieDTO request) {
        Movie movie = new Movie();
        applyDtoToEntity(request, movie);
        Movie saved = movieRepository.save(movie);
        return ResponseEntity.status(HttpStatus.CREATED).body(MovieDTO.fromEntity(saved));
    }

    // PUT /api/v1/admin/movies/{id}
    @PutMapping("/{id}")
    public ResponseEntity<MovieDTO> updateMovie(@PathVariable Long id, @RequestBody MovieDTO request) {
        Movie movie = movieRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("Movie not found: " + id));
        applyDtoToEntity(request, movie);
        Movie saved = movieRepository.save(movie);
        return ResponseEntity.ok(MovieDTO.fromEntity(saved));
    }

    // DELETE /api/v1/admin/movies/{id}
    @DeleteMapping("/{id}")
    public ResponseEntity<?> deleteMovie(@PathVariable Long id) {
        if (!movieRepository.existsById(id)) {
            return ResponseEntity.notFound().build();
        }
        movieRepository.deleteById(id);
        return ResponseEntity.ok(Map.of("message", "Đã xóa phim id=" + id));
    }

    // Helper: copy DTO fields → Entity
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
        if (dto.getStatus() != null) movie.setStatus(dto.getStatus());
    }
}

