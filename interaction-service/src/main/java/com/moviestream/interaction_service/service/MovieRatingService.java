package com.moviestream.interaction_service.service;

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

import com.moviestream.interaction_service.dto.RatingResponseDTO;
import com.moviestream.interaction_service.entity.MovieRating;
import com.moviestream.interaction_service.repository.MovieRatingRepository;

@Service
public class MovieRatingService {

    private final MovieRatingRepository ratingRepository;
    private final MovieServiceClient movieServiceClient;
    private final RestTemplate restTemplate;

    @Value("${ai.cf.secret:0017bb7d3b9344dc3190b363b05b4c8b1f0f6e9d02ac6f4168f8d2926df65b5b}")
    private String cfSecretKey;

    @Value("${ai.cf.refresh.url:http://localhost:8001/api/v1/cf/refresh}")
    String fastApiRefreshUrl;

    public MovieRatingService(
            MovieRatingRepository ratingRepository,
            MovieServiceClient movieServiceClient
    ) {
        this.ratingRepository = ratingRepository;
        this.movieServiceClient = movieServiceClient;
        this.restTemplate = new RestTemplate();
    }

    @Transactional
    public RatingResponseDTO rateMovie(Long userId, Long movieId, Integer score) {
        validateScore(score);

        if (!movieServiceClient.movieExists(movieId)) {
            throw new IllegalArgumentException("Không tìm thấy phim");
        }

        MovieRating rating = ratingRepository
                .findByUserIdAndMovieId(userId, movieId)
                .orElseGet(MovieRating::new);

        rating.setUserId(userId);
        rating.setMovieId(movieId);
        rating.setScore(score);

        // Dung saveAndFlush de day lenh thay doi xuong DB ngay lap tuc
        ratingRepository.saveAndFlush(rating);
        System.out.println("[DEBUG] Lưu rating thành công! UserID: " + userId
                + " | MovieID: " + movieId
                + " | Score: " + score);
        // Goi ham thong bao cho FastAPI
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
                    ratingRepository.flush(); // Ep xoa ngay lap tuc
                    System.out.println("[DEBUG] Xóa rating thành công! UserID: " + userId + " | MovieID: " + movieId);
                    notifyFastApiToRefreshCache(); // AI lam moi du lieu
                });
    }

    public long getTotalRatingsCount() {
        return ratingRepository.count();
    }

    private void validateScore(Integer score) {
        if (score == null || score < 1 || score > 10) {
            throw new IllegalArgumentException("Điểm đánh giá phải từ 1 đến 10");
        }
    }

    private void notifyFastApiToRefreshCache() {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    callAiRefreshAsync();
                }
            });
        } else {
            callAiRefreshAsync();
        }
    }

    private void callAiRefreshAsync() {
        CompletableFuture.runAsync(() -> {
            try {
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
}

