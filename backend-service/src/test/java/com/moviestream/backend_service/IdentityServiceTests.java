package com.moviestream.backend_service;

import com.moviestream.backend_service.config.InternalSecretFilter;
import com.moviestream.backend_service.controller.AdminBookingController;
import com.moviestream.backend_service.controller.AdminStatsController;
import com.moviestream.backend_service.controller.AuthController;
import com.moviestream.backend_service.controller.BookingProxyController;
import com.moviestream.backend_service.controller.InternalUserController;
import com.moviestream.backend_service.controller.UserController;
import com.moviestream.backend_service.dto.AdminStatsDTO;
import com.moviestream.backend_service.dto.AuthResponseDTO;
import com.moviestream.backend_service.dto.LoginRequestDTO;
import com.moviestream.backend_service.dto.RegisterRequestDTO;
import com.moviestream.backend_service.entity.User;
import com.moviestream.backend_service.repository.UserRepository;
import com.moviestream.backend_service.service.AuthService;
import com.moviestream.backend_service.service.JwtService;
import com.moviestream.backend_service.service.TicketServiceClient;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.Example;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.repository.query.FluentQuery;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RequestCallback;
import org.springframework.web.client.ResponseExtractor;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Function;

import static org.junit.jupiter.api.Assertions.*;

class IdentityServiceTests {

    private InMemoryUserRepository userRepository;
    private PlainPasswordEncoder passwordEncoder;
    private JwtService jwtService;
    private AuthService authService;
    private AuthController authController;
    private UserController userController;

    private static final String TEST_SECRET = "01234567890123456789012345678901"; // Khoa 32 byte

    @BeforeEach
    void setUp() {
        userRepository = new InMemoryUserRepository();
        passwordEncoder = new PlainPasswordEncoder();
        jwtService = new JwtService(TEST_SECRET, 86400000L);
        authService = new AuthService(userRepository, passwordEncoder, jwtService, "admin@moviestream.com");
        authController = new AuthController(authService);
        userController = new UserController(userRepository);
    }

    @Test
    @DisplayName("Đăng ký người dùng mới thành công và tạo JWT hợp lệ")
    void testRegisterSuccess() {
        RegisterRequestDTO request = new RegisterRequestDTO();
        request.setEmail("newuser@example.com");
        request.setPassword("password123");
        request.setFullName("New User");

        ResponseEntity<?> response = authController.register(request);
        assertEquals(HttpStatus.CREATED, response.getStatusCode());
        assertNotNull(response.getBody());

        AuthResponseDTO authDTO = (AuthResponseDTO) response.getBody();
        assertEquals("newuser@example.com", authDTO.getEmail());
        assertEquals("USER", authDTO.getRole());
        assertTrue(jwtService.isValid(authDTO.getToken()));
        assertEquals("newuser@example.com", jwtService.extractEmail(authDTO.getToken()));
        assertEquals(1, userRepository.count());
    }

    @Test
    @DisplayName("Đăng ký thất bại khi email đã tồn tại")
    void testRegisterDuplicateEmail() {
        User existing = new User();
        existing.setEmail("existing@example.com");
        existing.setPassword("pass");
        existing.setFullName("Existing");
        userRepository.save(existing);

        RegisterRequestDTO request = new RegisterRequestDTO();
        request.setEmail("existing@example.com");
        request.setPassword("password123");
        request.setFullName("Existing User");

        assertThrows(IllegalStateException.class, () -> authService.register(request));
    }

    @Test
    @DisplayName("Đăng ký thất bại khi định dạng email không hợp lệ (chống Postman gửi email rác)")
    void testRegisterInvalidEmailFormat() {
        RegisterRequestDTO request = new RegisterRequestDTO();
        request.setEmail("not-an-email");
        request.setPassword("password123");
        request.setFullName("Spam User");

        MockHttpServletRequest servletReq = new MockHttpServletRequest("POST", "/api/v1/auth/register");
        servletReq.setRemoteAddr("203.0.113.10");

        ResponseEntity<?> response = authController.register(request, servletReq);
        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        assertEquals(0, userRepository.count());
    }

