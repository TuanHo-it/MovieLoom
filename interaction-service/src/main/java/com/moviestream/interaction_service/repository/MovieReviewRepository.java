package com.moviestream.interaction_service.repository;

import java.util.Optional;

import com.moviestream.interaction_service.entity.MovieReview;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

public interface MovieReviewRepository extends JpaRepository<MovieReview, Long> {

    Page<MovieReview> findByMovieIdAndModerationStatusOrderByUpdatedAtDescIdDesc(
            Long movieId, String moderationStatus, Pageable pageable);

    Page<MovieReview> findByModerationStatusOrderByUpdatedAtDescIdDesc(String moderationStatus, Pageable pageable);

    Optional<MovieReview> findByUserIdAndMovieId(Long userId, Long movieId);

    @Modifying
    @Transactional
    @Query(value = """
            INSERT INTO movie_reviews (user_id, movie_id, comment, moderation_status, moderation_reason, created_at, updated_at)
            VALUES (:userId, :movieId, :comment, :status, :reason, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6))
            ON DUPLICATE KEY UPDATE
                moderation_status = IF(CAST(comment AS BINARY) = CAST(:comment AS BINARY), moderation_status, :status),
                moderation_reason = IF(CAST(comment AS BINARY) = CAST(:comment AS BINARY), moderation_reason, :reason),
                revision = revision + IF(CAST(comment AS BINARY) = CAST(:comment AS BINARY), 0, 1),
                updated_at = IF(CAST(comment AS BINARY) = CAST(:comment AS BINARY), updated_at, CURRENT_TIMESTAMP(6)),
                comment = :comment
            """, nativeQuery = true)
    void upsert(@Param("userId") Long userId, @Param("movieId") Long movieId,
            @Param("comment") String comment, @Param("status") String status, @Param("reason") String reason);

    @Modifying
    @Query("""
            update MovieReview r
            set r.moderationStatus = :status, r.moderationReason = :reason, r.revision = r.revision + 1
            where r.id = :id and r.revision = :revision
            and (r.moderationStatus = 'PENDING'
                or (r.moderationStatus = 'APPROVED' and :status = 'REJECTED')
                or (r.moderationStatus = 'REJECTED' and :status = 'APPROVED'))
            """)
    int moderate(@Param("id") Long id, @Param("revision") int revision,
            @Param("status") String status, @Param("reason") String reason);

    @Modifying
    @Query("delete from MovieReview r where r.userId = :userId and r.movieId = :movieId")
    void deleteOwnReview(@Param("userId") Long userId, @Param("movieId") Long movieId);
}
