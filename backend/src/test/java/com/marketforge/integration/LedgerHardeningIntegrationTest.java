package com.marketforge.integration;

import com.marketforge.entity.FinancialLedgerAccount;
import com.marketforge.entity.FinancialLedgerEntry;
import com.marketforge.entity.FinancialLedgerTransaction;
import com.marketforge.entity.Listing;
import com.marketforge.entity.Order;
import com.marketforge.entity.OrderMilestone;
import com.marketforge.entity.PayoutRequest;
import com.marketforge.entity.User;
import com.marketforge.exception.BusinessException;
import com.marketforge.service.LedgerService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.Statement;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import javax.sql.DataSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Slice 1b-3 tests written BEFORE ledger hardening implementation:
 * - Balanced double-entry transactions enforced in service AND PostgreSQL
 * - Append-only triggers preventing UPDATE/DELETE on ledger entries and transactions
 * - Unique idempotency keys per business event (retries & concurrent calls cannot double-post)
 * - Accounting equation invariant under randomized multi-step ledger event sequences
 */
class LedgerHardeningIntegrationTest extends CharacterizationHttpTestSupport {

    @Autowired
    private LedgerService ledgerService;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private DataSource dataSource;

    @Test
    @DisplayName("PostgreSQL rejects unbalanced ledger transaction at COMMIT and enforces append-only immutability")
    void databaseEnforcesBalancedTransactionsAndAppendOnlyImmutability() throws Exception {
        // 1. V4 transaction table & unique idempotency constraint must exist
        Integer txnTableExists = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM information_schema.tables WHERE table_name = 'financial_ledger_transactions'",
                Integer.class);
        assertThat(txnTableExists).isEqualTo(1);

        Long accountId = ledgerAccountRepository.findByCode("1010_ESCROW_HOLDING").orElseThrow().getId();

