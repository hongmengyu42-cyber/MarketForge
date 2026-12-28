package com.marketforge.integration;

import com.marketforge.config.CorrelationIdFilter;
import com.marketforge.config.StartupSecurityValidator;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.*;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.util.ReflectionTestUtils;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ObservabilityAndValidatorTest extends CharacterizationHttpTestSupport {

    @Autowired private TestRestTemplate restTemplate;

    @Test
    @DisplayName("CorrelationIdFilter generates X-Request-Id and echoes safe client-supplied IDs")
    void correlationIdIsGeneratedAndEchoed() {
        ResponseEntity<String> generated = restTemplate.getForEntity("/api/v1/categories", String.class);
        assertThat(generated.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(generated.getHeaders().getFirst(CorrelationIdFilter.HEADER_NAME)).isNotBlank();

        HttpHeaders h = new HttpHeaders();
        h.set(CorrelationIdFilter.HEADER_NAME, "req-trace-123.abc");
        ResponseEntity<String> echoed = restTemplate.exchange(
                "/api/v1/categories", HttpMethod.GET, new HttpEntity<>(h), String.class);
        assertThat(echoed.getHeaders().getFirst(CorrelationIdFilter.HEADER_NAME))
                .isEqualTo("req-trace-123.abc");
    }

    @Test
    @DisplayName("Actuator /health is public while /metrics requires ADMIN role")
    void actuatorHealthPublicAndMetricsAdminOnly() {
        ResponseEntity<String> health = restTemplate.getForEntity("/actuator/health", String.class);
        assertThat(health.getStatusCode()).isEqualTo(HttpStatus.OK);

        ResponseEntity<String> unauthMetrics = restTemplate.getForEntity("/actuator/metrics", String.class);
        assertThat(unauthMetrics.getStatusCode()).isIn(HttpStatus.UNAUTHORIZED, HttpStatus.FORBIDDEN);
    }

    @Test
    @DisplayName("StartupSecurityValidator fails prod startup when DB_PASSWORD or enabled VAULT_SECRET is missing")
    void startupValidatorChecksDbPasswordAndVaultSecretInProd() {
        MockEnvironment prodEnv = new MockEnvironment();
        prodEnv.setActiveProfiles("prod");
        StartupSecurityValidator validator = new StartupSecurityValidator(prodEnv);
        ReflectionTestUtils.setField(validator, "strictSecurity", true);
        ReflectionTestUtils.setField(validator, "mockPaymentsEnabled", false);
        ReflectionTestUtils.setField(validator, "jwtSecret", "a-very-strong-unique-prod-jwt-secret-key-over-32-chars");
        ReflectionTestUtils.setField(validator, "stripeApiKey", "sk_live_real_format_key");
        ReflectionTestUtils.setField(validator, "stripeWebhookSecret", "whsec_live_test_value");
        ReflectionTestUtils.setField(validator, "dbPassword", "");

        assertThatThrownBy(() -> validator.onApplicationEvent(null))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("DB_PASSWORD");

        ReflectionTestUtils.setField(validator, "dbPassword", "strong-db-pw");
        ReflectionTestUtils.setField(validator, "googleClientId", "test-client-id.apps.googleusercontent.com");
        ReflectionTestUtils.setField(validator, "stripeApiKey", "sk_live_real_format_key");
        ReflectionTestUtils.setField(validator, "ipCertificateEnabled", true);
        ReflectionTestUtils.setField(validator, "vaultSecret", "");

        assertThatThrownBy(() -> validator.onApplicationEvent(null))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("VAULT_SECRET");
    }
}
