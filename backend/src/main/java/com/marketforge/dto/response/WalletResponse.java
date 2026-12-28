package com.marketforge.dto.response;

import lombok.Builder;
import lombok.Data;

import java.util.ArrayList;
import java.util.List;

@Data
@Builder
public class WalletResponse {
    private Long availableBalance;
    private Long pendingClearance;
    private Long inEscrow;
    private Long lifetimeEarnings;
    private Long totalWithdrawn;
    private Long totalSpent;
    private String currency;

    private boolean stripeConnected;
    private String stripeAccountId;
    private String defaultPayoutMethod;

    @Builder.Default
    private List<WalletTransactionResponse> transactions = new ArrayList<>();

    @Builder.Default
    private List<PayoutRequestResponse> payoutRequests = new ArrayList<>();
}
