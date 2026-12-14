package com.moviestream.interaction_service.config;

import com.moviestream.interaction_service.service.JwtService;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

@Configuration
@EnableWebSecurity
public class SecurityConfig {

    @Bean
    public SecurityFilterChain filterChain(
            HttpSecurity http,
            JwtAuthenticationFilter jwtAuthenticationFilter,
            @Value("${internal.secret:${ai.cf.secret:}}") String internalSecret) throws Exception {
        InternalSecretFilter internalSecretFilter = new InternalSecretFilter(internalSecret);
        http
                .cors(cors -> cors.disable())
                .csrf(csrf -> csrf.disable())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .exceptionHandling(ex -> ex
                        .authenticationEntryPoint((request, response, authException) -> {
                            response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
                            response.setContentType("application/json;charset=UTF-8");
                            response.getWriter().write("{\"error\":\"Unauthorized\",\"message\":\"Token không hợp lệ hoặc đã hết hạn\"}");
                        })
                )
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers("/error", "/health", "/actuator/health").permitAll()
                        .requestMatchers("/v3/api-docs/**", "/swagger-ui/**", "/swagger-ui.html").permitAll()
                        .requestMatchers("/internal/**").hasRole("INTERNAL")
                        .requestMatchers("/api/v1/admin/reviews", "/api/v1/admin/reviews/**").hasRole("ADMIN")
                        .requestMatchers(HttpMethod.GET, "/api/v1/ratings/movie/**").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/ratings/stats/**").permitAll()
                        .requestMatchers("/api/v1/ratings/**").authenticated()
                        .requestMatchers("/api/v1/user/watchlist/**", "/api/v1/user/favorites/**", "/api/v1/user/watch-history/**").authenticated()
                        .requestMatchers("/api/v1/user-movies/**").authenticated()
                        .anyRequest().authenticated()
                )
                .addFilterBefore(internalSecretFilter, UsernamePasswordAuthenticationFilter.class)
                .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class);
        return http.build();
    }

    @Bean
    public JwtAuthenticationFilter jwtAuthenticationFilter(JwtService jwtService) {
        return new JwtAuthenticationFilter(jwtService);
    }
}

