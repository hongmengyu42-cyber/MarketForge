package com.marketforge.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Entity
@Table(name = "reconciliation_reports")
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class ReconciliationReport {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "report_date", nullable = false, unique = true)
    private LocalDate reportDate;

    @Column(nullable = false, length = 32)
    private String status; // MATCHED, MISMATCH, ERROR

    @Column(name = "stripe_captured_minor", nullable = false)
    private Long stripeCapturedMinor;

    @Column(name = "ledger_captured_minor", nullable = false)
    private Long ledgerCapturedMinor;

    @Column(name = "stripe_refunded_minor", nullable = false)
    private Long stripeRefundedMinor;

    @Column(name = "ledger_refunded_minor", nullable = false)
    private Long ledgerRefundedMinor;

    @Column(name = "stripe_payout_minor", nullable = false)
    private Long stripePayoutMinor;

    @Column(name = "ledger_payout_minor", nullable = false)
    private Long ledgerPayoutMinor;

    @Column(name = "stripe_net_minor", nullable = false)
    private Long stripeNetMinor;

    @Column(name = "ledger_net_minor", nullable = false)
    private Long ledgerNetMinor;

    @Column(name = "variance_minor", nullable = false)
    private Long varianceMinor;

    @Column(columnDefinition = "TEXT")
    private String details;

    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @PrePersist
    protected void onCreate() {
        if (createdAt == null) {
            createdAt = LocalDateTime.now();
        }
    }
}
