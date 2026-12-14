package com.moviestream.interaction_service.service;

import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;

@Component
public class ReviewDirectoryClient {

    private final RestTemplate restTemplate;
    private final String identityUrl;
    private final String ticketUrl;
    private final String secret;

    public ReviewDirectoryClient(
            RestTemplate restTemplate,
            @Value("${identity.service.url}") String identityUrl,
            @Value("${ticket.service.url}") String ticketUrl,
            @Value("${internal.secret:}") String secret
    ) {
        this.restTemplate = restTemplate;
        this.identityUrl = identityUrl;
        this.ticketUrl = ticketUrl;
        this.secret = secret;
    }

    public Map<Long, Reviewer> findReviewers(List<Long> userIds) {
        if (userIds.isEmpty() || secret.isBlank()) {
            return Map.of();
        }
        try {
            Reviewer[] reviewers = post(identityUrl + "/internal/users/batch",
                    Map.of("userIds", userIds), Reviewer[].class);
            return reviewers == null ? Map.of() : Arrays.stream(reviewers)
                    .collect(Collectors.toMap(Reviewer::id, reviewer -> reviewer));
        } catch (RestClientException e) {
            return Map.of();
        }
    }

    public Set<String> findVerifiedBuyers(Long movieId, Set<String> identifiers) {
        if (identifiers.isEmpty() || secret.isBlank()) {
            return Set.of();
        }
        try {
            BuyerLookup result = post(ticketUrl + "/internal/bookings/verified-buyers",
                    Map.of("movieId", movieId.toString(), "identifiers", identifiers), BuyerLookup.class);
            return result == null || result.buyers() == null ? Set.of() : result.buyers().stream()
                    .map(ReviewDirectoryClient::normalizeIdentifier)
                    .collect(Collectors.toSet());
        } catch (RestClientException e) {
            return Set.of();
        }
    }

    static String normalizeIdentifier(String identifier) {
        return identifier.strip().toLowerCase(Locale.ROOT);
    }

    private <T> T post(String url, Object body, Class<T> type) {
        HttpHeaders headers = new HttpHeaders();
        headers.set("X-Internal-Secret", secret);
        return restTemplate.postForObject(url, new HttpEntity<>(body, headers), type);
    }

    public record Reviewer(Long id, String fullName, String email) {}

    record BuyerLookup(List<String> buyers) {}
}
