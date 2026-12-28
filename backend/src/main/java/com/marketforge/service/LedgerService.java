package com.marketforge.service;

import com.marketforge.entity.*;
import com.marketforge.exception.BusinessException;
import com.marketforge.money.MoneyMath;
import com.marketforge.repository.FinancialLedgerAccountRepository;
import com.marketforge.repository.FinancialLedgerEntryRepository;
import com.marketforge.repository.FinancialLedgerTransactionRepository;
import io.micrometer.core.instrument.MeterRegistry;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
@RequiredArgsConstructor
@Slf4j
public class LedgerService {

    private final FinancialLedgerAccountRepository accountRepo;
    private final FinancialLedgerEntryRepository entryRepo;
    private final FinancialLedgerTransactionRepository txnRepo;
    private final JdbcTemplate jdbcTemplate;
    private final EntityManager entityManager;

    @Autowired(required = false)
    private MeterRegistry meterRegistry;

    public static final String ESCROW_HOLDING = "1010_ESCROW_HOLDING";
    public static final String BANK_SETTLEMENT = "1020_BANK_SETTLEMENT";
    public static final String ESCROW_LIABILITY = "2005_ESCROW_LIABILITY";
    public static final String SELLER_PAYOUTS_PENDING = "2010_SELLER_PAYOUTS_PENDING";
    public static final String PLATFORM_REVENUE = "4010_PLATFORM_REVENUE";
    public static final String BUYER_REFUND_EXPENSE = "5010_BUYER_REFUND_EXPENSE";
    public static final String CHARGEBACK_LOSS = "6020_CHARGEBACK_LOSS";

    public record LedgerLine(String accountCode, FinancialLedgerEntry.EntryType entryType, long amountMinor) {}

    @Transactional
    public FinancialLedgerTransaction recordEscrowCapture(Order order) {
        long amount = requirePositiveOrderAmount(order);
        String key = "order:" + order.getId() + ":capture";
        return postBalancedTransaction(
                key,
                "ESCROW_CAPTURE",
                order,
                order.getCurrency(),
                "Escrow capture - " + order.getOrderNumber(),
                null,
                List.of(
                        new LedgerLine(ESCROW_HOLDING, FinancialLedgerEntry.EntryType.DEBIT, amount),
                        new LedgerLine(ESCROW_LIABILITY, FinancialLedgerEntry.EntryType.CREDIT, amount)
                )
        );
    }

    @Transactional
    public FinancialLedgerTransaction recordOrderCompletion(Order order) {
        long total = requirePositiveOrderAmount(order);
        long seller = order.getSellerPayoutAmount() != null ? order.getSellerPayoutAmount() : 0L;
        long fee = order.getPlatformFeeAmount() != null ? order.getPlatformFeeAmount() : 0L;
        if (Math.addExact(seller, fee) != total) {
            throw new BusinessException("LEDGER_UNBALANCED",
                    "Order release amounts do not sum to amountTotal for order " + order.getOrderNumber());
        }

        long alreadyReleased = order.getReleasedMilestoneAmount() != null ? order.getReleasedMilestoneAmount() : 0L;
        long alreadyFee = order.getReleasedMilestoneFeeAmount() != null ? order.getReleasedMilestoneFeeAmount() : 0L;
        long alreadySeller = order.getReleasedMilestoneSellerAmount() != null ? order.getReleasedMilestoneSellerAmount() : 0L;

        long remainingTotal = Math.subtractExact(total, alreadyReleased);
        long remainingSeller = Math.subtractExact(seller, alreadySeller);
        long remainingFee = Math.subtractExact(fee, alreadyFee);

        if (remainingTotal == 0L && remainingSeller == 0L && remainingFee == 0L) {
            return txnRepo.findByIdempotencyKey("order:" + order.getId() + ":release").orElse(null);
        }
        if (remainingTotal < 0 || remainingSeller < 0 || remainingFee < 0
                || Math.addExact(remainingSeller, remainingFee) != remainingTotal) {
            throw new BusinessException("LEDGER_UNBALANCED",
                    "Remaining release amounts do not balance for order " + order.getOrderNumber());
        }

        List<LedgerLine> lines = new ArrayList<>();
        lines.add(new LedgerLine(ESCROW_LIABILITY, FinancialLedgerEntry.EntryType.DEBIT, remainingTotal));
        if (remainingSeller > 0) {
            lines.add(new LedgerLine(SELLER_PAYOUTS_PENDING, FinancialLedgerEntry.EntryType.CREDIT, remainingSeller));
        }
        if (remainingFee > 0) {
            lines.add(new LedgerLine(PLATFORM_REVENUE, FinancialLedgerEntry.EntryType.CREDIT, remainingFee));
        }

        return postBalancedTransaction(
                "order:" + order.getId() + ":release",
                "ORDER_RELEASE",
                order,
                order.getCurrency(),
                "Order release from escrow - " + order.getOrderNumber(),
                null,
                lines
        );
    }

