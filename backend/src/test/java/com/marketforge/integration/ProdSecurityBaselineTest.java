package com.marketforge.integration;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.marketforge.MarketforgeApplication;
import com.marketforge.config.DataSeeder;
import com.marketforge.dto.response.EmailLogDto;
import com.marketforge.entity.EmailLog;
import com.marketforge.entity.User;
import com.marketforge.repository.*;
import com.marketforge.service.EmailService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.verifyNoInteractions;

class ProdSecurityBaselineTest extends PostgresIntegrationTestBase {

    @Autowired private UserRepository userRepository;
    @Autowired private EmailLogRepository emailLogRepository;
    @Autowired private EmailService emailService;
    @Autowired private FinancialLedgerAccountRepository ledgerAccountRepository;
    @Autowired private CategoryRepository categoryRepository;
    @Autowired private SkillRepository skillRepository;
    @Autowired private SellerProfileRepository sellerProfileRepository;
    @Autowired private ListingRepository listingRepository;
    @Autowired private JobPostRepository jobPostRepository;
    @Autowired private SkillAssessmentRepository skillAssessmentRepository;
    @Autowired private UserSkillBadgeRepository userSkillBadgeRepository;
    @Autowired private PortfolioItemRepository portfolioItemRepository;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private ObjectMapper objectMapper;

    @Test
    @DisplayName("DataSeeder skips demo admin and sample sellers when prod profile is active")
    void dataSeederSkipsDemoAccountsInProd() {
        UserRepository mockUsers = Mockito.mock(UserRepository.class);
        SellerProfileRepository mockSellers = Mockito.mock(SellerProfileRepository.class);
        ListingRepository mockListings = Mockito.mock(ListingRepository.class);
        JobPostRepository mockJobs = Mockito.mock(JobPostRepository.class);
        SkillAssessmentRepository mockAssessments = Mockito.mock(SkillAssessmentRepository.class);
        UserSkillBadgeRepository mockBadges = Mockito.mock(UserSkillBadgeRepository.class);
        PortfolioItemRepository mockPortfolios = Mockito.mock(PortfolioItemRepository.class);

        MockEnvironment prodEnv = new MockEnvironment();
        prodEnv.setActiveProfiles("prod");

        DataSeeder prodSeeder = new DataSeeder(
                ledgerAccountRepository,
                categoryRepository,
                skillRepository,
                mockUsers,
                mockSellers,
                mockListings,
                mockJobs,
                mockAssessments,
                mockBadges,
                mockPortfolios,
                passwordEncoder,
                prodEnv
        );

        prodSeeder.run(new DefaultApplicationArguments());

        verifyNoInteractions(mockUsers, mockSellers, mockListings, mockJobs, mockAssessments, mockBadges, mockPortfolios);
        assertThat(ledgerAccountRepository.findByCode("1010_ESCROW_HOLDING")).isPresent();
    }

    @Test
    @DisplayName("User JSON excludes password, googleId, emailVerificationToken, and resetPasswordToken")
    void userJsonExcludesSensitiveTokens() throws Exception {
        User u = User.builder()
                .id(1L)
                .name("Test")
                .email("safe@test.local")
                .password("$2a$12$secret")
                .googleId("google-sub-123")
                .emailVerificationToken("verify-tok-secret")
                .resetPasswordToken("reset-tok-secret")
                .isAdmin(false)
                .build();

        String json = objectMapper.writeValueAsString(u);
        assertThat(json)
                .doesNotContain("secret")
                .doesNotContain("google-sub-123")
                .doesNotContain("verify-tok-secret")
                .doesNotContain("reset-tok-secret");
    }

    @Test
    @DisplayName("EmailLogDto and EmailService redact PASSWORD_RESET and EMAIL_VERIFICATION bodies")
    void emailLogRedactsAuthTokens() {
        EmailLogDto resetDto = EmailLogDto.from(EmailLog.builder()
                .id(1L)
                .recipientEmail("u@test.local")
                .templateType("PASSWORD_RESET")
                .htmlBody("<a href='https://marketforge.dev/reset-password?token=LIVE_SECRET_TOKEN'>Reset</a>")
                .status("SIMULATED_SUCCESS")
                .build());
        assertThat(resetDto.getHtmlBody()).doesNotContain("LIVE_SECRET_TOKEN");

        emailLogRepository.deleteAll();
        User u = User.builder().name("Bob").email("bob-redact@test.local").build();
        emailService.sendPasswordReset(u, "RAW_RESET_TOKEN_999");

        // Wait briefly for @Async save
        long deadline = System.currentTimeMillis() + 3000;
        while (emailLogRepository.findAll().isEmpty() && System.currentTimeMillis() < deadline) {
            try { Thread.sleep(50); } catch (InterruptedException ignored) {}
        }
        assertThat(emailLogRepository.findAll())
                .isNotEmpty()
                .allSatisfy(log -> assertThat(log.getHtmlBody()).doesNotContain("RAW_RESET_TOKEN_999"));
    }

    @Test
    @DisplayName("Prod startup fails by default (without explicit strict flag) on fallback JWT secret")
    void prodStartupFailsOnComposeFallbackJwtSecret() {
        assertThatThrownBy(() -> {
            try (var ctx = new SpringApplicationBuilder(MarketforgeApplication.class)
                    .profiles("prod")
                    .web(WebApplicationType.NONE)
                    .run(
                            "--spring.datasource.url=" + POSTGRES.getJdbcUrl(),
                            "--spring.datasource.username=" + POSTGRES.getUsername(),
                            "--spring.datasource.password=" + POSTGRES.getPassword(),
                            "--jwt.secret=marketforge-production-high-entropy-jwt-secret-key-2026",
                            "--stripe.api-key=sk_live_dummy_for_test",
                            "--stripe.webhook-secret=whsec_dummy_for_test"
                    )) {
                // Must fail before becoming ready
            }
        }).isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("JWT_SECRET");
    }
}
