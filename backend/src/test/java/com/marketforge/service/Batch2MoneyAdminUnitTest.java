package com.marketforge.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import com.marketforge.dto.response.DisputeResponse;
import com.marketforge.dto.response.IpCertificateResponse;
import com.marketforge.dto.response.OrderReviewStatusResponse;
import com.marketforge.entity.Dispute;
import com.marketforge.entity.Order;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class Batch2MoneyAdminUnitTest {

    private final ObjectMapper mapper = new ObjectMapper().registerModule(new JavaTimeModule());

    @Test
    @DisplayName("C12: OrderReviewStatusResponse and IpCertificateResponse serialize isRevealed, isCompleted, and isFullyExecuted keys")
    void reviewAndCertificateDtosSerializeExpectedIsPrefixedBooleans() throws Exception {
        OrderReviewStatusResponse reviewStatus = OrderReviewStatusResponse.builder()
                .orderId(10L)
                .orderNumber("MF-10")
                .isCompleted(true)
                .isRevealed(true)
                .canReview(false)
                .build();

        JsonNode reviewJson = mapper.readTree(mapper.writeValueAsString(reviewStatus));
        assertThat(reviewJson.has("isRevealed")).isTrue();
        assertThat(reviewJson.get("isRevealed").asBoolean()).isTrue();
        assertThat(reviewJson.has("isCompleted")).isTrue();
        assertThat(reviewJson.get("isCompleted").asBoolean()).isTrue();

        IpCertificateResponse cert = IpCertificateResponse.builder()
                .certificateId("CERT-1")
                .isFullyExecuted(true)
                .build();

        JsonNode certJson = mapper.readTree(mapper.writeValueAsString(cert));
        assertThat(certJson.has("isFullyExecuted")).isTrue();
        assertThat(certJson.get("isFullyExecuted").asBoolean()).isTrue();
    }

    @Test
    @DisplayName("M4: DisputeResponse includes orderRefundStatus from linked Order")
    void disputeResponseIncludesOrderRefundStatus() {
        Order order = Order.builder()
                .id(55L)
                .orderNumber("MF-55")
                .amountTotal(25000L)
                .currency("usd")
                .refundStatus(Order.RefundStatus.PENDING_STRIPE_REFUND)
                .build();

        Dispute dispute = Dispute.builder()
                .id(9L)
                .order(order)
                .reason("Non-delivery")
                .status("resolved_refund")
                .refundAmount(25000L)
                .releaseAmount(0L)
                .build();

        DisputeResponse dto = DisputeResponse.from(dispute);
        assertThat(dto.getOrderRefundStatus()).isEqualTo("PENDING_STRIPE_REFUND");
    }
}
