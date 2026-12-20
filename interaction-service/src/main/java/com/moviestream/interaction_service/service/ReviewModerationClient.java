package com.moviestream.interaction_service.service;

import java.util.Map;
import java.util.regex.Pattern;

import com.moviestream.interaction_service.service.MovieReviewService.ReviewStatus;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;

@Component
public class ReviewModerationClient {

    private static final Pattern SPAM_LINK_PATTERN = Pattern.compile(
            "(?i)(https?://|www\\.|t\\.me/|zalo\\.me/|bit\\.ly/|\\b[a-z0-9-]+\\.(com|net|org|vn|xyz|vip|club|bet|top|io)(/\\S*)?\\b)"
    );
    private static final Pattern CHAR_FLOOD_PATTERN = Pattern.compile("(.)\\1{9,}");
    private static final String DEFAULT_REJECTION_REASON =
            "Nhận xét chứa ngôn từ hoặc nội dung không phù hợp với tiêu chuẩn cộng đồng.";

    private final RestTemplate restTemplate;
    private final String aiCoreUrl;
    private final String secret;

    @Autowired
    public ReviewModerationClient(
            @Value("${ai.core.url:http://localhost:8000}") String aiCoreUrl,
            @Value("${internal.secret:}") String secret
    ) {
        this(createShortTimeoutRestTemplate(), aiCoreUrl, secret);
    }

    public ReviewModerationClient(RestTemplate restTemplate, String aiCoreUrl, String secret) {
        this.restTemplate = restTemplate;
        this.aiCoreUrl = aiCoreUrl == null ? "" : aiCoreUrl.strip().replaceAll("/+$", "");
        this.secret = secret == null ? "" : secret.strip();
    }

    public Decision evaluate(Long movieId, String comment) {
        if (comment == null || comment.isBlank()) {
            return Decision.pending();
        }
        if (SPAM_LINK_PATTERN.matcher(comment).find()) {
            return new Decision(
                    ReviewStatus.REJECTED,
                    "Nhận xét không được chứa liên kết ngoài hoặc nội dung quảng cáo spam."
            );
        }
        if (CHAR_FLOOD_PATTERN.matcher(comment).find()) {
            return new Decision(
                    ReviewStatus.REJECTED,
                    "Nhận xét chứa chuỗi ký tự lặp lại bất thường."
            );
        }

        if (aiCoreUrl.isEmpty() || secret.isEmpty()) {
            return Decision.pending();
        }

        try {
            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.APPLICATION_JSON);
            headers.set("X-Internal-Secret", secret);
            Map<String, Object> payload = Map.of(
                    "movieId", movieId,
                    "comment", comment
            );
            ModerationPayload response = restTemplate.postForObject(
                    aiCoreUrl + "/internal/reviews/moderate",
                    new HttpEntity<>(payload, headers),
                    ModerationPayload.class
            );
            if (response == null || response.status() == null) {
                return Decision.pending();
            }

            ReviewStatus resolved = ReviewStatus.valueOf(response.status().strip().toUpperCase());
            if (resolved == ReviewStatus.REJECTED) {
                String cleanReason = response.reason() == null ? "" : response.reason().strip();
                if (cleanReason.isEmpty()) {
                    cleanReason = DEFAULT_REJECTION_REASON;
                } else if (cleanReason.codePointCount(0, cleanReason.length()) > 500) {
                    int endIdx = cleanReason.offsetByCodePoints(0, 500);
                    cleanReason = cleanReason.substring(0, endIdx);
                }
                return new Decision(ReviewStatus.REJECTED, cleanReason);
            }
            return new Decision(resolved, null);
        } catch (RestClientException | IllegalArgumentException e) {
            return Decision.pending();
        }
    }

    private static RestTemplate createShortTimeoutRestTemplate() {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(2000);
        factory.setReadTimeout(12000);
        return new RestTemplate(factory);
    }

    public record Decision(ReviewStatus status, String reason) {
        public static Decision pending() {
            return new Decision(ReviewStatus.PENDING, null);
        }
    }

    record ModerationPayload(String status, String reason, String source) {}
}
