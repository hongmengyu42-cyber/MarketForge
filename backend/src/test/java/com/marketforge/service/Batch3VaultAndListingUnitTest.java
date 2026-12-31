package com.marketforge.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.marketforge.dto.response.ListingResponse;
import com.marketforge.dto.response.PaymentIntentResponse;
import com.marketforge.entity.Listing;
import com.marketforge.entity.Order;
import com.marketforge.entity.SellerProfile;
import com.marketforge.entity.User;
import com.marketforge.exception.BusinessException;
import com.marketforge.repository.OrderDeliveryRepository;
import com.marketforge.repository.OrderMilestoneRepository;
import com.marketforge.repository.OrderRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class Batch3VaultAndListingUnitTest {

    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    @DisplayName("C1 & M3: PaymentIntentResponse serializes isMockMode and ListingResponse.SellerInfo exposes userId")
    void paymentIntentAndListingResponseExposeExpectedFields() throws Exception {
        PaymentIntentResponse pi = PaymentIntentResponse.builder()
                .paymentIntentId("pi_123")
                .isMockMode(true)
                .build();
        JsonNode piJson = mapper.readTree(mapper.writeValueAsString(pi));
        assertThat(piJson.has("isMockMode")).isTrue();
        assertThat(piJson.get("isMockMode").asBoolean()).isTrue();

        User sellerUser = User.builder().id(33L).name("Maya Lin").build();
        SellerProfile sp = SellerProfile.builder().id(1L).user(sellerUser).displayName("Maya Studio").build();
        Listing listing = Listing.builder().id(9L).title("API Build").slug("api-build").priceAmount(10000L).sellerProfile(sp).build();

        ListingResponse resp = ListingResponse.fromDetail(listing);
        assertThat(resp.getSeller().getId()).isEqualTo(1L);
        assertThat(resp.getSeller().getUserId()).isEqualTo(33L);
    }

    @Test
    @DisplayName("C15: DeliverableVaultService signs and resolves valid 60-min download tokens and rejects tampered tokens")
    void deliverableVaultTokenRoundTripAndTamperRejection() {
        User buyer = User.builder().id(10L).isAdmin(false).build();
        User seller = User.builder().id(20L).isAdmin(false).build();
        Order stubOrder = Order.builder().id(88L).orderNumber("MF-88").buyer(buyer).seller(seller).build();

        OrderRepository orderRepo = (OrderRepository) java.lang.reflect.Proxy.newProxyInstance(
                OrderRepository.class.getClassLoader(),
                new Class<?>[]{OrderRepository.class},
                (proxy, method, args) -> "findById".equals(method.getName()) ? Optional.of(stubOrder) : null
        );
        OrderDeliveryRepository delRepo = (OrderDeliveryRepository) java.lang.reflect.Proxy.newProxyInstance(
                OrderDeliveryRepository.class.getClassLoader(),
                new Class<?>[]{OrderDeliveryRepository.class},
                (proxy, method, args) -> java.util.List.of()
        );
        OrderMilestoneRepository msRepo = (OrderMilestoneRepository) java.lang.reflect.Proxy.newProxyInstance(
                OrderMilestoneRepository.class.getClassLoader(),
                new Class<?>[]{OrderMilestoneRepository.class},
                (proxy, method, args) -> java.util.List.of()
        );

        DeliverableVaultService vaultService = new DeliverableVaultService(orderRepo, delRepo, msRepo);
        ReflectionTestUtils.setField(vaultService, "vaultSecret", "unit-test-vault-hmac-secret-key-32chars");

        Map<String, Object> generated = vaultService.generateSecureVaultToken(
                buyer, 88L, "https://github.com/marketforge/deliverable-v1.zip");
        String token = (String) generated.get("token");

        assertThat(vaultService.resolveSignedVaultDownloadUrl(token))
                .isEqualTo("https://github.com/marketforge/deliverable-v1.zip");

        String tampered = token.substring(0, token.length() - 2) + "AA";
        assertThatThrownBy(() -> vaultService.resolveSignedVaultDownloadUrl(tampered))
                .isInstanceOf(BusinessException.class);
    }
}