    @Transactional
    public FinancialLedgerTransaction recordMilestonePartialRelease(Order order, OrderMilestone milestone) {
        long total = milestone.getAmountTotal() != null ? milestone.getAmountTotal() : 0L;
        if (total <= 0) {
            throw new BusinessException("INVALID_AMOUNT", "Milestone amount must be > 0");
        }

        long seller = milestone.getSellerPayoutAmount() != null ? milestone.getSellerPayoutAmount() : 0L;
        long fee = milestone.getPlatformFeeAmount() != null ? milestone.getPlatformFeeAmount() : 0L;
        if (Math.addExact(seller, fee) != total) {
            int rateBps = order.getPlatformFeeRateBps() != null ? order.getPlatformFeeRateBps() : MoneyMath.DEFAULT_RATE_BPS;
            MoneyMath.FeeSplit split = MoneyMath.calculateFeeAndSeller(total, rateBps);
            seller = split.sellerMinor();
            fee = split.feeMinor();
        }

        List<LedgerLine> lines = new ArrayList<>();
        lines.add(new LedgerLine(ESCROW_LIABILITY, FinancialLedgerEntry.EntryType.DEBIT, total));
        if (seller > 0) {
            lines.add(new LedgerLine(SELLER_PAYOUTS_PENDING, FinancialLedgerEntry.EntryType.CREDIT, seller));
        }
        if (fee > 0) {
            lines.add(new LedgerLine(PLATFORM_REVENUE, FinancialLedgerEntry.EntryType.CREDIT, fee));
        }

        return postBalancedTransaction(
                "order:" + order.getId() + ":milestone:" + milestone.getId() + ":release",
                "MILESTONE_RELEASE",
                order,
                milestone.getCurrency() != null ? milestone.getCurrency() : order.getCurrency(),
                "Milestone #" + milestone.getMilestoneIndex() + " release - " + order.getOrderNumber(),
                null,
                lines
        );
    }

    @Transactional
    public FinancialLedgerTransaction recordRefund(Order order, long refundAmount) {
        String key = "order:" + order.getId() + ":refund:" + refundAmount;
        return recordRefund(order, refundAmount, key);
    }

    @Transactional
    public FinancialLedgerTransaction recordRefund(Order order, long refundAmount, String idempotencyKey) {
        if (refundAmount <= 0) {
            throw new BusinessException("INVALID_AMOUNT", "Refund amount must be positive");
        }
        return postBalancedTransaction(
                idempotencyKey,
                "ORDER_REFUND",
                order,
                order.getCurrency(),
                "Escrow refund to buyer - " + order.getOrderNumber(),
                null,
                List.of(
                        new LedgerLine(ESCROW_LIABILITY, FinancialLedgerEntry.EntryType.DEBIT, refundAmount),
                        new LedgerLine(ESCROW_HOLDING, FinancialLedgerEntry.EntryType.CREDIT, refundAmount)
                )
        );
    }

    @Transactional
    public FinancialLedgerTransaction recordDisputeSettlement(Order order, Long disputeId, long buyerRefund, long sellerPayout) {
        long total = requirePositiveOrderAmount(order);
        if (buyerRefund < 0 || sellerPayout < 0 || Math.addExact(buyerRefund, sellerPayout) > total) {
            throw new BusinessException("INVALID_AMOUNT", "Dispute settlement exceeds order amount");
        }
        long remainder = Math.subtractExact(total, Math.addExact(buyerRefund, sellerPayout));

        List<LedgerLine> lines = new ArrayList<>();
        lines.add(new LedgerLine(ESCROW_LIABILITY, FinancialLedgerEntry.EntryType.DEBIT, total));
        if (buyerRefund > 0) {
            lines.add(new LedgerLine(ESCROW_HOLDING, FinancialLedgerEntry.EntryType.CREDIT, buyerRefund));
        }
        if (sellerPayout > 0) {
            lines.add(new LedgerLine(SELLER_PAYOUTS_PENDING, FinancialLedgerEntry.EntryType.CREDIT, sellerPayout));
        }
        if (remainder > 0) {
            lines.add(new LedgerLine(PLATFORM_REVENUE, FinancialLedgerEntry.EntryType.CREDIT, remainder));
        }

        return postBalancedTransaction(
                "order:" + order.getId() + ":dispute:" + disputeId + ":settle",
                "PARTIAL_SETTLEMENT",
                order,
                order.getCurrency(),
                "Dispute settlement #" + disputeId + " - " + order.getOrderNumber(),
                null,
                lines
        );
    }

