package com.moviestream.backend_service.controller;

import com.moviestream.backend_service.service.TicketServiceClient;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.boot.json.JsonParserFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.ResourceAccessException;

import java.util.Map;

@Tag(name = "Admin Bookings", description = "Quản lý đặt vé")
@RestController
@RequestMapping("/api/v1/admin/bookings")
@CrossOrigin(origins = "*")
public class AdminBookingController {

    private final TicketServiceClient ticketServiceClient;

    public AdminBookingController(TicketServiceClient ticketServiceClient) {
        this.ticketServiceClient = ticketServiceClient;
    }

    private ResponseEntity<?> forwardDownstreamError(HttpStatusCodeException e) {
        String rawBody = e.getResponseBodyAsString();
        if (rawBody != null && !rawBody.isBlank()) {
            String trimmed = rawBody.trim();
            if (trimmed.startsWith("{")) {
                try {
                    Map<String, Object> parsed = JsonParserFactory.getJsonParser().parseMap(trimmed);
                    return ResponseEntity.status(e.getStatusCode()).body(parsed);
                } catch (Exception ignored) {
                }
            }
            return ResponseEntity.status(e.getStatusCode()).body(Map.of("error", trimmed));
        }
        String fallback = e.getStatusText() != null && !e.getStatusText().isBlank()
                ? e.getStatusText()
                : "Yêu cầu không hợp lệ";
        return ResponseEntity.status(e.getStatusCode()).body(Map.of("error", fallback));
    }

    /**
     * GET /api/v1/admin/bookings
     * Lay danh sach ve co phan trang, loc theo trang thai, tim kiem
     */
    @GetMapping
    public ResponseEntity<?> getAdminBookings(@RequestParam Map<String, String> params) {
        try {
            Map<String, Object> result = ticketServiceClient.getAdminBookings(params);
            return ResponseEntity.ok(result);
        } catch (HttpStatusCodeException e) {
            return forwardDownstreamError(e);
        } catch (ResourceAccessException e) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("error", "Ticket service không khả dụng. Vui lòng kiểm tra cổng 8002."));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi khi lấy danh sách vé: " + e.getMessage()));
        }
    }

    /**
     * GET /api/v1/admin/bookings/stats
     * Lay du lieu thong ke doanh thu va bieu do phan tich
     */
    @GetMapping("/stats")
    public ResponseEntity<?> getAdminBookingStats() {
        try {
            Map<String, Object> stats = ticketServiceClient.getAdminBookingStats();
            return ResponseEntity.ok(stats);
        } catch (HttpStatusCodeException e) {
            return forwardDownstreamError(e);
        } catch (ResourceAccessException e) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("error", "Ticket service không khả dụng."));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi khi lấy thống kê doanh thu: " + e.getMessage()));
        }
    }

    /**
     * PUT /api/v1/admin/bookings/{id}/status
     * Cap nhat trang thai don ve (Huy ve, Xac nhan thanh toan)
     */
    @PutMapping("/{id}/status")
    public ResponseEntity<?> updateBookingStatus(
            @PathVariable String id,
            @RequestBody Map<String, Object> payload) {
        try {
            Map<String, Object> result = ticketServiceClient.updateAdminBookingStatus(id, payload);
            return ResponseEntity.ok(result);
        } catch (HttpClientErrorException.NotFound e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("error", "Không tìm thấy đơn vé với ID: " + id));
        } catch (HttpStatusCodeException e) {
            return forwardDownstreamError(e);
        } catch (ResourceAccessException e) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("error", "Ticket service không khả dụng."));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi khi cập nhật trạng thái vé: " + e.getMessage()));
        }
    }
}
