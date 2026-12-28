package com.marketforge.service;

import com.marketforge.dto.request.CreatePayoutRequest;
import com.marketforge.dto.response.WalletResponse;
import com.marketforge.entity.PayoutRequest;
import com.marketforge.entity.User;
import com.marketforge.exception.BusinessException;
import com.marketforge.exception.PaymentGatewayException;
import com.marketforge.repository.OrderMilestoneRepository;
import com.marketforge.repository.OrderRepository;
import com.marketforge.repository.PayoutRequestRepository;
import com.marketforge.repository.SellerProfileRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Collections;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class WalletServiceTest {

    @Mock
    private OrderRepository orderRepository;

    @Mock
    private OrderMilestoneRepository milestoneRepository;

    @Mock
    private PayoutRequestRepository payoutRequestRepository;

    @Mock
    private SellerProfileRepository sellerProfileRepository;

    @Mock
    private WalletPayoutTxService walletPayoutTxService;

    @Mock
    private NotificationService notificationService;

    @Mock
    private EmailService emailService;

    @InjectMocks
    private WalletService walletService;

    private User testUser;

    @BeforeEach
    void setUp() {
        testUser = User.builder()
                .id(10L)
                .name("Seller Bob")
                .email("bob@marketforge.dev")
                .build();
        ReflectionTestUtils.setField(walletService, "stripeApiKey", "sk_test_placeholder");
        ReflectionTestUtils.setField(walletService, "mockPaymentsEnabled", true);
    }

    @Test
    @DisplayName("RequestPayout: fails closed when Stripe key is placeholder and mock mode is disabled")
    void requestPayout_failClosedWhenStripeNotConfigured() {
        ReflectionTestUtils.setField(walletService, "mockPaymentsEnabled", false);

        CreatePayoutRequest req = new CreatePayoutRequest();
        req.setAmount(5000L);
        req.setPayoutMethod("STRIPE_CONNECT");

        assertThatThrownBy(() -> walletService.requestPayout(testUser, req))
                .isInstanceOf(PaymentGatewayException.class)
                .hasMessageContaining("Stripe API key is not configured");

        verify(walletPayoutTxService, never()).reservePayout(any(), any(), anyBoolean());
    }

    @Test
    @DisplayName("RequestPayout: propagates INSUFFICIENT_FUNDS when withdrawal exceeds available balance")
    void requestPayout_insufficientBalance_throwsException() {
        CreatePayoutRequest req = new CreatePayoutRequest();
        req.setAmount(5000L);
        req.setPayoutMethod("STRIPE_CONNECT");

        when(walletPayoutTxService.reservePayout(eq(testUser), eq(req), eq(false)))
                .thenThrow(new BusinessException("INSUFFICIENT_FUNDS",
                        "Requested withdrawal of $50.00 exceeds your available balance of $20.00"));

        assertThatThrownBy(() -> walletService.requestPayout(testUser, req))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("exceeds your available balance");

        verify(walletPayoutTxService, never()).completePayout(any(), any());
    }

    @Test
    @DisplayName("RequestPayout: reserves, completes payout, and dispatches notification when balance is sufficient")
    void requestPayout_sufficientBalance_success() {
        CreatePayoutRequest req = new CreatePayoutRequest();
        req.setAmount(20000L);
        req.setPayoutMethod("STRIPE_CONNECT");
        req.setDestinationDetails("Stripe Express (acct_test123)");

        when(walletPayoutTxService.reservePayout(eq(testUser), eq(req), eq(false)))
                .thenReturn(new WalletPayoutTxService.PayoutReservation(
                        42L, 10L, 20000L, "usd", "STRIPE_CONNECT",
                        "Stripe Express (acct_test123)", "acct_test123"));
        PayoutRequest settled = PayoutRequest.builder()
                .id(42L)
                .user(testUser)
                .amount(20000L)
                .currency("usd")
                .payoutMethod("STRIPE_CONNECT")
                .destinationDetails("Stripe Express (acct_test123)")
                .status("COMPLETED")
                .transactionReference("tr_mf_test")
                .build();
        when(walletPayoutTxService.completePayout(eq(42L), anyString())).thenReturn(settled);
        when(walletPayoutTxService.buildWalletResponse(testUser)).thenReturn(
                WalletResponse.builder()
                        .availableBalance(20000L)
                        .currency("usd")
                        .build());

        WalletResponse resp = walletService.requestPayout(testUser, req);

        assertThat(resp).isNotNull();
        verify(walletPayoutTxService).completePayout(eq(42L), anyString());
        verify(notificationService).send(eq(testUser), eq("wallet"), anyString(), anyString(), anyString());
        verify(emailService).sendPayoutCompleted(eq(testUser), eq(settled));
    }
}
