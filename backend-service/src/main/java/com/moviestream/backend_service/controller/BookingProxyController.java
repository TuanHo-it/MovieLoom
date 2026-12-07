package com.moviestream.backend_service.controller;

import com.moviestream.backend_service.service.JwtService;
import com.moviestream.backend_service.service.TicketServiceClient;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.boot.json.JsonParserFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.ResourceAccessException;

import java.util.Map;

@Tag(name = "Booking Proxy", description = "Proxy đặt vé & suất chiếu")
@RestController
@RequestMapping("/api/v1/booking")
@CrossOrigin(origins = "*")
public class BookingProxyController {

    private final TicketServiceClient ticketServiceClient;
    private final JwtService jwtService;

    public BookingProxyController(TicketServiceClient ticketServiceClient, JwtService jwtService) {
        this.ticketServiceClient = ticketServiceClient;
        this.jwtService = jwtService;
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

    // Xu ly rap chieu

    // Lay danh sach rap (public)
    @GetMapping("/cinemas")
    public ResponseEntity<?> getCinemas(
            @RequestParam(required = false) String movieId,
            @RequestParam(required = false) String city) {
        try {
            Map<String, Object> result = ticketServiceClient.getCinemas(movieId, city);
            return ResponseEntity.ok(result);
        } catch (HttpStatusCodeException e) {
            return forwardDownstreamError(e);
        } catch (ResourceAccessException e) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("error", "Ticket service không khả dụng. Vui lòng thử lại sau."));
        }
    }

    @GetMapping("/cinemas/{id}")
    public ResponseEntity<?> getCinemaById(@PathVariable String id) {
        try {
            return ResponseEntity.ok(ticketServiceClient.getCinemaById(id));
        } catch (HttpClientErrorException.NotFound e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("error", "Không tìm thấy rạp"));
        } catch (HttpStatusCodeException e) {
            return forwardDownstreamError(e);
        } catch (ResourceAccessException e) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("error", "Ticket service không khả dụng."));
        }
    }

    // Xu ly suat chieu

    // Lay danh sach suat chieu (public)
    @GetMapping("/showtimes")
    public ResponseEntity<?> getShowtimes(
            @RequestParam String cinemaId,
            @RequestParam String movieId,
            @RequestParam(required = false) String date) {
        try {
            return ResponseEntity.ok(ticketServiceClient.getShowtimes(cinemaId, movieId, date));
        } catch (HttpStatusCodeException e) {
            return forwardDownstreamError(e);
        } catch (ResourceAccessException e) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("error", "Ticket service không khả dụng."));
        }
    }

    // Lay so do ghe cua suat chieu (public)
    @GetMapping("/showtimes/{id}/seats")
    public ResponseEntity<?> getSeats(@PathVariable String id) {
        try {
            return ResponseEntity.ok(ticketServiceClient.getSeats(id));
        } catch (HttpStatusCodeException e) {
            return forwardDownstreamError(e);
        } catch (ResourceAccessException e) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("error", "Ticket service không khả dụng."));
        }
    }

    // Xu ly dat ve

    // Tao don dat ve va gan userId tu JWT
    @Operation(summary = "Proxy tạo đơn đặt vé xem phim", description = "Chuyển tiếp yêu cầu đặt vé sang Ticket Service.")
    @ApiResponses({
            @ApiResponse(responseCode = "201", description = "Tạo đơn đặt vé thành công"),
            @ApiResponse(responseCode = "400", description = "Dữ liệu không hợp lệ"),
            @ApiResponse(responseCode = "401", description = "Chưa đăng nhập"),
            @ApiResponse(responseCode = "409", description = "Ghế đã có người đặt trước đó"),
            @ApiResponse(responseCode = "503", description = "Dịch vụ vé tạm thời không khả dụng hoặc hệ thống đang bận xử lý suất chiếu (Lock contention)")
    })
    @PostMapping("/bookings")
    public ResponseEntity<?> createBooking(
            @RequestHeader("Authorization") String authHeader,
            @RequestBody Map<String, Object> body) {
        try {
            // Lay email tu JWT de gan vao payload gui ticket service
            String token = authHeader.replace("Bearer ", "");
            String username = jwtService.extractEmail(token);
            body.put("userId", username);

            Map<String, Object> result = ticketServiceClient.createBooking(body);
            return ResponseEntity.status(HttpStatus.CREATED).body(result);
        } catch (HttpStatusCodeException e) {
            return forwardDownstreamError(e);
        } catch (ResourceAccessException e) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("error", "Không thể kết nối đến dịch vụ vé. Vui lòng thử lại."));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi khi đặt vé: " + e.getMessage()));
        }
    }

    // Lay lich su ve cua nguoi dung hien tai
    @GetMapping("/bookings/my")
    public ResponseEntity<?> getMyBookings(
            @RequestHeader("Authorization") String authHeader) {
        try {
            String token = authHeader.replace("Bearer ", "");
            String username = jwtService.extractEmail(token);
            return ResponseEntity.ok(ticketServiceClient.getBookingsByUser(username));
        } catch (HttpStatusCodeException e) {
            return forwardDownstreamError(e);
        } catch (ResourceAccessException e) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("error", "Ticket service không khả dụng."));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi khi tải lịch sử vé: " + e.getMessage()));
        }
    }

    // Huy ve cua nguoi dung hien tai
    @DeleteMapping("/bookings/{id}")
    public ResponseEntity<?> cancelBooking(
            @PathVariable String id,
            @RequestHeader("Authorization") String authHeader) {
        try {
            String token = authHeader.replace("Bearer ", "");
            String username = jwtService.extractEmail(token);
            Map<String, Object> result = ticketServiceClient.cancelBooking(id, username);
            return ResponseEntity.ok(result);
        } catch (HttpClientErrorException.Forbidden e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", "Bạn không có quyền hủy vé này"));
        } catch (HttpStatusCodeException e) {
            return forwardDownstreamError(e);
        } catch (ResourceAccessException e) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("error", "Ticket service không khả dụng."));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi khi hủy vé: " + e.getMessage()));
        }
    }

    // Xu ly thanh toan VNPay

    // Tao URL thanh toan VNPay Sandbox
    @PostMapping("/payments/create-url")
    public ResponseEntity<?> createPaymentUrl(
            @RequestHeader("Authorization") String authHeader,
            @RequestBody Map<String, Object> body) {
        try {
            Map<String, Object> result = ticketServiceClient.createPaymentUrl(body);
            return ResponseEntity.ok(result);
        } catch (HttpStatusCodeException e) {
            return forwardDownstreamError(e);
        } catch (ResourceAccessException e) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("error", "Ticket service không khả dụng."));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi tạo URL thanh toán: " + e.getMessage()));
        }
    }

    // Nhan callback tra ve tu VNPay Sandbox (public)
    @GetMapping("/payments/vnpay-return")
    public ResponseEntity<?> handlePaymentReturn(@RequestParam Map<String, String> allParams) {
        try {
            Map<String, Object> result = ticketServiceClient.verifyPaymentReturn(allParams);
            return ResponseEntity.ok(result);
        } catch (HttpStatusCodeException e) {
            return forwardDownstreamError(e);
        } catch (ResourceAccessException e) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("error", "Ticket service không khả dụng."));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi xử lý kết quả thanh toán: " + e.getMessage()));
        }
    }
}
