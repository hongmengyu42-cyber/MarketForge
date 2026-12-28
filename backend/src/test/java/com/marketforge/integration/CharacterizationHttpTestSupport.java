package com.marketforge.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.marketforge.entity.*;
import com.marketforge.repository.*;
import com.marketforge.security.JwtTokenProvider;
import com.marketforge.support.StripeBoundaryStub;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.TestPropertySource;

import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Shared HTTP-layer test harness for Slice 1b-1 characterization tests.
 * Exercises the real Spring Security filter chain, controllers, services, repositories,
 * and PostgreSQL Testcontainer, with Stripe stubbed at the HTTP transport boundary.
 */
@TestPropertySource(properties = {
        "stripe.api-key=sk_test_stub_123456",
        "stripe.webhook-secret=whsec_test_stub_secret_1234567890",
        "stripe.platform-fee-percent=10"
})
public abstract class CharacterizationHttpTestSupport extends PostgresIntegrationTestBase {

    protected static final String TEST_WEBHOOK_SECRET = "whsec_test_stub_secret_1234567890";
    protected static StripeBoundaryStub stripeStub;
    private static final AtomicInteger IP_SEQ = new AtomicInteger(1);
    private static final AtomicInteger FIXTURE_SEQ = new AtomicInteger(1);

    @Autowired protected TestRestTemplate restTemplate;
    @Autowired protected ObjectMapper objectMapper;
    @Autowired protected JdbcTemplate jdbcTemplate;
    @Autowired protected JwtTokenProvider jwtTokenProvider;
    @Autowired protected PasswordEncoder passwordEncoder;

    @Autowired protected UserRepository userRepository;
    @Autowired protected BuyerProfileRepository buyerProfileRepository;
    @Autowired protected SellerProfileRepository sellerProfileRepository;
    @Autowired protected CategoryRepository categoryRepository;
    @Autowired protected ListingRepository listingRepository;
    @Autowired protected OrderRepository orderRepository;
    @Autowired protected OrderMilestoneRepository milestoneRepository;
    @Autowired protected OrderStatusTransitionRepository transitionRepository;
    @Autowired protected FinancialLedgerAccountRepository ledgerAccountRepository;
    @Autowired protected FinancialLedgerEntryRepository ledgerEntryRepository;
    @Autowired protected DisputeRepository disputeRepository;
    @Autowired protected DisputeResolutionRepository disputeResolutionRepository;
    @Autowired protected PayoutRequestRepository payoutRequestRepository;

    @Value("${stripe.platform-fee-percent:10}")
    protected int platformFeePercent;

    @BeforeAll
    static void startStripeStub() {
        stripeStub = new StripeBoundaryStub();
    }

    @AfterAll
    static void stopStripeStub() {
        if (stripeStub != null) {
            stripeStub.close();
        }
    }

    @BeforeEach
    void resetStripeStub() {
        stripeStub.clearRequests();
    }

    protected User createBuyer(String prefix) {
        int n = FIXTURE_SEQ.getAndIncrement();
        User buyer = userRepository.saveAndFlush(User.builder()
                .name(prefix + " Buyer " + n)
                .email(prefix.toLowerCase() + "-buyer-" + n + "@test.local")
                .password(passwordEncoder.encode("Password123!"))
                .emailVerifiedAt(LocalDateTime.now())
                .isAdmin(false)
                .build());
        buyerProfileRepository.saveAndFlush(BuyerProfile.builder().user(buyer).build());
        return buyer;
    }

    protected User createSeller(String prefix) {
        int n = FIXTURE_SEQ.getAndIncrement();
        User seller = userRepository.saveAndFlush(User.builder()
                .name(prefix + " Seller " + n)
                .email(prefix.toLowerCase() + "-seller-" + n + "@test.local")
                .password(passwordEncoder.encode("Password123!"))
                .emailVerifiedAt(LocalDateTime.now())
                .isAdmin(false)
                .build());
        SellerProfile profile = sellerProfileRepository.saveAndFlush(SellerProfile.builder()
                .user(seller)
                .displayName(seller.getName())
                .onboardingStatus("active")
                .build());
        seller.setSellerProfile(profile);
        return seller;
    }

