package com.moviestream.interaction_service.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import com.moviestream.interaction_service.entity.MovieRating;

public interface MovieRatingRepository extends JpaRepository<MovieRating, Long> {

    Optional<MovieRating> findByUserIdAndMovieId(Long userId, Long movieId);

    long countByMovieId(Long movieId);

    @Query("""
        select avg(r.score)
        from MovieRating r
        where r.movieId = :movieId
    """)
    Double findAverageScoreByMovieId(Long movieId);

    List<MovieRating> findAllByUserId(Long userId);

    List<MovieRating> findAllByMovieId(Long movieId);
}
