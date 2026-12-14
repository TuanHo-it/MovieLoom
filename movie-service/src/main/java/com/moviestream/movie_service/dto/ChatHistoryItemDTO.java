package com.moviestream.movie_service.dto;

import java.util.ArrayList;
import java.util.List;

public class ChatHistoryItemDTO {
    private String role; // "user" hoac "assistant"
    private String text;
    private List<Long> recommendedMovieIds = new ArrayList<>();
    private List<String> recommendedMovieTitles = new ArrayList<>();

    public ChatHistoryItemDTO() {}

    public ChatHistoryItemDTO(String role, String text, List<Long> recommendedMovieIds, List<String> recommendedMovieTitles) {
        this.role = role;
        this.text = text;
        this.recommendedMovieIds = recommendedMovieIds != null ? recommendedMovieIds : new ArrayList<>();
        this.recommendedMovieTitles = recommendedMovieTitles != null ? recommendedMovieTitles : new ArrayList<>();
    }

    public String getRole() {
        return role;
    }

    public void setRole(String role) {
        this.role = role;
    }

    public String getText() {
        return text;
    }

    public void setText(String text) {
        this.text = text;
    }

    public List<Long> getRecommendedMovieIds() {
        return recommendedMovieIds;
    }

    public void setRecommendedMovieIds(List<Long> recommendedMovieIds) {
        this.recommendedMovieIds = recommendedMovieIds != null ? recommendedMovieIds : new ArrayList<>();
    }

    public List<String> getRecommendedMovieTitles() {
        return recommendedMovieTitles;
    }

    public void setRecommendedMovieTitles(List<String> recommendedMovieTitles) {
        this.recommendedMovieTitles = recommendedMovieTitles != null ? recommendedMovieTitles : new ArrayList<>();
    }
}
