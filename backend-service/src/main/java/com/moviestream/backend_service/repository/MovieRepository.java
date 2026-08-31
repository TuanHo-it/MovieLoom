package com.moviestream.backend_service.repository;

import com.moviestream.backend_service.entity.Movie;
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

    //  Phục vụ Top 10 thịnh hành / Spotlight
    List<Movie> findTop10ByOrderByPopularityDesc();

    //  Lấy danh sách phim theo trạng thái (released / upcoming)
    List<Movie> findByStatusOrderByReleaseDateDesc(String status);

    //  Tìm kiếm theo tiêu đề (cho Search Bar ⌘K)
    @Query("SELECT m FROM Movie m WHERE LOWER(m.title) LIKE LOWER(CONCAT('%', :keyword, '%')) " +
            "OR LOWER(m.originalTitle) LIKE LOWER(CONCAT('%', :keyword, '%'))")
    Page<Movie> searchMovies(@Param("keyword") String keyword, Pageable pageable);

    // Lọc theo thể loại
    @Query("SELECT m FROM Movie m WHERE LOWER(m.genresText) LIKE LOWER(CONCAT('%', :genre, '%'))")
    Page<Movie> findByGenre(@Param("genre") String genre, Pageable pageable);

    // Tìm phim theo diễn viên (search trong top_cast)
    @Query("SELECT m FROM Movie m WHERE LOWER(m.topCast) LIKE LOWER(CONCAT('%', :actorName, '%')) ORDER BY m.popularity DESC")
    List<Movie> findByActorName(@Param("actorName") String actorName);
}