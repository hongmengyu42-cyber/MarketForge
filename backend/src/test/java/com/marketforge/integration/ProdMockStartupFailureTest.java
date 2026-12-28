package com.marketforge.integration;

import com.marketforge.MarketforgeApplication;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Verifies that booting MarketForge with the prod profile and mock-enabled=true
 * fails startup immediately in StartupSecurityValidator.
 */
class ProdMockStartupFailureTest {

    @Test
    @DisplayName("Booting with prod profile and marketforge.payments.mock-enabled=true fails startup")
    void bootingProdWithMockEnabledFailsStartup() {
        PostgresIntegrationTestBase.POSTGRES.start();

        assertThatThrownBy(() -> {
            try (var ctx = new SpringApplicationBuilder(MarketforgeApplication.class)
                    .profiles("prod")
                    .web(WebApplicationType.NONE)
                    .run(
                            "--spring.datasource.url=" + PostgresIntegrationTestBase.POSTGRES.getJdbcUrl(),
                            "--spring.datasource.username=" + PostgresIntegrationTestBase.POSTGRES.getUsername(),
                            "--spring.datasource.password=" + PostgresIntegrationTestBase.POSTGRES.getPassword(),
                            "--jwt.secret=prod-startup-test-jwt-secret-key-minimum-32-chars",
                            "--stripe.api-key=sk_test_placeholder",
                            "--stripe.webhook-secret=whsec_placeholder",
                            "--marketforge.payments.mock-enabled=true"
                    )) {
                // Should never reach ready state
            }
        }).hasRootCauseInstanceOf(IllegalStateException.class)
                .hasStackTraceContaining("mock-enabled");
    }
}
