package com.moviestream.backend_service.service;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.*;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.web.util.UriComponentsBuilder;

import java.net.URI;
import java.util.Map;

@Service
public class TicketServiceClient {

    private final RestTemplate restTemplate;
    private final String ticketServiceUrl;
    private final String paymentServiceUrl;
    private final String internalSecret;

    @Autowired
    public TicketServiceClient(RestTemplate restTemplate,
            @Value("${ticket.service.url:http://localhost:8002}") String ticketServiceUrl,
            @Value("${payment.service.url:http://localhost:8004}") String paymentServiceUrl,
            @Value("${internal.secret:movieloom_internal_secret_2026_production_key}") String internalSecret) {
        this.restTemplate = restTemplate;
        this.ticketServiceUrl = ticketServiceUrl;
        this.paymentServiceUrl = paymentServiceUrl;
        this.internalSecret = internalSecret;
    }

    public TicketServiceClient(RestTemplate restTemplate, String ticketServiceUrl) {
        this(restTemplate, ticketServiceUrl, "http://localhost:8004", "movieloom_internal_secret_2026_production_key");
    }

    private HttpHeaders buildAuthHeaders() {
        HttpHeaders headers = new HttpHeaders();
        headers.set("X-Internal-Secret", internalSecret);
        try {
            RequestAttributes attrs = RequestContextHolder.getRequestAttributes();
            if (attrs instanceof ServletRequestAttributes sra) {
                HttpServletRequest req = sra.getRequest();
                String auth = req.getHeader("Authorization");
                if (auth != null && !auth.isBlank()) {
                    headers.set("Authorization", auth);
                }
                String uid = req.getHeader("X-User-Id");
                if (uid != null && !uid.isBlank()) {
                    headers.set("X-User-Id", uid);
                }
                String uemail = req.getHeader("X-User-Email");
                if (uemail != null && !uemail.isBlank()) {
                    headers.set("X-User-Email", uemail);
                }
                String urole = req.getHeader("X-User-Role");
                if (urole != null && !urole.isBlank()) {
                    headers.set("X-User-Role", urole);
                }
                String ufname = req.getHeader("X-User-FullName");
                if (ufname != null && !ufname.isBlank()) {
                    headers.set("X-User-FullName", ufname);
                }
            }
        } catch (Exception ignored) {
        }
        return headers;
    }

    // ─── Cinemas ──────────────────────────────────────────────────────────────
    /**
     * Lấy danh sách rạp, lọc theo movieId và/hoặc city
     */
    public Map<String, Object> getCinemas(String movieId, String city) {
        UriComponentsBuilder builder = UriComponentsBuilder
                .fromUriString(ticketServiceUrl + "/cinemas");
        if (movieId != null) {
            builder.queryParam("movieId", movieId);
        }
        if (city != null) {
            builder.queryParam("city", city);
        }

        URI uri = builder.build().encode().toUri();
        ResponseEntity<Map<String, Object>> response = restTemplate.exchange(
                uri,
                HttpMethod.GET,
                null,
                new ParameterizedTypeReference<Map<String, Object>>() {
        }
        );
        return response.getBody();
    }

    /**
     * Lấy chi tiết 1 rạp
     */
    public Map<String, Object> getCinemaById(String cinemaId) {
        String url = ticketServiceUrl + "/cinemas/" + cinemaId;
        ResponseEntity<Map<String, Object>> response = restTemplate.exchange(
                url,
                HttpMethod.GET,
                null,
                new ParameterizedTypeReference<Map<String, Object>>() {
        }
        );
        return response.getBody();
    }

    // ─── Showtimes ────────────────────────────────────────────────────────────
    /**
     * Lấy suất chiếu theo rạp + phim + ngày
     */
    public Map<String, Object> getShowtimes(String cinemaId, String movieId, String date) {
        UriComponentsBuilder builder = UriComponentsBuilder
                .fromUriString(ticketServiceUrl + "/showtimes")
                .queryParam("cinemaId", cinemaId)
                .queryParam("movieId", movieId);
        if (date != null) {
            builder.queryParam("date", date);
        }

        URI uri = builder.build().encode().toUri();
        ResponseEntity<Map<String, Object>> response = restTemplate.exchange(
                uri,
                HttpMethod.GET,
                null,
                new ParameterizedTypeReference<Map<String, Object>>() {
        }
        );
        return response.getBody();
    }

    /**
     * Lấy sơ đồ ghế theo showtimeId
     */
    public Map<String, Object> getSeats(String showtimeId) {
        String url = ticketServiceUrl + "/showtimes/" + showtimeId + "/seats";
        ResponseEntity<Map<String, Object>> response = restTemplate.exchange(
                url,
                HttpMethod.GET,
                null,
                new ParameterizedTypeReference<Map<String, Object>>() {
        }
        );
        return response.getBody();
    }

