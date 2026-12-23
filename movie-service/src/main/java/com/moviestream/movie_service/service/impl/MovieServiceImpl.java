    package com.moviestream.movie_service.service.impl;

    import com.moviestream.movie_service.config.RedisCacheConfig;
    import com.moviestream.movie_service.dto.MovieDTO;
    import com.moviestream.movie_service.entity.Movie;
    import com.moviestream.movie_service.repository.MovieRepository;
    import com.moviestream.movie_service.service.MovieService;
    import org.springframework.cache.annotation.Cacheable;
    import org.springframework.data.domain.Page;
    import org.springframework.data.domain.PageRequest;
    import org.springframework.data.domain.Pageable;
    import org.springframework.http.HttpStatus;
    import org.springframework.stereotype.Service;
    import org.springframework.web.server.ResponseStatusException;

    import java.time.LocalDate;
    import java.util.List;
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
            org.springframework.data.jpa.domain.Specification<Movie> upcomingSpec =
                    com.moviestream.movie_service.repository.MovieSpecification.filterMovies(null, null, "upcoming");
            org.springframework.data.domain.Sort sort =
                    org.springframework.data.domain.Sort.by(org.springframework.data.domain.Sort.Direction.DESC, "releaseDate");
            return movieRepository.findAll(upcomingSpec, sort)
                    .stream()
                    .map(MovieDTO::fromEntity)
                    .collect(Collectors.toList());
        }

        @Override
        public Page<MovieDTO> searchMovies(String keyword, int page, int size) {
            Pageable pageable = PageRequest.of(page, size);
            return movieRepository.searchMovies(keyword, pageable)
                    .map(MovieDTO::fromEntity);
        }

        @Override
        public Page<MovieDTO> getMoviesByGenre(String genre, int page, int size) {
            Pageable pageable = PageRequest.of(page, size);
            return movieRepository.findByGenre(genre, pageable)
                    .map(MovieDTO::fromEntity);
        }

        @Override
        public Page<MovieDTO> getAllMovies(String keyword, String genre, String status, String sortBy, String order, int page, int size) {
            String sortProperty = "popularity";
            if (org.springframework.util.StringUtils.hasText(sortBy)) {
                switch (sortBy.toLowerCase()) {
                    case "voteaverage", "rating", "vote_average" -> sortProperty = "voteAverage";
                    case "releasedate", "date", "release_date" -> sortProperty = "releaseDate";
                    case "title" -> sortProperty = "title";
                    default -> sortProperty = "popularity";
                }
            }

            org.springframework.data.domain.Sort.Direction direction = 
                    "asc".equalsIgnoreCase(order) ? org.springframework.data.domain.Sort.Direction.ASC : org.springframework.data.domain.Sort.Direction.DESC;
            org.springframework.data.domain.Sort sort = org.springframework.data.domain.Sort.by(direction, sortProperty);

            if (!"title".equals(sortProperty)) {
                sort = sort.and(org.springframework.data.domain.Sort.by(org.springframework.data.domain.Sort.Direction.DESC, "id"));
            }

            Pageable pageable = PageRequest.of(Math.max(0, page), Math.max(1, size), sort);
            org.springframework.data.jpa.domain.Specification<Movie> spec = 
                    com.moviestream.movie_service.repository.MovieSpecification.filterMovies(keyword, genre, status);

            return movieRepository.findAll(spec, pageable).map(MovieDTO::fromEntity);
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
