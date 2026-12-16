package com.marketforge.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;
import java.util.UUID;

@Entity
@Table(name = "financial_ledger_transactions",
        indexes = {
                @Index(name = "idx_ledger_txn_order", columnList = "order_id, created_at")
        },
        uniqueConstraints = {
                @UniqueConstraint(name = "uq_ledger_txn_group_id", columnNames = "transaction_group_id"),
                @UniqueConstraint(name = "uq_ledger_txn_idempotency_key", columnNames = "idempotency_key")
        })
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class FinancialLedgerTransaction {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "transaction_group_id", nullable = false, unique = true)
    private UUID transactionGroupId;

    @Column(name = "idempotency_key", nullable = false, unique = true, length = 160)
    private String idempotencyKey;

    @Column(name = "event_type", nullable = false, length = 64)
    private String eventType;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "order_id")
    private Order order;

    @Column(nullable = false, length = 3)
    @Builder.Default
    private String currency = "usd";

    @Column(nullable = false, length = 255)
    private String description;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "reversed_transaction_id")
    private FinancialLedgerTransaction reversedTransaction;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @PrePersist
    protected void onCreate() {
        if (createdAt == null) {
            createdAt = LocalDateTime.now();
        }
        if (transactionGroupId == null) {
            transactionGroupId = UUID.randomUUID();
        }
    }
}