    @Test
    @DisplayName("Chặn spam đăng ký liên tục từ cùng 1 IP bằng HTTP 429 Too Many Requests")
    void testRegisterRateLimitBlocksPostmanSpam() {
        AuthController strictController = new AuthController(authService, 3, 10);
        MockHttpServletRequest spamReq = new MockHttpServletRequest("POST", "/api/v1/auth/register");
        spamReq.addHeader("X-Real-IP", "198.51.100.25");
        spamReq.addHeader("X-Forwarded-For", "1.2.3.4"); // Gia mao X-Forwarded-For van bi bat dung X-Real-IP

        for (int i = 1; i <= 3; i++) {
            RegisterRequestDTO req = new RegisterRequestDTO();
            req.setEmail("user" + i + "@example.com");
            req.setPassword("password123");
            req.setFullName("User " + i);
            ResponseEntity<?> res = strictController.register(req, spamReq);
            assertEquals(HttpStatus.CREATED, res.getStatusCode());
        }

        RegisterRequestDTO fourthReq = new RegisterRequestDTO();
        fourthReq.setEmail("user4@example.com");
        fourthReq.setPassword("password123");
        fourthReq.setFullName("User 4");

        ResponseEntity<?> blockedRes = strictController.register(fourthReq, spamReq);
        assertEquals(HttpStatus.TOO_MANY_REQUESTS, blockedRes.getStatusCode());
        assertEquals(3, userRepository.count());
    }

    @Test
    @DisplayName("Đăng nhập thành công trả về token và thông tin user")
    void testLoginSuccess() {
        User user = new User();
        user.setEmail("user@example.com");
        user.setPassword(passwordEncoder.encode("secretPass"));
        user.setFullName("Valid User");
        user.setRole("USER");
        userRepository.save(user);

        LoginRequestDTO request = new LoginRequestDTO();
        request.setEmail("user@example.com");
        request.setPassword("secretPass");

        ResponseEntity<?> response = authController.login(request);
        assertEquals(HttpStatus.OK, response.getStatusCode());

        AuthResponseDTO authDTO = (AuthResponseDTO) response.getBody();
        assertNotNull(authDTO);
        assertEquals("user@example.com", authDTO.getEmail());
        assertTrue(jwtService.isValid(authDTO.getToken()));
    }

    @Test
    @DisplayName("Đăng nhập thất bại khi sai mật khẩu")
    void testLoginWrongPassword() {
        User user = new User();
        user.setEmail("user@example.com");
        user.setPassword(passwordEncoder.encode("correctPass"));
        userRepository.save(user);

        LoginRequestDTO request = new LoginRequestDTO();
        request.setEmail("user@example.com");
        request.setPassword("wrongPass");

        assertThrows(IllegalArgumentException.class, () -> authService.login(request));
    }

    @Test
    @DisplayName("Truy vấn profile người dùng hiện tại (GET /api/v1/user/me)")
    void testGetCurrentUserProfile() {
        User user = new User();
        user.setEmail("alice@example.com");
        user.setFullName("Alice");
        user.setRole("USER");
        User saved = userRepository.save(user);

        Authentication auth = new UsernamePasswordAuthenticationToken("alice@example.com", null);

        var response = userController.getCurrentUser(auth);
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertNotNull(response.getBody());
        assertEquals(saved.getId(), response.getBody().userId());
        assertEquals("Alice", response.getBody().fullName());
        assertEquals("USER", response.getBody().role());
    }

    // Test tong hop thong ke admin

    @Test
    @DisplayName("Admin Stats Composition: Tất cả downstreams phản hồi bình thường")
    void testAdminStatsAllDownstreamsHealthy() {
        for (int i = 0; i < 50; i++) {
            User u = new User();
            u.setEmail("u" + i + "@example.com");
            u.setPassword("pass");
            userRepository.save(u);
        }

        StubRestTemplate restTemplate = new StubRestTemplate();
        restTemplate.movieStats = Map.of(
                "totalMovies", 120,
                "recentMovies", List.of(
                        Map.of("id", 1, "title", "Movie A", "posterPath", "/a.jpg", "voteAverage", 8.5, "releaseDate", "2026-01-01")
                )
        );
        restTemplate.ratingStats = Map.of("totalRatings", 350);

        StubTicketServiceClient ticketClient = new StubTicketServiceClient();
        ticketClient.stats = Map.of("totalBookings", 80, "totalRevenue", 12000000L);

        AdminStatsController statsController = new AdminStatsController(
                userRepository, ticketClient, restTemplate, "http://localhost:8082", "http://localhost:8083");
        ResponseEntity<AdminStatsDTO> response = statsController.getStats();

        assertEquals(HttpStatus.OK, response.getStatusCode());
        AdminStatsDTO dto = response.getBody();
        assertNotNull(dto);
        assertEquals(50L, dto.totalUsers());
        assertEquals(120L, dto.totalMovies());
        assertEquals(350L, dto.totalRatings());
        assertEquals(80L, dto.totalBookings());
        assertEquals(12000000L, dto.totalRevenue());
        assertEquals(1, dto.recentMovies().size());
        assertEquals("Movie A", dto.recentMovies().get(0).getTitle());
    }

