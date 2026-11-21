package com.moviestream.backend_service.controller;

import com.moviestream.backend_service.service.TicketServiceClient;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.HttpClientErrorException;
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

    /**
     * GET /api/v1/admin/bookings
     * Lấy danh sách vé có phân trang, lọc theo trạng thái, tìm kiếm
     */
    @GetMapping
    public ResponseEntity<?> getAdminBookings(@RequestParam Map<String, String> params) {
        try {
            Map<String, Object> result = ticketServiceClient.getAdminBookings(params);
            return ResponseEntity.ok(result);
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
     * Lấy dữ liệu thống kê doanh thu và biểu đồ phân tích
     */
    @GetMapping("/stats")
    public ResponseEntity<?> getAdminBookingStats() {
        try {
            Map<String, Object> stats = ticketServiceClient.getAdminBookingStats();
            return ResponseEntity.ok(stats);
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
     * Cập nhật trạng thái đơn vé (Hủy vé, Xác nhận thanh toán)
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
        } catch (ResourceAccessException e) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("error", "Ticket service không khả dụng."));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi khi cập nhật trạng thái vé: " + e.getMessage()));
        }
    }
}
