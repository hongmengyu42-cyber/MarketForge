package com.marketforge.integration;

import com.marketforge.security.RateLimitFilter;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.assertj.core.api.Assertions.assertThat;

class RateLimitSecurityTest extends PostgresIntegrationTestBase {

    @Autowired private JdbcTemplate jdbcTemplate;

    @Test
    @DisplayName("PostgreSQL-backed RateLimitFilter shares state across instances and ignores spoofed X-Forwarded-For")
    void rateLimitIsDistributedAndIgnoresSpoofedForwardedHeaders() throws Exception {
        jdbcTemplate.update("DELETE FROM rate_limit_buckets");

        // Two independent filter instances simulating two app replicas sharing PostgreSQL
        RateLimitFilter instanceA = new RateLimitFilter(jdbcTemplate);
        RateLimitFilter instanceB = new RateLimitFilter(jdbcTemplate);
        String clientIp = "198.51.100.77";

        for (int i = 1; i <= 10; i++) {
            MockHttpServletRequest req = new MockHttpServletRequest("POST", "/api/v1/auth/login");
            req.setRemoteAddr(clientIp);
            // Attacker spoofs a different X-Forwarded-For on every request
            req.addHeader("X-Forwarded-For", "203.0.113." + i);
            req.addHeader("X-Real-IP", "203.0.113." + (i + 50));
            MockHttpServletResponse resp = new MockHttpServletResponse();

            RateLimitFilter target = (i % 2 == 0) ? instanceB : instanceA;
            target.doFilter(req, resp, new MockFilterChain());
            assertThat(resp.getStatus()).isEqualTo(200);
        }

        // 11th request across replica B MUST be rejected with 429 despite spoofed headers
        MockHttpServletRequest blockedReq = new MockHttpServletRequest("POST", "/api/v1/auth/login");
        blockedReq.setRemoteAddr(clientIp);
        blockedReq.addHeader("X-Forwarded-For", "192.0.2.250");
        MockHttpServletResponse blockedResp = new MockHttpServletResponse();
        instanceB.doFilter(blockedReq, blockedResp, new MockFilterChain());
        assertThat(blockedResp.getStatus()).isEqualTo(429);
        assertThat(blockedResp.getHeader("Retry-After")).isNotBlank();
    }
}
