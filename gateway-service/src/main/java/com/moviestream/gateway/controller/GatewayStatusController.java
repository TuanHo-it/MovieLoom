package com.moviestream.gateway.controller;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/gateway")
@CrossOrigin(
        origins = {
                "http://localhost:5173",
                "http://localhost:3000",
                "http://127.0.0.1:5173"
        },
        allowCredentials = "true"
)
public class GatewayStatusController {

    @GetMapping("/status")
    public ResponseEntity<Map<String, Object>> getStatus() {
        Map<String, Object> status = new LinkedHashMap<>();
        status.put("gateway", "MovieLoom Spring Cloud API Gateway");
        status.put("version", "1.0.0");
        status.put("status", "UP");
        status.put("timestamp", Instant.now().toString());
        status.put("services", List.of(
                "backend-service",
                "ticket-service",
                "ai-service-core",
                "ai-service-cf"
        ));
        return ResponseEntity.ok(status);
    }
}
