package com.moviestream.interaction_service.dto;

public class UserHistoryItemDTO {
    private Integer movieId;
    private String title;
    private String action; // Loai hanh dong tuong tac

    public Integer getMovieId() {
        return movieId;
    }

    public void setMovieId(Integer movieId) {
        this.movieId = movieId;
    }

    public UserHistoryItemDTO() {}

    public UserHistoryItemDTO(Integer movieId, String title, String action) {
        this.movieId = movieId;
        this.title = title;
        this.action = action;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getAction() {
        return action;
    }

    public void setAction(String action) {
        this.action = action;
    }
}