    // ─── Bookings ─────────────────────────────────────────────────────────────
    /**
     * Đặt vé — gửi request tới ticket service
     */
    public Map<String, Object> createBooking(Map<String, Object> bookingPayload) {
        HttpHeaders headers = buildAuthHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        HttpEntity<Map<String, Object>> entity = new HttpEntity<>(bookingPayload, headers);

        ResponseEntity<Map<String, Object>> response = restTemplate.exchange(
                ticketServiceUrl + "/bookings",
                HttpMethod.POST,
                entity,
                new ParameterizedTypeReference<Map<String, Object>>() {
        }
        );
        return response.getBody();
    }

    /**
     * Lấy lịch sử vé của user
     */
    public Map<String, Object> getBookingsByUser(String userId) {
        String url = ticketServiceUrl + "/bookings?userId=" + userId;
        HttpHeaders headers = buildAuthHeaders();
        HttpEntity<Void> entity = new HttpEntity<>(headers);

        ResponseEntity<Map<String, Object>> response = restTemplate.exchange(
                url,
                HttpMethod.GET,
                entity,
                new ParameterizedTypeReference<Map<String, Object>>() {
        }
        );
        return response.getBody();
    }

    /**
     * Hủy vé
     */
    public Map<String, Object> cancelBooking(String bookingId, String userId) {
        String url = ticketServiceUrl + "/bookings/" + bookingId + "?userId=" + userId;
        HttpHeaders headers = buildAuthHeaders();
        HttpEntity<Void> entity = new HttpEntity<>(headers);

        ResponseEntity<Map<String, Object>> response = restTemplate.exchange(
                url,
                HttpMethod.DELETE,
                entity,
                new ParameterizedTypeReference<Map<String, Object>>() {
        }
        );
        return response.getBody();
    }

    // ─── Payments (VNPay Sandbox) ─────────────────────────────────────────────
    /**
     * Tạo URL thanh toán VNPay Sandbox
     */
    public Map<String, Object> createPaymentUrl(Map<String, Object> payload) {
        HttpHeaders headers = buildAuthHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        HttpEntity<Map<String, Object>> entity = new HttpEntity<>(payload, headers);

        ResponseEntity<Map<String, Object>> response = restTemplate.exchange(
                paymentServiceUrl + "/payments/create-url",
                HttpMethod.POST,
                entity,
                new ParameterizedTypeReference<Map<String, Object>>() {
        }
        );
        return response.getBody();
    }

    /**
     * Xác thực kết quả thanh toán VNPay Sandbox khi redirect về
     */
    public Map<String, Object> verifyPaymentReturn(Map<String, String> allParams) {
        UriComponentsBuilder builder = UriComponentsBuilder
                .fromUriString(paymentServiceUrl + "/payments/vnpay-return");
        for (Map.Entry<String, String> entry : allParams.entrySet()) {
            builder.queryParam(entry.getKey(), entry.getValue());
        }

        URI uri = builder.build().encode().toUri();
        ResponseEntity<Map<String, Object>> response = restTemplate.exchange(
                uri,
                HttpMethod.GET,
                null,
                new ParameterizedTypeReference<Map<String, Object>>() {
        }
        );
        return response.getBody();
    }

    // ─── Admin Bookings & Revenue Management ──────────────────────────────────
    /**
     * Lấy danh sách toàn bộ vé dành cho Admin (có phân trang, search, lọc)
     */
    public Map<String, Object> getAdminBookings(Map<String, String> queryParams) {
        UriComponentsBuilder builder = UriComponentsBuilder
                .fromUriString(ticketServiceUrl + "/admin/bookings");
        if (queryParams != null) {
            queryParams.forEach((key, val) -> {
                if (val != null && !val.isBlank()) {
                    builder.queryParam(key, val);
                }
            });
        }

        HttpHeaders headers = buildAuthHeaders();
        HttpEntity<Void> entity = new HttpEntity<>(headers);

        URI uri = builder.build().encode().toUri();
        ResponseEntity<Map<String, Object>> response = restTemplate.exchange(
                uri,
                HttpMethod.GET,
                entity,
                new ParameterizedTypeReference<Map<String, Object>>() {
        }
        );
        return response.getBody();
    }

    /**
     * Lấy thống kê doanh thu, số vé, dữ liệu biểu đồ
     */
    public Map<String, Object> getAdminBookingStats() {
        String url = ticketServiceUrl + "/admin/stats";
        HttpHeaders headers = buildAuthHeaders();
        HttpEntity<Void> entity = new HttpEntity<>(headers);

        ResponseEntity<Map<String, Object>> response = restTemplate.exchange(
                url,
                HttpMethod.GET,
                entity,
                new ParameterizedTypeReference<Map<String, Object>>() {
        }
        );
        return response.getBody();
    }

    /**
     * Cập nhật trạng thái đơn vé từ trang Admin
     */
    public Map<String, Object> updateAdminBookingStatus(String bookingId, Map<String, Object> payload) {
        String url = ticketServiceUrl + "/admin/bookings/" + bookingId + "/status";
        HttpHeaders headers = buildAuthHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        HttpEntity<Map<String, Object>> entity = new HttpEntity<>(payload, headers);

        ResponseEntity<Map<String, Object>> response = restTemplate.exchange(
                url,
                HttpMethod.PUT,
                entity,
                new ParameterizedTypeReference<Map<String, Object>>() {
        }
        );
        return response.getBody();
    }
}
