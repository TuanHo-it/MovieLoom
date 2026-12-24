package com.moviestream.movie_service.service.impl;

import com.moviestream.movie_service.config.RedisCacheConfig;
import com.moviestream.movie_service.dto.MovieDTO;
import com.moviestream.movie_service.entity.Movie;
import com.moviestream.movie_service.repository.MovieRepository;
import com.moviestream.movie_service.repository.MovieSpecification;
import com.moviestream.movie_service.service.MovieSearchSupport;
import com.moviestream.movie_service.service.MovieService;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Service
public class MovieServiceImpl implements MovieService {

    private final MovieRepository movieRepository;

    public MovieServiceImpl(MovieRepository movieRepository) {
        this.movieRepository = movieRepository;
    }

    @Override
    @Cacheable(value = RedisCacheConfig.CACHE_DETAIL, key = "#id")
    public MovieDTO getMovieById(Long id) {
        Movie movie = movieRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Movie not found with id: " + id));
        return MovieDTO.fromEntity(movie);
    }

    @Override
    @Cacheable(value = RedisCacheConfig.CACHE_TOP10, key = "'all'")
    public List<MovieDTO> getTop10Movies() {
        return movieRepository.findTop10ByOrderByPopularityDesc()
                .stream()
                .map(MovieDTO::fromEntity)
                .collect(Collectors.toList());
    }

    @Override
    @Cacheable(value = RedisCacheConfig.CACHE_UPCOMING, key = "'all'")
    public List<MovieDTO> getUpcomingMovies() {
        Specification<Movie> upcomingSpec = MovieSpecification.filterMovies(null, null, "upcoming");
        Sort sort = Sort.by(Sort.Direction.DESC, "releaseDate");
        return movieRepository.findAll(upcomingSpec, sort)
                .stream()
                .map(MovieDTO::fromEntity)
                .collect(Collectors.toList());
    }

    @Override
    public Page<MovieDTO> searchMovies(String keyword, int page, int size) {
        return getAllMovies(keyword, null, null, "relevance", "desc", page, size);
    }

    @Override
    public Map<String, Object> getSearchSuggestions(String keyword, int limit) {
        List<Movie> catalog = movieRepository.findAll();
        return MovieSearchSupport.buildSuggestions(catalog, keyword, limit);
    }

    @Override
    public Page<MovieDTO> getMoviesByGenre(String genre, int page, int size) {
        Pageable pageable = PageRequest.of(page, size);
        return movieRepository.findByGenre(genre, pageable)
                .map(MovieDTO::fromEntity);
    }

    @Override
    public Page<MovieDTO> getAllMovies(String keyword, String genre, String status, String sortBy, String order, int page, int size) {
        int safePage = Math.max(0, page);
        int safeSize = Math.max(1, size);
        boolean hasKeyword = StringUtils.hasText(keyword);

        // Khi co tu khoa tim kiem, su dung bo cham diem thong minh (ho tro khong dau, the loai Viet-Anh, sai chinh ta nhe)
        if (hasKeyword) {
            Specification<Movie> filterSpec = MovieSpecification.filterMovies(null, genre, status);
            List<Movie> candidates = movieRepository.findAll(filterSpec, Sort.by(Sort.Direction.DESC, "popularity"));

            List<MovieSearchSupport.ScoredMovie> scored = new ArrayList<>();
            for (Movie candidate : candidates) {
                double s = MovieSearchSupport.scoreMovie(candidate, keyword);
                if (s > 0.0) {
                    scored.add(new MovieSearchSupport.ScoredMovie(candidate, s));
                }
            }

            String effectiveSort = StringUtils.hasText(sortBy) ? sortBy.trim().toLowerCase() : "relevance";
            boolean asc = "asc".equalsIgnoreCase(order);
            scored.sort(buildScoredComparator(effectiveSort, asc));

            int total = scored.size();
            int fromIndex = Math.min(safePage * safeSize, total);
            int toIndex = Math.min(fromIndex + safeSize, total);
            List<MovieDTO> pageContent = scored.subList(fromIndex, toIndex)
                    .stream()
                    .map(sm -> MovieDTO.fromEntity(sm.movie()))
                    .toList();

            return new PageImpl<>(pageContent, PageRequest.of(safePage, safeSize), total);
        }

        String sortProperty = resolveSortProperty(sortBy);
        Sort.Direction direction = "asc".equalsIgnoreCase(order) ? Sort.Direction.ASC : Sort.Direction.DESC;
        Sort sort = Sort.by(direction, sortProperty);

        if (!"title".equals(sortProperty)) {
            sort = sort.and(Sort.by(Sort.Direction.DESC, "id"));
        }

        Pageable pageable = PageRequest.of(safePage, safeSize, sort);
        Specification<Movie> spec = MovieSpecification.filterMovies(null, genre, status);

        return movieRepository.findAll(spec, pageable).map(MovieDTO::fromEntity);
    }

    private String resolveSortProperty(String sortBy) {
        if (!StringUtils.hasText(sortBy)) {
            return "popularity";
        }
        return switch (sortBy.trim().toLowerCase()) {
            case "voteaverage", "rating", "vote_average" -> "voteAverage";
            case "releasedate", "date", "release_date" -> "releaseDate";
            case "title" -> "title";
            default -> "popularity";
        };
    }

    private Comparator<MovieSearchSupport.ScoredMovie> buildScoredComparator(String sortBy, boolean asc) {
        Comparator<MovieSearchSupport.ScoredMovie> primary = switch (sortBy) {
            case "voteaverage", "rating", "vote_average" -> Comparator.comparingDouble(
                    sm -> sm.movie().getVoteAverage() != null ? sm.movie().getVoteAverage() : 0.0
            );
            case "releasedate", "date", "release_date" -> Comparator.comparing(
                    sm -> sm.movie().getReleaseDate() != null ? sm.movie().getReleaseDate() : LocalDate.MIN
            );
            case "title" -> Comparator.comparing(
                    sm -> sm.movie().getTitle() != null ? sm.movie().getTitle().toLowerCase() : ""
            );
            case "popularity" -> Comparator.comparingDouble(
                    sm -> sm.movie().getPopularity() != null ? sm.movie().getPopularity() : 0.0
            );
            default -> Comparator.comparingDouble(MovieSearchSupport.ScoredMovie::score);
        };

        if (!asc) {
            primary = primary.reversed();
        }

        return primary
                .thenComparing(Comparator.comparingDouble(MovieSearchSupport.ScoredMovie::score).reversed())
                .thenComparing((a, b) -> Long.compare(
                        b.movie().getId() != null ? b.movie().getId() : 0L,
                        a.movie().getId() != null ? a.movie().getId() : 0L
                ));
    }

    @Override
    public List<String> getAvailableGenres() {
        return List.of(
                "Action", "Adventure", "Animation", "Comedy", "Crime",
                "Documentary", "Drama", "Family", "Fantasy", "History",
                "Horror", "Music", "Mystery", "Romance", "Science Fiction",
                "Thriller", "War", "Western"
        );
    }

    @Override
    public List<MovieDTO> getMoviesByActor(String actorName) {
        return movieRepository.findByActorName(actorName)
                .stream()
                .map(MovieDTO::fromEntity)
                .collect(Collectors.toList());
    }
}
