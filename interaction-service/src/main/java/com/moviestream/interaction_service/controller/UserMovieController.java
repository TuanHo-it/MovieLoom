package com.moviestream.interaction_service.controller;

import java.util.List;
import java.util.Map;
import java.util.Objects;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.moviestream.interaction_service.dto.MovieDTO;
import com.moviestream.interaction_service.entity.MovieFavorite;
import com.moviestream.interaction_service.entity.WatchHistory;
import com.moviestream.interaction_service.entity.WatchList;
import com.moviestream.interaction_service.service.JwtService;
import com.moviestream.interaction_service.service.MovieServiceClient;
import com.moviestream.interaction_service.service.UserMovieService;
import io.swagger.v3.oas.annotations.tags.Tag;

@Tag(name = "User Movie Interactions", description = "Tương tác người dùng")
@RestController
@RequestMapping({"/api/v1/user", "/api/v1/user-movies"})
@CrossOrigin(origins = "*")
public class UserMovieController {

    private final UserMovieService userMovieService;
    private final MovieServiceClient movieServiceClient;
    private final JwtService jwtService;

    public UserMovieController(
            UserMovieService userMovieService,
            MovieServiceClient movieServiceClient,
            JwtService jwtService
    ) {
        this.userMovieService = userMovieService;
        this.movieServiceClient = movieServiceClient;
        this.jwtService = jwtService;
    }

    // ── Watchlist ─────────────────────────────────────────────────────

    @PostMapping("/watchlist/add")
    public ResponseEntity<?> addToWatchlist(@RequestBody Map<String, Object> request, HttpServletRequest servletRequest, Authentication auth) {
        Long userId = resolveUserId(servletRequest);
        Long movieId = extractMovieId(request);
        userMovieService.addToWatchlist(userId, movieId);
        return ResponseEntity.ok(Map.of("message", "Đã thêm vào watchlist"));
    }

    @PostMapping("/watchlist/remove")
    public ResponseEntity<?> removeFromWatchlist(@RequestBody Map<String, Object> request, HttpServletRequest servletRequest, Authentication auth) {
        Long userId = resolveUserId(servletRequest);
        Long movieId = extractMovieId(request);
        userMovieService.removeFromWatchlist(userId, movieId);
        return ResponseEntity.ok(Map.of("message", "Đã xóa khỏi watchlist"));
    }

    @GetMapping("/watchlist")
    public ResponseEntity<List<MovieDTO>> getWatchlist(HttpServletRequest servletRequest, Authentication auth) {
        Long userId = resolveUserId(servletRequest);
        List<WatchList> watchlist = userMovieService.getUserWatchlist(userId);
        List<Long> movieIds = watchlist.stream().map(WatchList::getMovieId).filter(Objects::nonNull).toList();
        List<MovieDTO> movies = movieServiceClient.getMoviesByIds(movieIds);
        return ResponseEntity.ok(movies);
    }

    @GetMapping("/watchlist/check/{movieId}")
    public ResponseEntity<Map<String, Boolean>> checkInWatchlist(@PathVariable Long movieId, HttpServletRequest servletRequest, Authentication auth) {
        Long userId = resolveUserId(servletRequest);
        boolean inWatchlist = userMovieService.isInWatchlist(userId, movieId);
        return ResponseEntity.ok(Map.of("inWatchlist", inWatchlist));
    }

    // ── Watch History ─────────────────────────────────────────────────

    @PostMapping("/watch-history/mark")
    public ResponseEntity<?> markAsWatched(@RequestBody Map<String, Object> request, HttpServletRequest servletRequest, Authentication auth) {
        Long userId = resolveUserId(servletRequest);
        Long movieId = extractMovieId(request);
        userMovieService.markAsWatched(userId, movieId);
        return ResponseEntity.ok(Map.of("message", "Đã đánh dấu là đã xem"));
    }

    @PostMapping("/watch-history/remove")
    public ResponseEntity<?> removeFromWatchHistory(@RequestBody Map<String, Object> request, HttpServletRequest servletRequest, Authentication auth) {
        Long userId = resolveUserId(servletRequest);
        Long movieId = extractMovieId(request);
        userMovieService.removeFromWatchHistory(userId, movieId);
        return ResponseEntity.ok(Map.of("message", "Đã xóa khỏi lịch sử"));
    }