    @Transactional
    public FinancialLedgerTransaction recordPayoutSettlement(PayoutRequest payout) {
        long amount = payout.getAmount() != null ? payout.getAmount() : 0L;
        if (amount <= 0) {
            throw new BusinessException("INVALID_AMOUNT", "Payout amount must be positive");
        }
        return postBalancedTransaction(
                "payout:" + payout.getId() + ":settled",
                "PAYOUT_SETTLEMENT",
                null,
                payout.getCurrency(),
                "Seller payout settled - #" + payout.getId(),
                null,
                List.of(
                        new LedgerLine(SELLER_PAYOUTS_PENDING, FinancialLedgerEntry.EntryType.DEBIT, amount),
                        new LedgerLine(BANK_SETTLEMENT, FinancialLedgerEntry.EntryType.CREDIT, amount)
                )
        );
    }

    @Transactional
    public FinancialLedgerTransaction recordChargeback(Order order, String externalDisputeId, long chargebackAmount) {
        if (chargebackAmount <= 0) {
            throw new BusinessException("INVALID_AMOUNT", "Chargeback amount must be positive");
        }
        Long remainingLiabilityObj = jdbcTemplate.queryForObject("""
                SELECT COALESCE(SUM(CASE WHEN e.entry_type = 'CREDIT' THEN e.amount ELSE -e.amount END), 0)
                FROM financial_ledger_entries e
                JOIN financial_ledger_accounts a ON a.id = e.account_id
                WHERE e.order_id = ? AND a.code = ?
                """, Long.class, order.getId(), ESCROW_LIABILITY);
        long remainingLiability = Math.max(0L, remainingLiabilityObj != null ? remainingLiabilityObj : 0L);
        long liabilityCleared = Math.min(remainingLiability, chargebackAmount);
        long lossAmount = Math.subtractExact(chargebackAmount, liabilityCleared);

        List<LedgerLine> lines = new ArrayList<>();
        if (liabilityCleared > 0L) {
            lines.add(new LedgerLine(ESCROW_LIABILITY, FinancialLedgerEntry.EntryType.DEBIT, liabilityCleared));
        }
        if (lossAmount > 0L) {
            lines.add(new LedgerLine(CHARGEBACK_LOSS, FinancialLedgerEntry.EntryType.DEBIT, lossAmount));
        }
        lines.add(new LedgerLine(ESCROW_HOLDING, FinancialLedgerEntry.EntryType.CREDIT, chargebackAmount));

        return postBalancedTransaction(
                "order:" + order.getId() + ":chargeback:" + externalDisputeId,
                "CHARGEBACK",
                order,
                order.getCurrency(),
                "Stripe chargeback " + externalDisputeId + " - " + order.getOrderNumber(),
                null,
                lines
        );
    }

    @Transactional
    public FinancialLedgerTransaction reverseChargeback(Order order, String externalDisputeId, String reason) {
        String originalKey = "order:" + order.getId() + ":chargeback:" + externalDisputeId;
        String reversalKey = originalKey + ":won";
        return reverseTransaction(originalKey, reversalKey, reason);
    }

    @Transactional
    public FinancialLedgerTransaction reverseTransaction(String originalIdempotencyKey, String reversalIdempotencyKey, String reason) {
        FinancialLedgerTransaction original = txnRepo.findByIdempotencyKey(originalIdempotencyKey)
                .orElseThrow(() -> new BusinessException("LEDGER_TXN_NOT_FOUND",
                        "Original ledger transaction not found: " + originalIdempotencyKey));
        List<FinancialLedgerEntry> entries = entryRepo.findByTransactionId(original.getId());
        if (entries.isEmpty()) {
            throw new BusinessException("LEDGER_EMPTY", "Cannot reverse transaction with no entries");
        }

        List<LedgerLine> reversedLines = entries.stream()
                .map(e -> new LedgerLine(
                        e.getAccount().getCode(),
                        e.getEntryType() == FinancialLedgerEntry.EntryType.DEBIT
                                ? FinancialLedgerEntry.EntryType.CREDIT
                                : FinancialLedgerEntry.EntryType.DEBIT,
                        e.getAmount()))
                .toList();

        return postBalancedTransaction(
                reversalIdempotencyKey,
                "REVERSAL",
                original.getOrder(),
                original.getCurrency(),
                reason != null ? reason : "Reversal of " + originalIdempotencyKey,
                original,
                reversedLines
        );
    }