    @Test
    @DisplayName("Admin Stats Composition: Movie Service ngừng hoạt động -> Graceful fallback")
    void testAdminStatsMovieServiceDown() {
        for (int i = 0; i < 15; i++) {
            User u = new User();
            u.setEmail("user" + i + "@example.com");
            u.setPassword("pass");
            userRepository.save(u);
        }

        StubRestTemplate restTemplate = new StubRestTemplate();
        restTemplate.movieThrows = true; // Mo phong movie-service ngung hoat dong
        restTemplate.ratingStats = Map.of("totalRatings", 200);

        StubTicketServiceClient ticketClient = new StubTicketServiceClient();
        ticketClient.stats = Map.of("totalBookings", 15, "totalRevenue", 1500000L);

        AdminStatsController statsController = new AdminStatsController(
                userRepository, ticketClient, restTemplate, "http://localhost:8082", "http://localhost:8083");
        ResponseEntity<AdminStatsDTO> response = statsController.getStats();

        assertEquals(HttpStatus.OK, response.getStatusCode());
        AdminStatsDTO dto = response.getBody();
        assertNotNull(dto);
        assertEquals(15L, dto.totalUsers());
        assertEquals(0L, dto.totalMovies()); // Fallback an toan
        assertTrue(dto.recentMovies().isEmpty()); // Fallback an toan
        assertEquals(200L, dto.totalRatings());
        assertEquals(15L, dto.totalBookings());
    }

    @Test
    @DisplayName("Admin Stats Composition: Interaction Service & Ticket Service đều ngừng hoạt động")
    void testAdminStatsMultipleDownstreamsDown() {
        User u = new User();
        u.setEmail("single@example.com");
        u.setPassword("pass");
        userRepository.save(u);

        StubRestTemplate restTemplate = new StubRestTemplate();
        restTemplate.movieThrows = true;
        restTemplate.ratingThrows = true;

        StubTicketServiceClient ticketClient = new StubTicketServiceClient();
        ticketClient.throwsException = true;

        AdminStatsController statsController = new AdminStatsController(
                userRepository, ticketClient, restTemplate, "http://localhost:8082", "http://localhost:8083");
        ResponseEntity<AdminStatsDTO> response = statsController.getStats();

        assertEquals(HttpStatus.OK, response.getStatusCode());
        AdminStatsDTO dto = response.getBody();
        assertNotNull(dto);
        assertEquals(1L, dto.totalUsers());
        assertEquals(0L, dto.totalMovies());
        assertEquals(0L, dto.totalRatings());
        assertEquals(0L, dto.totalBookings());
        assertEquals(0L, dto.totalRevenue());
    }

    // Test API noi bo va filter secret

    @Test
    @DisplayName("InternalUserController: Trả id & email tối thiểu cho user tồn tại và 404 khi không có")
    void testInternalUserLookup() {
        User u = new User();
        u.setEmail("legacy@example.com");
        u.setPassword("pass");
        u.setFullName("Legacy User");
        User saved = userRepository.save(u);

        InternalUserController internalController = new InternalUserController(userRepository);
        ResponseEntity<?> okRes = internalController.getInternalUserLookup(saved.getId());
        assertEquals(HttpStatus.OK, okRes.getStatusCode());
        @SuppressWarnings("unchecked")
        Map<String, Object> body = (Map<String, Object>) okRes.getBody();
        assertNotNull(body);
        assertEquals(saved.getId(), body.get("id"));
        assertEquals("legacy@example.com", body.get("email"));
        assertFalse(body.containsKey("password"));

        ResponseEntity<?> notFoundRes = internalController.getInternalUserLookup(999999L);
        assertEquals(HttpStatus.NOT_FOUND, notFoundRes.getStatusCode());
    }

