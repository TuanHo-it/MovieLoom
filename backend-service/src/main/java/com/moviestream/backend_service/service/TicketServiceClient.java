package com.moviestream.backend_service.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.*;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.util.UriComponentsBuilder;

import java.util.Map;


@Service
public class TicketServiceClient {

    private final RestTemplate restTemplate;
    private final String ticketServiceUrl;

    public TicketServiceClient(RestTemplate restTemplate,
                               @Value("${ticket.service.url:http://localhost:8002}") String ticketServiceUrl) {
        this.restTemplate = restTemplate;
        this.ticketServiceUrl = ticketServiceUrl;
    }

    // ─── Cinemas ──────────────────────────────────────────────────────────────

    /**
     * Lấy danh sách rạp, lọc theo movieId và/hoặc city
     */
    public Map<String, Object> getCinemas(String movieId, String city) {
        UriComponentsBuilder builder = UriComponentsBuilder
                .fromUriString(ticketServiceUrl + "/cinemas");
        if (movieId != null) builder.queryParam("movieId", movieId);
        if (city != null) builder.queryParam("city", city);

        ResponseEntity<Map<String, Object>> response = restTemplate.exchange(
                builder.toUriString(),
                HttpMethod.GET,
                null,
                new ParameterizedTypeReference<Map<String, Object>>() {}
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
                new ParameterizedTypeReference<Map<String, Object>>() {}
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
        if (date != null) builder.queryParam("date", date);

        ResponseEntity<Map<String, Object>> response = restTemplate.exchange(
                builder.toUriString(),
                HttpMethod.GET,
                null,
                new ParameterizedTypeReference<Map<String, Object>>() {}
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
                new ParameterizedTypeReference<Map<String, Object>>() {}
        );
        return response.getBody();
    }

    // ─── Bookings ─────────────────────────────────────────────────────────────

    /**
     * Đặt vé — gửi request tới ticket service
     */
    public Map<String, Object> createBooking(Map<String, Object> bookingPayload) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        HttpEntity<Map<String, Object>> entity = new HttpEntity<>(bookingPayload, headers);

        ResponseEntity<Map<String, Object>> response = restTemplate.exchange(
                ticketServiceUrl + "/bookings",
                HttpMethod.POST,
                entity,
                new ParameterizedTypeReference<Map<String, Object>>() {}
        );
        return response.getBody();
    }

    /**
     * Lấy lịch sử vé của user
     */
    public Map<String, Object> getBookingsByUser(String userId) {
        String url = ticketServiceUrl + "/bookings?userId=" + userId;
        ResponseEntity<Map<String, Object>> response = restTemplate.exchange(
                url,
                HttpMethod.GET,
                null,
                new ParameterizedTypeReference<Map<String, Object>>() {}
        );
        return response.getBody();
    }

    /**
     * Hủy vé
     */
    public Map<String, Object> cancelBooking(String bookingId, String userId) {
        String url = ticketServiceUrl + "/bookings/" + bookingId + "?userId=" + userId;
        ResponseEntity<Map<String, Object>> response = restTemplate.exchange(
                url,
                HttpMethod.DELETE,
                null,
                new ParameterizedTypeReference<Map<String, Object>>() {}
        );
        return response.getBody();
    }

    // ─── Payments (VNPay Sandbox) ─────────────────────────────────────────────

    /**
     * Tạo URL thanh toán VNPay Sandbox
     */
    public Map<String, Object> createPaymentUrl(Map<String, Object> payload) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        HttpEntity<Map<String, Object>> entity = new HttpEntity<>(payload, headers);

        ResponseEntity<Map<String, Object>> response = restTemplate.exchange(
                ticketServiceUrl + "/payments/create-url",
                HttpMethod.POST,
                entity,
                new ParameterizedTypeReference<Map<String, Object>>() {}
        );
        return response.getBody();
    }

    /**
     * Xác thực kết quả thanh toán VNPay Sandbox khi redirect về
     */
    public Map<String, Object> verifyPaymentReturn(Map<String, String> allParams) {
        UriComponentsBuilder builder = UriComponentsBuilder
                .fromUriString(ticketServiceUrl + "/payments/vnpay-return");
        for (Map.Entry<String, String> entry : allParams.entrySet()) {
            builder.queryParam(entry.getKey(), entry.getValue());
        }

        ResponseEntity<Map<String, Object>> response = restTemplate.exchange(
                builder.toUriString(),
                HttpMethod.GET,
                null,
                new ParameterizedTypeReference<Map<String, Object>>() {}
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

        ResponseEntity<Map<String, Object>> response = restTemplate.exchange(
                builder.toUriString(),
                HttpMethod.GET,
                null,
                new ParameterizedTypeReference<Map<String, Object>>() {}
        );
        return response.getBody();
    }

    /**
     * Lấy thống kê doanh thu, số vé, dữ liệu biểu đồ
     */
    public Map<String, Object> getAdminBookingStats() {
        String url = ticketServiceUrl + "/admin/stats";
        ResponseEntity<Map<String, Object>> response = restTemplate.exchange(
                url,
                HttpMethod.GET,
                null,
                new ParameterizedTypeReference<Map<String, Object>>() {}
        );
        return response.getBody();
    }

    /**
     * Cập nhật trạng thái đơn vé từ trang Admin
     */
    public Map<String, Object> updateAdminBookingStatus(String bookingId, Map<String, Object> payload) {
        String url = ticketServiceUrl + "/admin/bookings/" + bookingId + "/status";
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        HttpEntity<Map<String, Object>> entity = new HttpEntity<>(payload, headers);

        ResponseEntity<Map<String, Object>> response = restTemplate.exchange(
                url,
                HttpMethod.PUT,
                entity,
                new ParameterizedTypeReference<Map<String, Object>>() {}
        );
        return response.getBody();
    }
}
