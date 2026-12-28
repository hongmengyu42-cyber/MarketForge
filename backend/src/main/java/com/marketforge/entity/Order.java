package com.marketforge.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;
import java.util.List;

@Entity
@Table(name = "orders",
        indexes = {
                @Index(name = "idx_order_status_release", columnList = "status, auto_release_at"),
                @Index(name = "idx_order_buyer_status", columnList = "buyer_id, status"),
                @Index(name = "idx_order_seller_status", columnList = "seller_id, status")
        })
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class Order {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "order_number", nullable = false, unique = true)
    private String orderNumber;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "listing_id")
    private Listing listing;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "buyer_id", nullable = false)
    private User buyer;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "seller_id", nullable = false)
    private User seller;

    @Version
    @Builder.Default
    private Long version = 0L;

    @Column(name = "refund_status", nullable = false, length = 32)
    @Enumerated(EnumType.STRING)
    @Builder.Default
    private RefundStatus refundStatus = RefundStatus.NONE;

    @Column(name = "payment_expires_at")
    private LocalDateTime paymentExpiresAt;

    @Column(name = "released_milestone_amount", nullable = false)
    @Builder.Default
    private Long releasedMilestoneAmount = 0L;

    @Column(name = "released_milestone_fee_amount", nullable = false)
    @Builder.Default
    private Long releasedMilestoneFeeAmount = 0L;

    @Column(name = "released_milestone_seller_amount", nullable = false)
    @Builder.Default
    private Long releasedMilestoneSellerAmount = 0L;

    @Column(nullable = false)
    @Enumerated(EnumType.STRING)
    @Builder.Default
    private OrderStatus status = OrderStatus.PENDING_PAYMENT;

    // Money (cents)
    @Column(name = "amount_total", nullable = false)
    private Long amountTotal;

    @Column(name = "platform_fee_amount", nullable = false)
    private Long platformFeeAmount;

    @Column(name = "seller_payout_amount", nullable = false)
    private Long sellerPayoutAmount;

    @Column(name = "platform_fee_rate_bps", nullable = false)
    @Builder.Default
    private Integer platformFeeRateBps = 1000;

    @Column(name = "cumulative_refunded_amount", nullable = false)
    @Builder.Default
    private Long cumulativeRefundedAmount = 0L;

    @Column(name = "fee_reversed_amount", nullable = false)
    @Builder.Default
    private Long feeReversedAmount = 0L;

    @Column(nullable = false, length = 3)
    @Builder.Default
    private String currency = "usd";

    // Stripe references
    @Column(name = "stripe_payment_intent_id", unique = true)
    private String stripePaymentIntentId;

    @Column(name = "stripe_transfer_id", unique = true)
    private String stripeTransferId;

    @Column(name = "stripe_charge_id")
    private String stripeChargeId;

    @Column(name = "stripe_refund_id", unique = true)
    private String stripeRefundId;

    @Column(name = "stripe_dispute_id", unique = true)
    private String stripeDisputeId;

    @Column(name = "chargeback_status", nullable = false, length = 32)
    @Builder.Default
    private String chargebackStatus = "NONE";

    @Column(name = "refund_retry_count", nullable = false)
    @Builder.Default
    private Integer refundRetryCount = 0;

    @Column(name = "refund_last_error", length = 500)
    private String refundLastError;

    // Timeline
    @Column(name = "delivered_at")
    private LocalDateTime deliveredAt;

    @Column(name = "confirmed_at")
    private LocalDateTime confirmedAt;

    @Column(name = "auto_release_at")
    private LocalDateTime autoReleaseAt;

    @Column(name = "auto_release_warning_sent_at")
    private LocalDateTime autoReleaseWarningSentAt;

    @Column(name = "released_at")
    private LocalDateTime releasedAt;

    @Column(name = "paid_out_at")
    private LocalDateTime paidOutAt;

    @Column(name = "dispute_deadline_at")
    private LocalDateTime disputeDeadlineAt;

    @Column(name = "expected_delivery_at")
    private LocalDateTime expectedDeliveryAt;

    @Column(name = "requirements", columnDefinition = "TEXT")
    private String requirements;

    @Column(name = "requirements_submitted_at")
    private LocalDateTime requirementsSubmittedAt;

    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    // Relationships
    @OneToMany(mappedBy = "order", cascade = CascadeType.ALL, fetch = FetchType.LAZY)
    private List<OrderDelivery> deliveries;

    @OneToMany(mappedBy = "order", cascade = CascadeType.ALL, fetch = FetchType.LAZY)
    private List<OrderMilestone> milestones;

    @OneToMany(mappedBy = "order", cascade = CascadeType.ALL, fetch = FetchType.LAZY)
    private List<OrderStatusTransition> statusTransitions;

    @OneToOne(mappedBy = "order", fetch = FetchType.LAZY)
    private Dispute dispute;

    @OneToMany(mappedBy = "order", cascade = CascadeType.ALL, fetch = FetchType.LAZY)
    private List<Review> reviews;

    @PrePersist
    protected void onCreate() {
        createdAt = LocalDateTime.now();
        updatedAt = LocalDateTime.now();
    }

    @PreUpdate
    protected void onUpdate() {
        updatedAt = LocalDateTime.now();
    }

    public enum OrderStatus {
        PENDING_PAYMENT, IN_PROGRESS, DELIVERED, REVISION_REQUESTED,
        DISPUTED, RELEASED, PAID_OUT, REFUNDED, CANCELLED, FAILED
    }

    public enum RefundStatus {
        NONE, PENDING_STRIPE_REFUND, REFUNDED, FAILED
    }
}
