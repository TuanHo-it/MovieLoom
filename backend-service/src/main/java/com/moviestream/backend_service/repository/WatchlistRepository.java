package com.moviestream.backend_service.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

import com.moviestream.backend_service.entity.WatchList;

public interface WatchlistRepository extends JpaRepository<WatchList, Long> {

    List<WatchList> findByUserIdOrderByAddedAtDesc(Long userId);

    Optional<WatchList> findByUserIdAndMovieId(Long userId, Long movieId);

    void deleteByUserIdAndMovieId(Long userId, Long movieId);
}