    @Test
    @DisplayName("InternalSecretFilter: Fail-closed 403 khi thiếu/sai secret và cho qua khi hợp lệ")
    void testInternalSecretFilter() throws Exception {
        InternalSecretFilter filter = new InternalSecretFilter("r4-internal-secret-123");

        MockHttpServletRequest missingReq = new MockHttpServletRequest("GET", "/internal/users/1");
        MockHttpServletResponse missingRes = new MockHttpServletResponse();
        MockFilterChain missingChain = new MockFilterChain();
        filter.doFilter(missingReq, missingRes, missingChain);
        assertEquals(403, missingRes.getStatus());
        assertNull(missingChain.getRequest());

        MockHttpServletRequest wrongReq = new MockHttpServletRequest("GET", "//internal/users/1");
        wrongReq.addHeader("X-Internal-Secret", "wrong-secret");
        MockHttpServletResponse wrongRes = new MockHttpServletResponse();
        MockFilterChain wrongChain = new MockFilterChain();
        filter.doFilter(wrongReq, wrongRes, wrongChain);
        assertEquals(403, wrongRes.getStatus());
        assertNull(wrongChain.getRequest());

        MockHttpServletRequest validReq = new MockHttpServletRequest("GET", "/internal/users/1");
        validReq.addHeader("X-Internal-Secret", "r4-internal-secret-123");
        MockHttpServletResponse validRes = new MockHttpServletResponse();
        MockFilterChain validChain = new MockFilterChain();
        filter.doFilter(validReq, validRes, validChain);
        assertEquals(200, validRes.getStatus());
        assertNotNull(validChain.getRequest());
    }

    // Test proxy dat ve va thanh toan

    @Test
    @DisplayName("F-01: TicketServiceClient.verifyPaymentReturn & getAdminBookings chỉ encode query params đúng 1 lần (không bị %2520)")
    void testTicketServiceClientNoDoubleUrlEncoding() {
        UriCapturingRestTemplate capturingRestTemplate = new UriCapturingRestTemplate();
        TicketServiceClient client = new TicketServiceClient(
                capturingRestTemplate,
                "http://localhost:8002",
                "http://localhost:8004",
                "test-internal-secret"
        );

        Map<String, String> vnpParams = new LinkedHashMap<>();
        vnpParams.put("vnp_Amount", "9000000");
        vnpParams.put("vnp_OrderInfo", "Thanh toan ve Lat Mat 7: Mot Dieu Uoc - Ma: BK123");
        vnpParams.put("vnp_TxnRef", "TX123");
        vnpParams.put("vnp_SecureHash", "abcdef123456");

        client.verifyPaymentReturn(vnpParams);

        URI paymentUri = capturingRestTemplate.lastUri;
        assertNotNull(paymentUri);
        String rawQuery = paymentUri.getRawQuery();
        assertTrue(rawQuery.contains("vnp_OrderInfo=Thanh%20toan%20ve%20Lat%20Mat%207:%20Mot%20Dieu%20Uoc%20-%20Ma:%20BK123"),
                "Expected single-encoded %20 in raw query, actual: " + rawQuery);
        assertFalse(rawQuery.contains("%2520"),
                "Must NOT double-encode spaces into %2520, actual: " + rawQuery);

        client.getAdminBookings(Map.of("search", "CGV Bà Triệu", "page", "1"));
        String adminRawQuery = capturingRestTemplate.lastUri.getRawQuery();
        assertFalse(adminRawQuery.contains("%25"),
                "Admin search query must NOT be double-encoded: " + adminRawQuery);
        assertEquals("/admin/bookings", capturingRestTemplate.lastUri.getPath());

        client.getCinemas("550", "TP. Hồ Chí Minh");
        String cinemaRawQuery = capturingRestTemplate.lastUri.getRawQuery();
        assertFalse(cinemaRawQuery.contains("%25"),
                "City query must NOT be double-encoded: " + cinemaRawQuery);
    }

