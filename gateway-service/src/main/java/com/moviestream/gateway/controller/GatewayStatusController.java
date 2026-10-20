package com.moviestream.gateway.controller;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/gateway")
public class GatewayStatusController {

    @Value("${services.backend.url:http://localhost:8081}")
    private String backendUrl;

    @Value("${services.ticket.url:http://localhost:8002}")
    private String ticketUrl;

    @Value("${services.ai-core.url:http://localhost:8000}")
    private String aiCoreUrl;

    @Value("${services.ai-cf.url:http://localhost:8001}")
    private String aiCfUrl;

    @GetMapping("/status")
    public ResponseEntity<Map<String, Object>> getStatus() {
        Map<String, Object> status = new LinkedHashMap<>();
        status.put("gateway", "MovieLoom Spring Cloud API Gateway");
        status.put("version", "1.0.0");
        status.put("status", "UP");
        status.put("timestamp", Instant.now().toString());

        Map<String, String> downstream = new LinkedHashMap<>();
        downstream.put("backend-service (Catalog, Auth, User, Rating)", backendUrl);
        downstream.put("ticket-service (Cinema, Showtimes, Booking, VNPay)", ticketUrl);
        downstream.put("ai-service-core (Candidate Retrieval, FAISS, Gemini)", aiCoreUrl);
        downstream.put("ai-service-cf (Item-based CF, Hybrid RecSys)", aiCfUrl);

        status.put("downstreamServices", downstream);
        return ResponseEntity.ok(status);
    }
}
