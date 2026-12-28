package com.marketforge.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.lang.NonNull;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Multi-instance safe rate limiter backed by atomic PostgreSQL upserts.
 * Keys strictly on {@link HttpServletRequest#getRemoteAddr()} (relying on
 * Spring/Tomcat native RemoteIpValve with trusted internal-proxies rather
 * than spoofable X-Forwarded-For / X-Real-IP headers).
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class RateLimitFilter extends OncePerRequestFilter {

    private static final int AUTH_LIMIT_PER_MIN = 10;
    private static final int PAYMENT_LIMIT_PER_MIN = 20;
    private static final int GENERAL_LIMIT_PER_MIN = 120;
    private static final Duration WINDOW = Duration.ofMinutes(1);
    private static final int CLEANUP_EVERY_N_REQUESTS = 500;

    private final JdbcTemplate jdbcTemplate;
    private final AtomicInteger requestCounter = new AtomicInteger(0);

    private record Rule(String scope, int limit) {}

    private record HitResult(int count, Instant expiresAt) {}

    @Override
    protected void doFilterInternal(
            @NonNull HttpServletRequest request,
            @NonNull HttpServletResponse response,
            @NonNull FilterChain filterChain
    ) throws ServletException, IOException {

        if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
            filterChain.doFilter(request, response);
            return;
        }

        String uri = request.getRequestURI();
        if (shouldBypass(uri)) {
            filterChain.doFilter(request, response);
            return;
        }

        Rule rule = resolveRule(uri);
        if (rule == null) {
            filterChain.doFilter(request, response);
            return;
        }

        // Only trust Tomcat's RemoteIpValve (configured via internal-proxies), never raw client headers.
        String clientIp = request.getRemoteAddr();
        if (clientIp == null || clientIp.isBlank()) {
            clientIp = "unknown";
        }

        HitResult hit = incrementAndCheck(rule.scope() + ":" + clientIp);
        if (hit.count() <= rule.limit()) {
            response.setHeader("X-RateLimit-Remaining", String.valueOf(Math.max(0, rule.limit() - hit.count())));
            filterChain.doFilter(request, response);
        } else {
            long waitSeconds = Math.max(1L, Duration.between(Instant.now(), hit.expiresAt()).getSeconds());
            log.warn("Rate limit exceeded for IP: {} on URI: {} ({}/{}). Wait: {}s",
                    clientIp, uri, hit.count(), rule.limit(), waitSeconds);

            response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.setHeader("Retry-After", String.valueOf(waitSeconds));
            response.setHeader("X-RateLimit-Remaining", "0");

            String body = String.format(
                    "{\"success\":false,\"error\":\"TOO_MANY_REQUESTS\",\"message\":\"Too many requests. Please try again in %d seconds.\"}",
                    waitSeconds
            );
            response.getWriter().write(body);
        }
    }

    private HitResult incrementAndCheck(String bucketKey) {
        Instant now = Instant.now();
        Instant expires = now.plus(WINDOW);
        Timestamp nowTs = Timestamp.from(now);
        Timestamp expiresTs = Timestamp.from(expires);

        if (requestCounter.incrementAndGet() % CLEANUP_EVERY_N_REQUESTS == 0) {
            try {
                jdbcTemplate.update("DELETE FROM rate_limit_buckets WHERE expires_at < ?", nowTs);
            } catch (Exception e) {
                log.debug("Expired rate_limit_buckets cleanup skipped: {}", e.getMessage());
            }
        }

        return jdbcTemplate.queryForObject("""
                INSERT INTO rate_limit_buckets (bucket_key, window_start, count, expires_at)
                VALUES (?, ?, 1, ?)
                ON CONFLICT (bucket_key) DO UPDATE SET
                    window_start = CASE WHEN rate_limit_buckets.expires_at <= ? THEN EXCLUDED.window_start ELSE rate_limit_buckets.window_start END,
                    count        = CASE WHEN rate_limit_buckets.expires_at <= ? THEN 1 ELSE rate_limit_buckets.count + 1 END,
                    expires_at   = CASE WHEN rate_limit_buckets.expires_at <= ? THEN EXCLUDED.expires_at ELSE rate_limit_buckets.expires_at END
                RETURNING count, expires_at
                """,
                (rs, rowNum) -> new HitResult(rs.getInt("count"), rs.getTimestamp("expires_at").toInstant()),
                bucketKey, nowTs, expiresTs, nowTs, nowTs, nowTs);
    }

    private boolean shouldBypass(String uri) {
        return uri.startsWith("/swagger-ui") ||
               uri.startsWith("/v3/api-docs") ||
               uri.startsWith("/api-docs") ||
               uri.startsWith("/actuator") ||
               uri.startsWith("/uploads/") ||
               uri.startsWith("/ws") ||
               uri.startsWith("/api/v1/webhooks/stripe");
    }

    private Rule resolveRule(String uri) {
        if (uri.startsWith("/api/v1/auth/")) {
            return new Rule("auth", AUTH_LIMIT_PER_MIN);
        }
        if (uri.startsWith("/api/v1/payments/")) {
            return new Rule("payment", PAYMENT_LIMIT_PER_MIN);
        }
        if (uri.startsWith("/api/v1/")) {
            return new Rule("general", GENERAL_LIMIT_PER_MIN);
        }
        return null;
    }
}
