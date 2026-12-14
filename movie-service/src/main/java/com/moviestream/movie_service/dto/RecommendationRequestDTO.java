package com.moviestream.movie_service.dto;

import java.util.ArrayList;
import java.util.List;

public class RecommendationRequestDTO {
    private String userQuery;
    private String userMood;
    private Integer topK;
    private List<String> userFavoriteGenres = new ArrayList<>();
    private List<UserHistoryItemDTO> userHistory;
    private List<ChatHistoryItemDTO> chatHistory = new ArrayList<>();
    private String conversationSummary;
    private Integer releaseYearMin;
    private String originalLanguage;

    public RecommendationRequestDTO() {}

    public List<UserHistoryItemDTO> getUserHistory() {
        return userHistory;
    }

    public void setUserHistory(List<UserHistoryItemDTO> userHistory) {
        this.userHistory = userHistory;
    }

    public Integer getReleaseYearMin() {
        return releaseYearMin;
    }

    public void setReleaseYearMin(Integer releaseYearMin) {
        this.releaseYearMin = releaseYearMin;
    }

    public String getOriginalLanguage() {
        return originalLanguage;
    }

    public void setOriginalLanguage(String originalLanguage) {
        this.originalLanguage = originalLanguage;
    }

    public RecommendationRequestDTO(String userQuery, String userMood, Integer topK) {
        this.userQuery = userQuery;
        this.userMood = userMood;
        this.topK = topK;
    }

    public String getUserQuery() {
        return userQuery;
    }

    public void setUserQuery(String userQuery) {
        this.userQuery = userQuery;
    }

    public String getUserMood() {
        return userMood;
    }

    public void setUserMood(String userMood) {
        this.userMood = userMood;
    }

    public Integer getTopK() {
        return topK;
    }

    public void setTopK(Integer topK) {
        this.topK = topK;
    }

    public List<String> getUserFavoriteGenres() {
        return userFavoriteGenres;
    }

    public void setUserFavoriteGenres(List<String> userFavoriteGenres) {
        this.userFavoriteGenres = userFavoriteGenres;
    }

    public List<ChatHistoryItemDTO> getChatHistory() {
        return chatHistory;
    }

    public void setChatHistory(List<ChatHistoryItemDTO> chatHistory) {
        this.chatHistory = chatHistory;
    }

    public String getConversationSummary() {
        return conversationSummary;
    }

    public void setConversationSummary(String conversationSummary) {
        this.conversationSummary = conversationSummary;
    }
}

