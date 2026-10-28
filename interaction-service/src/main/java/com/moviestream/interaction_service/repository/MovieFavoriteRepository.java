package com.moviestream.interaction_service.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

import com.moviestream.interaction_service.entity.MovieFavorite;

public interface MovieFavoriteRepository extends JpaRepository<MovieFavorite, Long> {

    List<MovieFavorite> findByUserIdOrderByAddedAtDesc(Long userId);

    Optional<MovieFavorite> findByUserIdAndMovieId(Long userId, Long movieId);

    void deleteByUserIdAndMovieId(Long userId, Long movieId);

    long countByUserId(Long userId);
}