    @Transactional
    public FinancialLedgerTransaction postBalancedTransaction(
            String idempotencyKey,
            String eventType,
            Order order,
            String currency,
            String description,
            FinancialLedgerTransaction reversedTxn,
            List<LedgerLine> lines
    ) {
        if (idempotencyKey == null || idempotencyKey.isBlank()) {
            throw new BusinessException("MISSING_IDEMPOTENCY_KEY", "Ledger idempotency key is required");
        }
        if (lines == null || lines.size() < 2) {
            throw new BusinessException("LEDGER_UNBALANCED", "Ledger transaction requires at least 2 entries");
        }
        String normalizedCurrency = MoneyMath.normalizeAndValidateUsd(currency);

        long debitSum = 0L;
        long creditSum = 0L;
        for (LedgerLine line : lines) {
            if (line.amountMinor() <= 0) {
                throw new BusinessException("INVALID_AMOUNT", "Ledger entry amount must be > 0");
            }
            if (line.entryType() == FinancialLedgerEntry.EntryType.DEBIT) {
                debitSum = Math.addExact(debitSum, line.amountMinor());
            } else {
                creditSum = Math.addExact(creditSum, line.amountMinor());
            }
        }
        if (debitSum != creditSum || debitSum <= 0) {
            if (meterRegistry != null) {
                meterRegistry.counter("marketforge.ledger.errors", "reason", "unbalanced").increment();
            }
            throw new BusinessException("LEDGER_UNBALANCED",
                    "Ledger transaction does not balance: debits=" + debitSum + ", credits=" + creditSum);
        }

        // Flush any newly saved JPA parents (e.g., Order) before JDBC idempotency claim
        entityManager.flush();

        // Fast idempotency check in same tx, then atomic PG ON CONFLICT DO NOTHING lock claim
        Optional<FinancialLedgerTransaction> existing = txnRepo.findByIdempotencyKey(idempotencyKey);
        if (existing.isPresent()) {
            return existing.get();
        }

        UUID groupId = UUID.randomUUID();
        List<Long> claimedIds = jdbcTemplate.query(
                "INSERT INTO financial_ledger_transactions " +
                        "(transaction_group_id, idempotency_key, event_type, order_id, currency, description, reversed_transaction_id, created_at) " +
                        "VALUES (?, ?, ?, ?, ?, ?, ?, NOW()) " +
                        "ON CONFLICT (idempotency_key) DO NOTHING RETURNING id",
                (rs, rowNum) -> rs.getLong(1),
                groupId,
                idempotencyKey,
                eventType,
                order != null ? order.getId() : null,
                normalizedCurrency,
                description,
                reversedTxn != null ? reversedTxn.getId() : null
        );
        if (claimedIds.isEmpty()) {
            log.info("Ledger: idempotent duplicate ignored for key={}", idempotencyKey);
            return txnRepo.findByIdempotencyKey(idempotencyKey).orElse(null);
        }

        FinancialLedgerTransaction txn = txnRepo.findById(claimedIds.get(0)).orElseThrow();

        // Lock all distinct ledger accounts in sorted code order to avoid deadlocks and lost balance updates
        Map<String, FinancialLedgerAccount> lockedAccounts = new LinkedHashMap<>();
        lines.stream()
                .map(LedgerLine::accountCode)
                .distinct()
                .sorted()
                .forEach(code -> lockedAccounts.put(code, accountRepo.findByCodeForUpdate(code)
                        .orElseThrow(() -> new BusinessException("LEDGER_ACCOUNT_NOT_FOUND",
                                "Ledger account not found: " + code))));

        for (LedgerLine line : lines) {
            FinancialLedgerAccount acct = lockedAccounts.get(line.accountCode());
            entryRepo.save(FinancialLedgerEntry.builder()
                    .transactionGroupId(txn.getTransactionGroupId())
                    .transaction(txn)
                    .account(acct)
                    .order(order)
                    .entryType(line.entryType())
                    .amount(line.amountMinor())
                    .currency(normalizedCurrency)
                    .description(description)
                    .build());

            long signedDelta = signedBalanceDelta(acct.getType(), line.entryType(), line.amountMinor());
            acct.setBalance(Math.addExact(acct.getBalance(), signedDelta));
            accountRepo.save(acct);
        }

        entryRepo.flush();
        accountRepo.flush();
        log.info("Ledger: posted balanced {} txn={} key={} debits={}", eventType, txn.getId(), idempotencyKey, debitSum);
        return txn;
    }

    private long signedBalanceDelta(FinancialLedgerAccount.AccountType type,
                                    FinancialLedgerEntry.EntryType entryType,
                                    long amount) {
        boolean isDebitNormal = (type == FinancialLedgerAccount.AccountType.ASSET
                || type == FinancialLedgerAccount.AccountType.EXPENSE);
        boolean isDebit = (entryType == FinancialLedgerEntry.EntryType.DEBIT);
        return (isDebitNormal == isDebit) ? amount : -amount;
    }

    private long requirePositiveOrderAmount(Order order) {
        if (order == null || order.getId() == null || order.getAmountTotal() == null || order.getAmountTotal() <= 0) {
            throw new BusinessException("INVALID_ORDER_AMOUNT", "Order and positive amountTotal are required");
        }
        return order.getAmountTotal();
    }
}
