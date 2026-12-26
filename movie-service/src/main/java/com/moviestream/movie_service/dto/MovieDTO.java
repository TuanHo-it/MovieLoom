package com.moviestream.movie_service.dto;

import java.io.Serializable;
import java.time.LocalDate;
import java.time.LocalDateTime;

import com.moviestream.movie_service.entity.Movie;
import com.moviestream.movie_service.service.ReleaseCalendar;

public class MovieDTO implements Serializable {

    private static final long serialVersionUID = 1L;

    private Long id;
    private String title;
    private String originalTitle;
    private String overview;
    private LocalDate releaseDate;
    private Integer runtime;
    private Double voteAverage;
    private Integer voteCount;
    private Double popularity;
    private String posterPath;
    private String backdropPath;
    private String trailerYoutubeKey;
    private String director;
    private String topCast;
    private String genresText;
    private String status;
    private LocalDateTime createdAt;

    public MovieDTO() {
    }

    public MovieDTO(Long id, String title, String originalTitle, String overview, LocalDate releaseDate,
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

    public static MovieDTO fromEntity(Movie entity) {
        if (entity == null) {
            return null;
        }
        return new MovieDTO(
                entity.getId(),
                entity.getTitle(),
                entity.getOriginalTitle(),
                entity.getOverview(),
                entity.getReleaseDate(),
                entity.getRuntime(),
                entity.getVoteAverage(),
                entity.getVoteCount(),
                entity.getPopularity(),
                entity.getPosterPath(),
                entity.getBackdropPath(),
                entity.getTrailerYoutubeKey(),
                entity.getDirector(),
                entity.getTopCast(),
                entity.getGenresText(),
                entity.getStatus() == null ? "released" : entity.getStatus(),
                entity.getCreatedAt()
        );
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

        return status == null ? null : ReleaseCalendar.status(releaseDate, status);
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
