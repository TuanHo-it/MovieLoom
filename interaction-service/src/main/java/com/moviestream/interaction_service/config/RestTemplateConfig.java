package com.moviestream.interaction_service.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestTemplate;

/**
 * Cau hinh RestTemplate voi timeout an toan de goi Movie Service va AI Cache Refresh
 */
@Configuration
public class RestTemplateConfig {

    @Bean
    public RestTemplate restTemplate() {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(3000); // 3 giay
        factory.setReadTimeout(5000);    // 5 giay
        return new RestTemplate(factory);
    }
}