    @Test
    @DisplayName("F-07: BookingProxyController & AdminBookingController giữ nguyên mã 4xx và JSON lỗi từ downstream thay vì bọc 500")
    void testProxyControllersPreserveDownstream4xxErrors() {
        TicketServiceClient errorClient = new TicketServiceClient(null, "http://localhost:8002") {
            @Override
            public Map<String, Object> createBooking(Map<String, Object> bookingPayload) {
                String json = "{\"error\":\"Ghế [A1] đã có người đặt trước đó.\",\"occupiedSeats\":[\"A1\"]}";
                throw HttpClientErrorException.create(
                        HttpStatus.CONFLICT,
                        "Conflict",
                        HttpHeaders.EMPTY,
                        json.getBytes(StandardCharsets.UTF_8),
                        StandardCharsets.UTF_8
                );
            }

            @Override
            public Map<String, Object> verifyPaymentReturn(Map<String, String> allParams) {
                String json = "{\"success\":false,\"isVerified\":false,\"error\":\"Chữ ký giao dịch không hợp lệ (Invalid Checksum)\"}";
                throw HttpClientErrorException.create(
                        HttpStatus.BAD_REQUEST,
                        "Bad Request",
                        HttpHeaders.EMPTY,
                        json.getBytes(StandardCharsets.UTF_8),
                        StandardCharsets.UTF_8
                );
            }

            @Override
            public Map<String, Object> updateAdminBookingStatus(String bookingId, Map<String, Object> payload) {
                String json = "{\"error\":\"Không thể hủy đơn vé đã thanh toán thành công (PAID)\"}";
                throw HttpClientErrorException.create(
                        HttpStatus.BAD_REQUEST,
                        "Bad Request",
                        HttpHeaders.EMPTY,
                        json.getBytes(StandardCharsets.UTF_8),
                        StandardCharsets.UTF_8
                );
            }
        };

        User buyer = new User();
        buyer.setId(10L);
        buyer.setEmail("buyer@example.com");
        buyer.setRole("USER");
        buyer.setFullName("Buyer");
        String validToken = jwtService.generateToken(buyer);
        BookingProxyController bookingController = new BookingProxyController(errorClient, jwtService);
        AdminBookingController adminController = new AdminBookingController(errorClient);

        ResponseEntity<?> conflictRes = bookingController.createBooking("Bearer " + validToken, new HashMap<>());
        assertEquals(HttpStatus.CONFLICT, conflictRes.getStatusCode());
        @SuppressWarnings("unchecked")
        Map<String, Object> conflictBody = (Map<String, Object>) conflictRes.getBody();
        assertNotNull(conflictBody);
        assertEquals("Ghế [A1] đã có người đặt trước đó.", conflictBody.get("error"));

        ResponseEntity<?> checksumRes = bookingController.handlePaymentReturn(Map.of("vnp_TxnRef", "TX1"));
        assertEquals(HttpStatus.BAD_REQUEST, checksumRes.getStatusCode());
        @SuppressWarnings("unchecked")
        Map<String, Object> checksumBody = (Map<String, Object>) checksumRes.getBody();
        assertNotNull(checksumBody);
        assertEquals(false, checksumBody.get("isVerified"));

        ResponseEntity<?> adminBadReq = adminController.updateBookingStatus("BK1", Map.of("status", "CANCELLED"));
        assertEquals(HttpStatus.BAD_REQUEST, adminBadReq.getStatusCode());
    }

    private static class UriCapturingRestTemplate extends RestTemplate {
        URI lastUri;

        @Override
        public <T> T execute(URI url, HttpMethod method, RequestCallback requestCallback,
                             ResponseExtractor<T> responseExtractor) throws RestClientException {
            this.lastUri = url;
            @SuppressWarnings("unchecked")
            T dummy = (T) ResponseEntity.ok(Map.of("success", true));
            return dummy;
        }
    }

    // Cac lop gia lap dung cho unit test

    private static class PlainPasswordEncoder implements PasswordEncoder {
        @Override
        public String encode(CharSequence rawPassword) {
            return "ENC_" + rawPassword;
        }

        @Override
        public boolean matches(CharSequence rawPassword, String encodedPassword) {
            return ("ENC_" + rawPassword).equals(encodedPassword);
        }
    }

    private static class StubRestTemplate extends RestTemplate {
        Map<String, Object> movieStats;
        Map<String, Object> ratingStats;
        boolean movieThrows = false;
        boolean ratingThrows = false;

