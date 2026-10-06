package com.moviestream.backend_service.controller;

import java.util.List;
import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.moviestream.backend_service.dto.MovieDTO;
import com.moviestream.backend_service.entity.MovieFavorite;
import com.moviestream.backend_service.entity.WatchHistory;
import com.moviestream.backend_service.entity.WatchList;
import com.moviestream.backend_service.repository.MovieRepository;
import com.moviestream.backend_service.repository.UserRepository;
import com.moviestream.backend_service.service.UserMovieService;

@RestController
@RequestMapping("/api/v1/user")
@CrossOrigin(origins = "*")
public class UserMovieController {

    private final UserMovieService userMovieService;
    private final UserRepository userRepository;
    private final MovieRepository movieRepository;

    public UserMovieController(UserMovieService userMovieService, UserRepository userRepository, MovieRepository movieRepository) {
        this.userMovieService = userMovieService;
        this.userRepository = userRepository;
        this.movieRepository = movieRepository;
    }

    // ── Watchlist ─────────────────────────────────────────────────────

    @PostMapping("/watchlist/add")
    public ResponseEntity<?> addToWatchlist(@RequestBody Map<String, Long> request, Authentication auth) {
        Long userId = getUserIdFromAuth(auth);
        Long movieId = request.get("movieId");
        userMovieService.addToWatchlist(userId, movieId);
        return ResponseEntity.ok(Map.of("message", "Đã thêm vào watchlist"));
    }

    @PostMapping("/watchlist/remove")
    public ResponseEntity<?> removeFromWatchlist(@RequestBody Map<String, Long> request, Authentication auth) {
        Long userId = getUserIdFromAuth(auth);
        Long movieId = request.get("movieId");
        userMovieService.removeFromWatchlist(userId, movieId);
        return ResponseEntity.ok(Map.of("message", "Đã xóa khỏi watchlist"));
    }

    @GetMapping("/watchlist")
    public ResponseEntity<List<MovieDTO>> getWatchlist(Authentication auth) {
        Long userId = getUserIdFromAuth(auth);
        List<WatchList> watchlist = userMovieService.getUserWatchlist(userId);
        List<MovieDTO> movies = watchlist.stream()
                .map(w -> movieRepository.findById(w.getMovieId()).orElse(null))
                .filter(m -> m != null)
                .map(MovieDTO::fromEntity)
                .toList();
        return ResponseEntity.ok(movies);
    }

    @GetMapping("/watchlist/check/{movieId}")
    public ResponseEntity<Map<String, Boolean>> checkInWatchlist(@PathVariable Long movieId, Authentication auth) {
        Long userId = getUserIdFromAuth(auth);
        boolean inWatchlist = userMovieService.isInWatchlist(userId, movieId);
        return ResponseEntity.ok(Map.of("inWatchlist", inWatchlist));
    }

    // ── Watch History ─────────────────────────────────────────────────

    @PostMapping("/watch-history/mark")
    public ResponseEntity<?> markAsWatched(@RequestBody Map<String, Long> request, Authentication auth) {
        Long userId = getUserIdFromAuth(auth);
        Long movieId = request.get("movieId");
        userMovieService.markAsWatched(userId, movieId);
        return ResponseEntity.ok(Map.of("message", "Đã đánh dấu là đã xem"));
    }

    @PostMapping("/watch-history/remove")
    public ResponseEntity<?> removeFromWatchHistory(@RequestBody Map<String, Long> request, Authentication auth) {
        Long userId = getUserIdFromAuth(auth);
        Long movieId = request.get("movieId");
        userMovieService.removeFromWatchHistory(userId, movieId);
        return ResponseEntity.ok(Map.of("message", "Đã xóa khỏi lịch sử"));
    }

    @GetMapping("/watch-history")
    public ResponseEntity<List<MovieDTO>> getWatchHistory(Authentication auth) {
        Long userId = getUserIdFromAuth(auth);
        List<WatchHistory> history = userMovieService.getUserWatchHistory(userId);
        List<MovieDTO> movies = history.stream()
                .map(h -> movieRepository.findById(h.getMovieId()).orElse(null))
                .filter(m -> m != null)
                .map(MovieDTO::fromEntity)
                .toList();
        return ResponseEntity.ok(movies);
    }

    @GetMapping("/watch-history/check/{movieId}")
    public ResponseEntity<Map<String, Boolean>> checkInWatchHistory(@PathVariable Long movieId, Authentication auth) {
        Long userId = getUserIdFromAuth(auth);
        boolean inHistory = userMovieService.isInWatchHistory(userId, movieId);
        return ResponseEntity.ok(Map.of("inWatchHistory", inHistory));
    }

    // ── Favorites (Phim yêu thích) ───────────────────────────────────

    @PostMapping("/favorites/add")
    public ResponseEntity<?> addToFavorites(@RequestBody Map<String, Long> request, Authentication auth) {
        Long userId = getUserIdFromAuth(auth);
        Long movieId = request.get("movieId");
        userMovieService.addToFavorites(userId, movieId);
        return ResponseEntity.ok(Map.of("message", "Đã thêm vào danh sách yêu thích"));
    }

    @PostMapping("/favorites/remove")
    public ResponseEntity<?> removeFromFavorites(@RequestBody Map<String, Long> request, Authentication auth) {
        Long userId = getUserIdFromAuth(auth);
        Long movieId = request.get("movieId");
        userMovieService.removeFromFavorites(userId, movieId);
        return ResponseEntity.ok(Map.of("message", "Đã xóa khỏi danh sách yêu thích"));
    }

    @GetMapping("/favorites")
    public ResponseEntity<List<MovieDTO>> getFavorites(Authentication auth) {
        Long userId = getUserIdFromAuth(auth);
        List<MovieFavorite> favorites = userMovieService.getUserFavorites(userId);
        List<MovieDTO> movies = favorites.stream()
                .map(f -> movieRepository.findById(f.getMovieId()).orElse(null))
                .filter(m -> m != null)
                .map(MovieDTO::fromEntity)
                .toList();
        return ResponseEntity.ok(movies);
    }

    @GetMapping("/favorites/check/{movieId}")
    public ResponseEntity<Map<String, Boolean>> checkInFavorites(@PathVariable Long movieId, Authentication auth) {
        Long userId = getUserIdFromAuth(auth);
        boolean inFavorites = userMovieService.isInFavorites(userId, movieId);
        return ResponseEntity.ok(Map.of("inFavorites", inFavorites));
    }

    // ── Helper ────────────────────────────────────────────────────────

    private Long getUserIdFromAuth(Authentication auth) {
        return userRepository.findByEmailIgnoreCase(auth.getName())
                .map(u -> u.getId())
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
    }
}

