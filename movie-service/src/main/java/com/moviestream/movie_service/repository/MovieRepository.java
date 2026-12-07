package com.moviestream.movie_service.repository;

import com.moviestream.movie_service.entity.Movie;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface MovieRepository extends JpaRepository<Movie, Long>, JpaSpecificationExecutor<Movie> {

    // Lay top 10 phim theo do pho bien
    List<Movie> findTop10ByOrderByPopularityDesc();

    // Lay danh sach phim theo trang thai phat hanh
    List<Movie> findByStatusOrderByReleaseDateDesc(String status);

    // Tim kiem phim theo tieu de
    @Query("SELECT m FROM Movie m WHERE LOWER(m.title) LIKE LOWER(CONCAT('%', :keyword, '%')) " +
            "OR LOWER(m.originalTitle) LIKE LOWER(CONCAT('%', :keyword, '%'))")
    Page<Movie> searchMovies(@Param("keyword") String keyword, Pageable pageable);

    // Loc phim theo the loai
    @Query("SELECT m FROM Movie m WHERE LOWER(m.genresText) LIKE LOWER(CONCAT('%', :genre, '%'))")
    Page<Movie> findByGenre(@Param("genre") String genre, Pageable pageable);

    // Tim phim theo ten dien vien trong top_cast
    @Query("SELECT m FROM Movie m WHERE LOWER(m.topCast) LIKE LOWER(CONCAT('%', :actorName, '%')) ORDER BY m.popularity DESC")
    List<Movie> findByActorName(@Param("actorName") String actorName);
}
