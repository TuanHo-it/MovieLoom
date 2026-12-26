package com.moviestream.movie_service.entity;

import com.moviestream.movie_service.service.ReleaseCalendar;
import jakarta.persistence.*;
import java.time.LocalDate;
import java.time.LocalDateTime;

@Entity
@Table(name = "movies")
public class Movie {

    @Id
    private Long id; // Ma phim TMDB

    @Column(nullable = false)
    private String title;

    @Column(name = "original_title")
    private String originalTitle;

    @Column(columnDefinition = "TEXT")
    private String overview;

    @Column(name = "release_date")
    private LocalDate releaseDate;

    private Integer runtime;

    @Column(name = "vote_average")
    private Double voteAverage;

    @Column(name = "vote_count")
    private Integer voteCount;

    private Double popularity;

    @Column(name = "poster_path")
    private String posterPath;

    @Column(name = "backdrop_path")
    private String backdropPath;

    @Column(name = "trailer_youtube_key")
    private String trailerYoutubeKey;

    private String director;

    @Column(name = "top_cast", columnDefinition = "TEXT")
    private String topCast;

    @Column(name = "genres_text", columnDefinition = "TEXT")
    private String genresText;

    private String status;

    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;


    public Movie() {
    }

    public boolean canRecommend() {
        return ReleaseCalendar.isPublic(status);
    }

    public String releaseStatus() {
        return ReleaseCalendar.status(releaseDate, status);
    }

    public Movie(Long id, String title, String originalTitle, String overview, LocalDate releaseDate,
                 Integer runtime, Double voteAverage, Integer voteCount, Double popularity,
                 String posterPath, String backdropPath, String trailerYoutubeKey, String director,
                 String topCast, String genresText, String status, LocalDateTime createdAt) {
        this.id = id;
        this.title = title;
        this.originalTitle = originalTitle;
        this.overview = overview;
        this.releaseDate = releaseDate;
        this.runtime = runtime;
        this.voteAverage = voteAverage;
        this.voteCount = voteCount;
        this.popularity = popularity;
        this.posterPath = posterPath;
        this.backdropPath = backdropPath;
        this.trailerYoutubeKey = trailerYoutubeKey;
        this.director = director;
        this.topCast = topCast;
        this.genresText = genresText;
        this.status = status;
        this.createdAt = createdAt;
    }

    // Tu dong gan thoi gian tao khi them moi
    @PrePersist
    protected void onCreate() {
        this.createdAt = LocalDateTime.now();
    }

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getOriginalTitle() {
        return originalTitle;
    }

    public void setOriginalTitle(String originalTitle) {
        this.originalTitle = originalTitle;
    }

    public String getOverview() {
        return overview;
    }

    public void setOverview(String overview) {
        this.overview = overview;
    }

    public LocalDate getReleaseDate() {
        return releaseDate;
    }

    public void setReleaseDate(LocalDate releaseDate) {
        this.releaseDate = releaseDate;
    }

    public Integer getRuntime() {
        return runtime;
    }

    public void setRuntime(Integer runtime) {
        this.runtime = runtime;
    }

    public Double getVoteAverage() {
        return voteAverage;
    }

    public void setVoteAverage(Double voteAverage) {
        this.voteAverage = voteAverage;
    }

    public Integer getVoteCount() {
        return voteCount;
    }

    public void setVoteCount(Integer voteCount) {
        this.voteCount = voteCount;
    }

    public Double getPopularity() {
        return popularity;
    }

    public void setPopularity(Double popularity) {
        this.popularity = popularity;
    }

    public String getPosterPath() {
        return posterPath;
    }

    public void setPosterPath(String posterPath) {
        this.posterPath = posterPath;
    }

    public String getBackdropPath() {
        return backdropPath;
    }

    public void setBackdropPath(String backdropPath) {
        this.backdropPath = backdropPath;
    }

    public String getTrailerYoutubeKey() {
        return trailerYoutubeKey;
    }

    public void setTrailerYoutubeKey(String trailerYoutubeKey) {
        this.trailerYoutubeKey = trailerYoutubeKey;
    }

    public String getDirector() {
        return director;
    }

    public void setDirector(String director) {
        this.director = director;
    }

    public String getTopCast() {
        return topCast;
    }

    public void setTopCast(String topCast) {
        this.topCast = topCast;
    }

    public String getGenresText() {
        return genresText;
    }

    public void setGenresText(String genresText) {
        this.genresText = genresText;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(LocalDateTime createdAt) {
        this.createdAt = createdAt;
    }
}
