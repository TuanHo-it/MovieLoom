package com.moviestream.backend_service.service;

import java.util.concurrent.CompletableFuture;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.client.RestTemplate;

import com.moviestream.backend_service.dto.RatingResponseDTO;
import com.moviestream.backend_service.entity.MovieRating;
import com.moviestream.backend_service.repository.MovieRatingRepository;
import com.moviestream.backend_service.repository.MovieRepository;

@Service
public class MovieRatingService {

    private final MovieRatingRepository ratingRepository;
    private final MovieRepository movieRepository;
    private final RestTemplate restTemplate;
    @Value("${ai.cf.secret}")
    private String cfSecretKey;
    @Value("${ai.cf.refresh.url}")
    String fastApiRefreshUrl;

    public MovieRatingService(
            MovieRatingRepository ratingRepository,
            MovieRepository movieRepository
    ) {
        this.ratingRepository = ratingRepository;
        this.movieRepository = movieRepository;
        this.restTemplate = new RestTemplate();
    }

    @Transactional
    public RatingResponseDTO rateMovie(Long userId, Long movieId, Integer score) {
        validateScore(score);

        if (!movieRepository.existsById(movieId)) {
            throw new IllegalArgumentException("Không tìm thấy phim");
        }

        MovieRating rating = ratingRepository
                .findByUserIdAndMovieId(userId, movieId)
                .orElseGet(MovieRating::new);

        rating.setUserId(userId);
        rating.setMovieId(movieId);
        rating.setScore(score);

        // Dùng saveAndFlush để đẩy lệnh thay đổi xuống DB ngay lập tức
        ratingRepository.saveAndFlush(rating);
        System.out.println("[DEBUG] Lưu rating thành công! UserID: " + userId
                + " | MovieID: " + movieId
                + " | Score: " + score);
        // Gọi hàm thông báo cho FastAPI
        notifyFastApiToRefreshCache();

        return getRating(movieId, userId);
    }

    @Transactional(readOnly = true)
    public RatingResponseDTO getRating(Long movieId, Long userId) {
        Double average = ratingRepository.findAverageScoreByMovieId(movieId);
        long count = ratingRepository.countByMovieId(movieId);

        Integer myScore = null;

        if (userId != null) {
            myScore = ratingRepository
                    .findByUserIdAndMovieId(userId, movieId)
                    .map(MovieRating::getScore)
                    .orElse(null);
        }

        return new RatingResponseDTO(
                movieId,
                average == null ? 0.0 : Math.round(average * 10.0) / 10.0,
                count,
                myScore
        );
    }

    @Transactional
    public void deleteRating(Long userId, Long movieId) {
        ratingRepository.findByUserIdAndMovieId(userId, movieId)
                .ifPresent(rating -> {
                    ratingRepository.delete(rating);
                    ratingRepository.flush(); // Ép xóa ngay lập tức
                    System.out.println("[DEBUG] Xóa rating thành công! UserID: " + userId + " | MovieID: " + movieId);
                    notifyFastApiToRefreshCache(); // AI làm mới dữ liệu
                });
    }

    private void validateScore(Integer score) {
        if (score == null || score < 1 || score > 10) {
            throw new IllegalArgumentException("Điểm đánh giá phải từ 1 đến 10");
        }
    }

    private void notifyFastApiToRefreshCache() {
        // Đăng ký một hành động sẽ thực thi ngay khi Transaction hiện tại báo Commit thành công
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                // Vẫn dùng runAsync để không làm nghẽn luồng trả response cho user
                CompletableFuture.runAsync(() -> {
                    try {
                        // Thêm Header bảo mật
                        HttpHeaders headers = new HttpHeaders();
                        headers.set("X-Internal-Secret", cfSecretKey);

                        HttpEntity<String> entity = new HttpEntity<>(null, headers);

                        ResponseEntity<String> response = restTemplate.postForEntity(
                                fastApiRefreshUrl,
                                entity,
                                String.class
                        );
                        System.out.println("[INFO] Báo FastAPI làm mới cache thành công: " + response.getBody());
                    } catch (Exception e) {
                        System.err.println("[WARNING] Lỗi gọi FastAPI refresh: " + e.getMessage());
                    }
                });
            }
        });
    }
}