    protected User createAdmin(String prefix) {
        int n = FIXTURE_SEQ.getAndIncrement();
        return userRepository.saveAndFlush(User.builder()
                .name(prefix + " Admin " + n)
                .email(prefix.toLowerCase() + "-admin-" + n + "@test.local")
                .password(passwordEncoder.encode("Password123!"))
                .emailVerifiedAt(LocalDateTime.now())
                .isAdmin(true)
                .build());
    }

    protected Listing createActiveListing(User seller, long priceCents, int deliveryDays) {
        int n = FIXTURE_SEQ.getAndIncrement();
        SellerProfile profile = sellerProfileRepository.findByUserId(seller.getId())
                .orElseThrow();
        Category category = categoryRepository.findAll().stream().findFirst()
                .orElseGet(() -> categoryRepository.saveAndFlush(Category.builder()
                        .name("Characterization Cat " + n)
                        .slug("char-cat-" + n)
                        .build()));
        return listingRepository.saveAndFlush(Listing.builder()
                .sellerProfile(profile)
                .category(category)
                .title("Characterization Listing " + n)
                .slug("char-listing-" + n)
                .description("Characterization test service listing")
                .priceAmount(priceCents)
                .currency("usd")
                .deliveryDays(deliveryDays)
                .revisionsIncluded(2)
                .status(Listing.ListingStatus.ACTIVE)
                .build());
    }

    protected HttpHeaders authHeaders(User user) {
        String jwt = jwtTokenProvider.generateToken(user);
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.setBearerAuth(jwt);
        int seq = IP_SEQ.getAndIncrement();
        headers.set("X-Forwarded-For", "10.99." + ((seq / 250) % 250) + "." + ((seq % 250) + 1));
        return headers;
    }

    protected ResponseEntity<JsonNode> postJson(String path, User actor, Object body) {
        HttpEntity<Object> entity = new HttpEntity<>(body, actor != null ? authHeaders(actor) : defaultJsonHeaders());
        return restTemplate.exchange(path, HttpMethod.POST, entity, JsonNode.class);
    }

    protected ResponseEntity<JsonNode> getJson(String path, User actor) {
        HttpEntity<Void> entity = new HttpEntity<>(actor != null ? authHeaders(actor) : defaultJsonHeaders());
        return restTemplate.exchange(path, HttpMethod.GET, entity, JsonNode.class);
    }

    protected ResponseEntity<String> postStripeWebhook(String rawPayload, String signatureHeader) {
        HttpHeaders headers = defaultJsonHeaders();
        if (signatureHeader != null) {
            headers.set("Stripe-Signature", signatureHeader);
        }
        return restTemplate.exchange("/api/v1/webhooks/stripe", HttpMethod.POST,
                new HttpEntity<>(rawPayload, headers), String.class);
    }

    private HttpHeaders defaultJsonHeaders() {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        int seq = IP_SEQ.getAndIncrement();
        headers.set("X-Forwarded-For", "10.99." + ((seq / 250) % 250) + "." + ((seq % 250) + 1));
        return headers;
    }

