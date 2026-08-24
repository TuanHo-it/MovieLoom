    package com.moviestream.backend_service.service.impl;

    import com.moviestream.backend_service.dto.MovieDTO;
    import com.moviestream.backend_service.entity.Movie;
    import com.moviestream.backend_service.repository.MovieRepository;
    import com.moviestream.backend_service.service.MovieService;
    import org.springframework.data.domain.Page;
    import org.springframework.data.domain.PageRequest;
    import org.springframework.data.domain.Pageable;
    import org.springframework.stereotype.Service;

    import java.util.List;
    import java.util.stream.Collectors;

    @Service
    public class MovieServiceImpl implements MovieService {

        private final MovieRepository movieRepository;

        public MovieServiceImpl(MovieRepository movieRepository) {
            this.movieRepository = movieRepository;
        }

        @Override
        public MovieDTO getMovieById(Long id) {
            Movie movie = movieRepository.findById(id)
                    .orElseThrow(() -> new RuntimeException("Movie not found with id: " + id));
            return MovieDTO.fromEntity(movie);
        }

        @Override
        public List<MovieDTO> getTop10Movies() {
            return movieRepository.findTop10ByOrderByPopularityDesc()
                    .stream()
                    .map(MovieDTO::fromEntity)
                    .collect(Collectors.toList());
        }

        @Override
        public List<MovieDTO> getUpcomingMovies() {
            return movieRepository.findByStatusOrderByReleaseDateDesc("upcoming")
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
    }