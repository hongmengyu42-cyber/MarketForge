package com.marketforge.integration;

import com.marketforge.entity.User;
import com.marketforge.repository.*;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.LocalDateTime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PostgresMigrationIntegrationTest extends PostgresIntegrationTestBase {

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private ListingRepository listingRepository;

    @Autowired
    private JobPostRepository jobPostRepository;

    @Autowired
    private OrderRepository orderRepository;

    @Autowired
    private ReviewRepository reviewRepository;

    @Autowired
    private FinancialLedgerAccountRepository ledgerAccountRepository;

    @Autowired
    private SkillAssessmentRepository assessmentRepository;

    @Test
    @DisplayName("Flyway V1+V2 applied, Hibernate validate passed, and DataSeeder populated PostgreSQL")
    void contextBootsAndSeedsFreshPostgresDatabase() {
        Integer flywayApplied = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM flyway_schema_history WHERE success = true", Integer.class);
        assertThat(flywayApplied).isGreaterThanOrEqualTo(2);

        assertThat(ledgerAccountRepository.count()).isEqualTo(7);
        assertThat(ledgerAccountRepository.findByCode("1010_ESCROW_HOLDING")).isPresent();
        assertThat(ledgerAccountRepository.findByCode("1020_BANK_SETTLEMENT")).isPresent();
        assertThat(ledgerAccountRepository.findByCode("2005_ESCROW_LIABILITY")).isPresent();
        assertThat(ledgerAccountRepository.findByCode("2010_SELLER_PAYOUTS_PENDING")).isPresent();
        assertThat(ledgerAccountRepository.findByCode("4010_PLATFORM_REVENUE")).isPresent();
        assertThat(ledgerAccountRepository.findByCode("5010_BUYER_REFUND_EXPENSE")).isPresent();
        assertThat(ledgerAccountRepository.findByCode("6020_CHARGEBACK_LOSS")).isPresent();
        assertThat(assessmentRepository.count()).isGreaterThanOrEqualTo(3);
        assertThat(listingRepository.countActive()).isGreaterThan(0);
    }

    @Test
    @DisplayName("PostgreSQL enforces case-insensitive email uniqueness for active users")
    void emailUniquenessIsCaseInsensitive() {
        User u1 = userRepository.saveAndFlush(User.builder()
                .name("Case User")
                .email("CaseTest@Example.com")
                .password("hashed_pw")
                .build());

        assertThat(userRepository.findByEmail("casetest@example.com")).isPresent();
        assertThat(userRepository.existsByEmail("CASETEST@EXAMPLE.COM")).isTrue();

        assertThatThrownBy(() -> userRepository.saveAndFlush(User.builder()
                .name("Duplicate User")
                .email("casetest@example.com")
                .password("hashed_pw")
                .build()))
                .isInstanceOf(DataIntegrityViolationException.class);

        // Soft-delete first user and verify partial unique index allows reuse
        userRepository.delete(u1);
        userRepository.flush();

        User u2 = userRepository.saveAndFlush(User.builder()
                .name("Re-registered User")
                .email("CASETEST@example.com")
                .password("hashed_pw")
                .build());
        assertThat(u2.getId()).isNotNull().isNotEqualTo(u1.getId());
    }

    @Test
    @DisplayName("Repository JPQL queries execute cleanly against PostgreSQL (with null and non-null filters)")
    void repositoryQueriesWorkOnPostgres() {
        assertThat(listingRepository.findPublicWithFilters(null, null, null, null, null, null, PageRequest.of(0, 10)))
                .isNotEmpty();
        assertThat(listingRepository.findPublicWithFilters(null, null, null, null, null, "react", PageRequest.of(0, 10)))
                .isNotNull();
        assertThat(jobPostRepository.searchJobs("OPEN", null, null, null, null, PageRequest.of(0, 10)))
                .isNotNull();
        assertThat(jobPostRepository.searchJobs("OPEN", null, null, null, "python", PageRequest.of(0, 10)))
                .isNotNull();
        assertThat(userRepository.findUsersWithFilters(null, null, null, PageRequest.of(0, 10)))
                .isNotEmpty();
        assertThat(userRepository.findUsersWithFilters("admin", null, null, PageRequest.of(0, 10)))
                .isNotEmpty();
        assertThat(orderRepository.findDeliveredOrdersReadyForAutoRelease(LocalDateTime.now()))
                .isNotNull();
        assertThat(reviewRepository.findByListingIdRevealed(1L, PageRequest.of(0, 5)))
                .isNotNull();
    }
}