        @Override
        public <T> T getForObject(String url, Class<T> responseType, Object... uriVariables) throws RestClientException {
            if (url.contains("/api/v1/movies/stats/summary")) {
                if (movieThrows) throw new RestClientException("Movie service unavailable");
                return responseType.cast(movieStats);
            }
            if (url.contains("/api/v1/ratings/stats/count")) {
                if (ratingThrows) throw new RestClientException("Interaction service unavailable");
                return responseType.cast(ratingStats);
            }
            return null;
        }
    }

    private static class StubTicketServiceClient extends TicketServiceClient {
        Map<String, Object> stats;
        boolean throwsException = false;

        public StubTicketServiceClient() {
            super(null, "http://localhost:8002");
        }

        @Override
        public Map<String, Object> getAdminBookingStats() {
            if (throwsException) throw new RuntimeException("Ticket service error");
            return stats;
        }
    }

    private static class InMemoryUserRepository implements UserRepository {
        private final Map<Long, User> store = new ConcurrentHashMap<>();
        private final AtomicLong idGen = new AtomicLong(1);

        @Override
        public Optional<User> findByEmailIgnoreCase(String email) {
            return store.values().stream()
                    .filter(u -> u.getEmail() != null && u.getEmail().equalsIgnoreCase(email))
                    .findFirst();
        }

        @Override
        public boolean existsByEmailIgnoreCase(String email) {
            return findByEmailIgnoreCase(email).isPresent();
        }

        @Override
        public <S extends User> S save(S entity) {
            if (entity.getId() == null) {
                entity.setId(idGen.getAndIncrement());
            }
            store.put(entity.getId(), entity);
            return entity;
        }

        @Override
        public long count() {
            return store.size();
        }

        @Override
        public Optional<User> findById(Long aLong) {
            return Optional.ofNullable(store.get(aLong));
        }

        @Override
        public boolean existsById(Long aLong) {
            return store.containsKey(aLong);
        }

        @Override public <S extends User> List<S> saveAll(Iterable<S> entities) { throw new UnsupportedOperationException(); }
        @Override public List<User> findAll() { return new ArrayList<>(store.values()); }
        @Override public List<User> findAllById(Iterable<Long> longs) { throw new UnsupportedOperationException(); }
        @Override public void deleteById(Long aLong) { store.remove(aLong); }
        @Override public void delete(User entity) { store.remove(entity.getId()); }
        @Override public void deleteAllById(Iterable<? extends Long> longs) { throw new UnsupportedOperationException(); }
        @Override public void deleteAll(Iterable<? extends User> entities) { throw new UnsupportedOperationException(); }
        @Override public void deleteAll() { store.clear(); }
        @Override public void flush() {}
        @Override public <S extends User> S saveAndFlush(S entity) { return save(entity); }
        @Override public <S extends User> List<S> saveAllAndFlush(Iterable<S> entities) { throw new UnsupportedOperationException(); }
        @Override public void deleteAllInBatch(Iterable<User> entities) {}
        @Override public void deleteAllByIdInBatch(Iterable<Long> longs) {}
        @Override public void deleteAllInBatch() {}
        @Override public User getOne(Long aLong) { return store.get(aLong); }
        @Override public User getById(Long aLong) { return store.get(aLong); }
        @Override public User getReferenceById(Long aLong) { return store.get(aLong); }
        @Override public <S extends User> Optional<S> findOne(Example<S> example) { return Optional.empty(); }
        @Override public <S extends User> List<S> findAll(Example<S> example) { return List.of(); }
        @Override public <S extends User> List<S> findAll(Example<S> example, Sort sort) { return List.of(); }
        @Override public <S extends User> Page<S> findAll(Example<S> example, Pageable pageable) { return Page.empty(); }
        @Override public <S extends User> long count(Example<S> example) { return 0; }
        @Override public <S extends User> boolean exists(Example<S> example) { return false; }
        @Override public <S extends User, R> R findBy(Example<S> example, Function<FluentQuery.FetchableFluentQuery<S>, R> queryFunction) { return null; }
        @Override public List<User> findAll(Sort sort) { return new ArrayList<>(store.values()); }
        @Override public Page<User> findAll(Pageable pageable) { return Page.empty(); }
        @Override public Page<User> findByFullNameContainingIgnoreCaseOrEmailContainingIgnoreCase(String fullName, String email, Pageable pageable) { return Page.empty(); }
    }
}