    protected long createFundedOrder(User buyer, Listing listing) {
        ResponseEntity<JsonNode> createResp = postJson("/api/v1/orders", buyer, Map.of("listingId", listing.getId()));
        assertThat(createResp.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        long orderId = createResp.getBody().get("data").get("id").asLong();
        payForPendingOrder(buyer, orderId, listing.getPriceAmount());
        return orderId;
    }

    protected String payForPendingOrder(User buyer, long orderId, long amountCents) {
        ResponseEntity<JsonNode> intentResp = postJson("/api/v1/payments/create-intent", buyer, Map.of(
                "orderId", orderId,
                "amount", amountCents,
                "currency", "usd"
        ));
        assertThat(intentResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        String piId = intentResp.getBody().get("data").get("paymentIntentId").asText();

        ResponseEntity<JsonNode> confirmResp = postJson("/api/v1/payments/confirm", buyer, Map.of(
                "paymentIntentId", piId,
                "orderId", orderId
        ));
        assertThat(confirmResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        return piId;
    }

    protected Map<String, Long> snapshotAccountBalances() {
        Map<String, Long> snapshot = new LinkedHashMap<>();
        for (FinancialLedgerAccount acct : ledgerAccountRepository.findAll()) {
            snapshot.put(acct.getCode(), acct.getBalance());
        }
        return snapshot;
    }

    protected void assertLedgerDelta(Map<String, Long> before, Map<String, Long> after, Map<String, Long> expectedDeltas) {
        for (Map.Entry<String, Long> entry : expectedDeltas.entrySet()) {
            long actualDelta = after.getOrDefault(entry.getKey(), 0L) - before.getOrDefault(entry.getKey(), 0L);
            assertThat(actualDelta)
                    .as("Balance delta for ledger account %s", entry.getKey())
                    .isEqualTo(entry.getValue());
        }
    }

    /**
     * Verifies core accounting invariants across PostgreSQL ledger tables:
     * 1) Every transaction balances (SUM(DEBIT) == SUM(CREDIT) > 0)
     * 2) 2005_ESCROW_LIABILITY never goes negative globally or per-order
     * 3) Every RELEASED, REFUNDED, or CANCELLED order has zero remaining 2005_ESCROW_LIABILITY
     */
    protected void assertLedgerInvariants() {
        List<Map<String, Object>> txSums = jdbcTemplate.queryForList("""
                SELECT t.id,
                       COALESCE(SUM(CASE WHEN e.entry_type = 'DEBIT' THEN e.amount ELSE 0 END), 0) AS dr,
                       COALESCE(SUM(CASE WHEN e.entry_type = 'CREDIT' THEN e.amount ELSE 0 END), 0) AS cr
                FROM financial_ledger_transactions t
                LEFT JOIN financial_ledger_entries e ON e.transaction_id = t.id
                GROUP BY t.id
                """);
        for (Map<String, Object> row : txSums) {
            long dr = ((Number) row.get("dr")).longValue();
            long cr = ((Number) row.get("cr")).longValue();
            assertThat(dr).as("Txn %s debits == credits", row.get("id")).isEqualTo(cr).isPositive();
        }

        FinancialLedgerAccount escrowLiability = ledgerAccountRepository.findByCode("2005_ESCROW_LIABILITY").orElseThrow();
        assertThat(escrowLiability.getBalance())
                .as("Global 2005_ESCROW_LIABILITY balance must never be negative")
                .isGreaterThanOrEqualTo(0L);

        List<Map<String, Object>> perOrderLiability = jdbcTemplate.queryForList("""
                SELECT o.id, o.status,
                       COALESCE(SUM(CASE WHEN a.code = '2005_ESCROW_LIABILITY'
                                         THEN (CASE WHEN e.entry_type = 'CREDIT' THEN e.amount ELSE -e.amount END)
                                         ELSE 0 END), 0) AS net_liability
                FROM orders o
                LEFT JOIN financial_ledger_entries e ON e.order_id = o.id
                LEFT JOIN financial_ledger_accounts a ON a.id = e.account_id
                GROUP BY o.id, o.status
                """);
        for (Map<String, Object> row : perOrderLiability) {
            long net = ((Number) row.get("net_liability")).longValue();
            String status = String.valueOf(row.get("status"));
            assertThat(net)
                    .as("Per-order %s 2005_ESCROW_LIABILITY must never be negative", row.get("id"))
                    .isGreaterThanOrEqualTo(0L);
            if ("RELEASED".equals(status) || "REFUNDED".equals(status) || "CANCELLED".equals(status)) {
                assertThat(net)
                        .as("Terminal order %s (%s) must have 0 remaining 2005_ESCROW_LIABILITY", row.get("id"), status)
                        .isEqualTo(0L);
            }
        }
    }
}