        // 2. Attempting to COMMIT a transaction with an unbalanced single DEBIT entry must fail at DB trigger
        try (Connection conn = dataSource.getConnection()) {
            conn.setAutoCommit(false);
            long txnId;
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT INTO financial_ledger_transactions (transaction_group_id, idempotency_key, event_type, currency, description) " +
                            "VALUES (?, ?, 'TEST_UNBALANCED', 'usd', 'Unbalanced test') RETURNING id")) {
                ps.setObject(1, UUID.randomUUID());
                ps.setString(2, "test:unbalanced:" + System.nanoTime());
                try (var rs = ps.executeQuery()) {
                    rs.next();
                    txnId = rs.getLong(1);
                }
            }
            try (PreparedStatement ps = conn.prepareStatement(
                    "INSERT INTO financial_ledger_entries (transaction_group_id, transaction_id, account_id, entry_type, amount, currency, description) " +
                            "VALUES (?, ?, ?, 'DEBIT', 500, 'usd', 'Single sided debit')")) {
                ps.setObject(1, UUID.randomUUID());
                ps.setLong(2, txnId);
                ps.setLong(3, accountId);
                ps.executeUpdate();
            }
            assertThatThrownBy(conn::commit)
                    .hasMessageContaining("unbalanced");
            conn.rollback();
        }

        // 3. Create a balanced capture via LedgerService, then assert UPDATE and DELETE fail at DB trigger
        User buyer = createBuyer("imm");
        User seller = createSeller("imm");
        Listing listing = createActiveListing(seller, 5_000L, 3);
        Order order = createOrderFixture(buyer, seller, listing, 5_000L, 500L, 4_500L);
        ledgerService.recordEscrowCapture(order);

        List<FinancialLedgerEntry> entries = ledgerEntryRepository.findByOrderId(order.getId());
        assertThat(entries).hasSize(2);
        long entryId = entries.get(0).getId();

        assertThatThrownBy(() -> jdbcTemplate.update("UPDATE financial_ledger_entries SET amount = 1 WHERE id = ?", entryId))
                .hasMessageContaining("append-only");
        assertThatThrownBy(() -> jdbcTemplate.update("DELETE FROM financial_ledger_entries WHERE id = ?", entryId))
                .hasMessageContaining("append-only");
        assertThatThrownBy(() -> jdbcTemplate.update(
                "DELETE FROM financial_ledger_transactions WHERE idempotency_key = ?", "order:" + order.getId() + ":capture"))
                .hasMessageContaining("append-only");
    }

    @Test
    @DisplayName("Idempotency keys prevent double-posting under retries and concurrent execution")
    void idempotencyKeysPreventDoublePostingOnRetriesAndConcurrency() throws Exception {
        User buyer = createBuyer("idem");
        User seller = createSeller("idem");
        Listing listing = createActiveListing(seller, 10_000L, 3);
        Order order = createOrderFixture(buyer, seller, listing, 10_000L, 1_000L, 9_000L);

        Map<String, Long> before = snapshotAccountBalances();

        // Fire 6 concurrent capture requests for the same order
        ExecutorService pool = Executors.newFixedThreadPool(6);
        CountDownLatch ready = new CountDownLatch(6);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<?>> futures = new java.util.ArrayList<>();
        for (int i = 0; i < 6; i++) {
            futures.add(pool.submit(() -> {
                ready.countDown();
                start.await();
                ledgerService.recordEscrowCapture(order);
                return null;
            }));
        }
        ready.await();
        start.countDown();
        for (Future<?> f : futures) {
            f.get();
        }
        pool.shutdown();

        // Sequential retry on completion
        ledgerService.recordOrderCompletion(order);
        ledgerService.recordOrderCompletion(order);

        Map<String, Long> after = snapshotAccountBalances();
        // Exactly ONE capture (10000) and ONE release (9000 seller, 1000 fee, 2005_ESCROW_LIABILITY net 0)
        assertLedgerDelta(before, after, Map.of(
                "1010_ESCROW_HOLDING", 10_000L,
                "2005_ESCROW_LIABILITY", 0L,
                "2010_SELLER_PAYOUTS_PENDING", 9_000L,
                "4010_PLATFORM_REVENUE", 1_000L
        ));
    }

    @Test
    @DisplayName("Property check: random sequences of capture, milestone release, release, refund always keep ledger globally balanced")
    void randomBusinessEventsKeepLedgerBalancedAndConservationInvariant() {
        User buyer = createBuyer("prop");
        User seller = createSeller("prop");
        Listing listing = createActiveListing(seller, 10_000L, 3);

        Random rnd = new Random(42L);
        for (int i = 0; i < 15; i++) {
            long amount = 1_000L + rnd.nextInt(50_000);
            long fee = (amount * 1_000L + 5_000L) / 10_000L;
            long sellerAmt = amount - fee;
            Order order = createOrderFixture(buyer, seller, listing, amount, fee, sellerAmt);
            ledgerService.recordEscrowCapture(order);

            int mode = i % 3;
            if (mode == 0) {
                ledgerService.recordOrderCompletion(order);
            } else if (mode == 1) {
                OrderMilestone ms = milestoneRepository.saveAndFlush(OrderMilestone.builder()
                        .order(order)
                        .milestoneIndex(1)
                        .title("Milestone 1")
                        .amountTotal(amount)
                        .platformFeeAmount(fee)
                        .sellerPayoutAmount(sellerAmt)
                        .currency("usd")
                        .status("approved")
                        .build());
                ledgerService.recordMilestonePartialRelease(order, ms);
            } else {
                ledgerService.recordRefund(order, amount);
            }
        }

        // Assert every single transaction in PostgreSQL balances (DEBIT == CREDIT)
        Integer unbalancedCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM (" +
                        "  SELECT transaction_id, " +
                        "    SUM(CASE WHEN entry_type = 'DEBIT' THEN amount ELSE 0 END) AS dr, " +
                        "    SUM(CASE WHEN entry_type = 'CREDIT' THEN amount ELSE 0 END) AS cr " +
                        "  FROM financial_ledger_entries " +
                        "  GROUP BY transaction_id " +
                        "  HAVING SUM(CASE WHEN entry_type = 'DEBIT' THEN amount ELSE 0 END) <> " +
                        "         SUM(CASE WHEN entry_type = 'CREDIT' THEN amount ELSE 0 END)" +
                        ") unbalanced",
                Integer.class);
        assertThat(unbalancedCount).isEqualTo(0);

        // Assert accounting equation: Assets + Expenses == Liabilities + Equity + Revenue
        long debitNormalSum = 0L;
        long creditNormalSum = 0L;
        for (FinancialLedgerAccount acct : ledgerAccountRepository.findAll()) {
            if (acct.getType() == FinancialLedgerAccount.AccountType.ASSET
                    || acct.getType() == FinancialLedgerAccount.AccountType.EXPENSE) {
                debitNormalSum += acct.getBalance();
            } else {
                creditNormalSum += acct.getBalance();
            }
        }
        assertThat(debitNormalSum).isEqualTo(creditNormalSum);
    }

    @Test
    @DisplayName("Service rejects unbalanced posts and supports balanced reversing entries, payout settlements, and chargebacks")
    void serviceValidationReversalPayoutAndChargeback() {
        User buyer = createBuyer("rev");
        User seller = createSeller("rev");
        Listing listing = createActiveListing(seller, 6_000L, 3);
        Order order = createOrderFixture(buyer, seller, listing, 6_000L, 600L, 5_400L);

        // Service-level unbalanced check
        assertThatThrownBy(() -> ledgerService.postBalancedTransaction(
                "order:" + order.getId() + ":bad",
                "TEST",
                order,
                "usd",
                "Unbalanced service test",
                null,
                List.of(
                        new LedgerService.LedgerLine(LedgerService.ESCROW_HOLDING, FinancialLedgerEntry.EntryType.DEBIT, 500),
                        new LedgerService.LedgerLine(LedgerService.ESCROW_LIABILITY, FinancialLedgerEntry.EntryType.CREDIT, 400)
                )))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("balance");

        // Reversal of capture restores exact starting balances via new append-only entries
        Map<String, Long> before = snapshotAccountBalances();
        FinancialLedgerTransaction capTxn = ledgerService.recordEscrowCapture(order);
        assertThat(capTxn).isNotNull();
        ledgerService.reverseTransaction("order:" + order.getId() + ":capture",
                "order:" + order.getId() + ":capture:reversal", "Accidental capture test");
        assertLedgerDelta(before, snapshotAccountBalances(), Map.of(
                "1010_ESCROW_HOLDING", 0L,
                "2005_ESCROW_LIABILITY", 0L
        ));

        // Payout settlement + chargeback both balance cleanly
        PayoutRequest payout = payoutRequestRepository.saveAndFlush(PayoutRequest.builder()
                .user(seller).amount(2_500L).currency("usd").payoutMethod("STRIPE_CONNECT").build());
        Map<String, Long> beforeSettle = snapshotAccountBalances();
        ledgerService.recordPayoutSettlement(payout);
        ledgerService.recordChargeback(order, "dp_cb_1", 1_500L);
        assertLedgerDelta(beforeSettle, snapshotAccountBalances(), Map.of(
                "2010_SELLER_PAYOUTS_PENDING", -2_500L,
                "1020_BANK_SETTLEMENT", -2_500L,
                "6020_CHARGEBACK_LOSS", 1_500L,
                "1010_ESCROW_HOLDING", -1_500L
        ));
    }

    private Order createOrderFixture(User buyer, User seller, Listing listing, long amount, long fee, long sellerAmt) {
        return orderRepository.saveAndFlush(Order.builder()
                .orderNumber("ORD-LGR-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase())
                .buyer(buyer)
                .seller(seller)
                .listing(listing)
                .status(Order.OrderStatus.IN_PROGRESS)
                .amountTotal(amount)
                .platformFeeAmount(fee)
                .sellerPayoutAmount(sellerAmt)
                .platformFeeRateBps(1_000)
                .currency("usd")
                .build());
    }
}