    @GetMapping("/watch-history")
    public ResponseEntity<List<MovieDTO>> getWatchHistory(HttpServletRequest servletRequest, Authentication auth) {
        Long userId = resolveUserId(servletRequest);
        List<WatchHistory> history = userMovieService.getUserWatchHistory(userId);
        List<Long> movieIds = history.stream().map(WatchHistory::getMovieId).filter(Objects::nonNull).toList();
        List<MovieDTO> movies = movieServiceClient.getMoviesByIds(movieIds);
        return ResponseEntity.ok(movies);
    }

    @GetMapping("/watch-history/check/{movieId}")
    public ResponseEntity<Map<String, Boolean>> checkInWatchHistory(@PathVariable Long movieId, HttpServletRequest servletRequest, Authentication auth) {
        Long userId = resolveUserId(servletRequest);
        boolean inWatchHistory = userMovieService.isInWatchHistory(userId, movieId);
        return ResponseEntity.ok(Map.of("inWatchHistory", inWatchHistory));
    }

    // ── Favorites (Phim yêu thích) ───────────────────────────────────

    @PostMapping("/favorites/add")
    public ResponseEntity<?> addToFavorites(@RequestBody Map<String, Object> request, HttpServletRequest servletRequest, Authentication auth) {
        Long userId = resolveUserId(servletRequest);
        Long movieId = extractMovieId(request);
        userMovieService.addToFavorites(userId, movieId);
        return ResponseEntity.ok(Map.of("message", "Đã thêm vào danh sách yêu thích"));
    }

    @PostMapping("/favorites/remove")
    public ResponseEntity<?> removeFromFavorites(@RequestBody Map<String, Object> request, HttpServletRequest servletRequest, Authentication auth) {
        Long userId = resolveUserId(servletRequest);
        Long movieId = extractMovieId(request);
        userMovieService.removeFromFavorites(userId, movieId);
        return ResponseEntity.ok(Map.of("message", "Đã xóa khỏi danh sách yêu thích"));
    }

    @GetMapping("/favorites")
    public ResponseEntity<List<MovieDTO>> getFavorites(HttpServletRequest servletRequest, Authentication auth) {
        Long userId = resolveUserId(servletRequest);
        List<MovieFavorite> favorites = userMovieService.getUserFavorites(userId);
        List<Long> movieIds = favorites.stream().map(MovieFavorite::getMovieId).filter(Objects::nonNull).toList();
        List<MovieDTO> movies = movieServiceClient.getMoviesByIds(movieIds);
        return ResponseEntity.ok(movies);
    }

    @GetMapping("/favorites/check/{movieId}")
    public ResponseEntity<Map<String, Boolean>> checkInFavorites(@PathVariable Long movieId, HttpServletRequest servletRequest, Authentication auth) {
        Long userId = resolveUserId(servletRequest);
        boolean inFavorites = userMovieService.isInFavorites(userId, movieId);
        return ResponseEntity.ok(Map.of("inFavorites", inFavorites));
    }

    // ── Helpers ───────────────────────────────────────────────────────

    private Long extractMovieId(Map<String, ?> request) {
        if (request == null) {
            throw new IllegalArgumentException("Request body không được để trống");
        }
        Object val = request.get("movieId");
        if (val instanceof Number n) {
            return n.longValue();
        }
        if (val instanceof String s) {
            try {
                return Long.parseLong(s.trim());
            } catch (NumberFormatException ignored) {}
        }
        throw new IllegalArgumentException("Trường 'movieId' không hợp lệ hoặc bị thiếu");
    }

    private Long resolveUserId(HttpServletRequest request) {
        String xUserId = request.getHeader("X-User-Id");
        if (xUserId != null && !xUserId.isBlank()) {
            try {
                return Long.parseLong(xUserId.trim());
            } catch (NumberFormatException ignored) {}
        }
        String authHeader = request.getHeader("Authorization");
        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            Long extracted = jwtService.extractUserId(authHeader.substring(7));
            if (extracted != null) {
                return extracted;
            }
        }
        throw new IllegalArgumentException("Không tìm thấy thông tin người dùng trong token");
    }
}
