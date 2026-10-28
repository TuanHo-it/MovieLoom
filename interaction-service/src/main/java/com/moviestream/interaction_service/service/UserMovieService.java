package com.moviestream.interaction_service.service;

import java.util.List;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.moviestream.interaction_service.entity.MovieFavorite;
import com.moviestream.interaction_service.entity.WatchHistory;
import com.moviestream.interaction_service.entity.WatchList;
import com.moviestream.interaction_service.repository.MovieFavoriteRepository;
import com.moviestream.interaction_service.repository.WatchHistoryRepository;
import com.moviestream.interaction_service.repository.WatchlistRepository;

@Service
public class UserMovieService {

    private final WatchlistRepository watchlistRepository;
    private final WatchHistoryRepository watchHistoryRepository;
    private final MovieFavoriteRepository movieFavoriteRepository;

    public UserMovieService(WatchlistRepository watchlistRepository,
                            WatchHistoryRepository watchHistoryRepository,
                            MovieFavoriteRepository movieFavoriteRepository) {
        this.watchlistRepository = watchlistRepository;
        this.watchHistoryRepository = watchHistoryRepository;
        this.movieFavoriteRepository = movieFavoriteRepository;
    }

    // ── Watchlist ─────────────────────────────────────────────────────

    public void addToWatchlist(Long userId, Long movieId) {
        if (!watchlistRepository.findByUserIdAndMovieId(userId, movieId).isPresent()) {
            WatchList watchlist = new WatchList();
            watchlist.setUserId(userId);
            watchlist.setMovieId(movieId);
            watchlistRepository.save(watchlist);
        }
    }

    @Transactional
    public void removeFromWatchlist(Long userId, Long movieId) {
        watchlistRepository.deleteByUserIdAndMovieId(userId, movieId);
    }

    public boolean isInWatchlist(Long userId, Long movieId) {
        return watchlistRepository.findByUserIdAndMovieId(userId, movieId).isPresent();
    }

    public List<WatchList> getUserWatchlist(Long userId) {
        return watchlistRepository.findByUserIdOrderByAddedAtDesc(userId);
    }

    // ── Watch History ─────────────────────────────────────────────────

    public void markAsWatched(Long userId, Long movieId) {
        if (!watchHistoryRepository.findByUserIdAndMovieId(userId, movieId).isPresent()) {
            WatchHistory history = new WatchHistory();
            history.setUserId(userId);
            history.setMovieId(movieId);
            watchHistoryRepository.save(history);
        }
    }

    @Transactional
    public void removeFromWatchHistory(Long userId, Long movieId) {
        watchHistoryRepository.deleteByUserIdAndMovieId(userId, movieId);
    }

    public boolean isInWatchHistory(Long userId, Long movieId) {
        return watchHistoryRepository.findByUserIdAndMovieId(userId, movieId).isPresent();
    }

    public List<WatchHistory> getUserWatchHistory(Long userId) {
        return watchHistoryRepository.findByUserIdOrderByWatchedAtDesc(userId);
    }

    // ── Favorites (Phim yêu thích) ───────────────────────────────────

    public void addToFavorites(Long userId, Long movieId) {
        if (!movieFavoriteRepository.findByUserIdAndMovieId(userId, movieId).isPresent()) {
            MovieFavorite favorite = new MovieFavorite();
            favorite.setUserId(userId);
            favorite.setMovieId(movieId);
            movieFavoriteRepository.save(favorite);
        }
    }

    @Transactional
    public void removeFromFavorites(Long userId, Long movieId) {
        movieFavoriteRepository.deleteByUserIdAndMovieId(userId, movieId);
    }

    public boolean isInFavorites(Long userId, Long movieId) {
        return movieFavoriteRepository.findByUserIdAndMovieId(userId, movieId).isPresent();
    }

    public List<MovieFavorite> getUserFavorites(Long userId) {
        return movieFavoriteRepository.findByUserIdOrderByAddedAtDesc(userId);
    }
}

