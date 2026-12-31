package com.marketforge.integration;

import com.marketforge.controller.ChatWebSocketController;
import com.marketforge.dto.websocket.TypingEventDto;
import com.marketforge.entity.*;
import com.marketforge.repository.ConversationRepository;
import com.marketforge.repository.PortfolioItemRepository;
import com.marketforge.security.JwtTokenProvider;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.AbstractSubscribableChannel;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageBuilder;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.context.TestPropertySource;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@TestPropertySource(properties = {
        "marketforge.features.ip-certificate-enabled=true"
})
class AuthorizationAndWebSocketSecurityTest extends CharacterizationHttpTestSupport {

    @Autowired private ConversationRepository conversationRepository;
    @Autowired private PortfolioItemRepository portfolioItemRepository;
    @Autowired private JwtTokenProvider jwtTokenProvider;
    @Autowired private ChatWebSocketController chatWebSocketController;
    @Autowired @Qualifier("clientInboundChannel") private AbstractSubscribableChannel clientInboundChannel;

    @Test
    @DisplayName("Unauthenticated requests to /api/v1/seller/{listings,profile,dashboard,analytics} return 401 Unauthorized")
    void sellerPrivateRoutesRequireAuthentication() {
        for (String path : List.of(
                "/api/v1/seller/listings",
                "/api/v1/seller/profile",
                "/api/v1/seller/dashboard",
                "/api/v1/seller/analytics")) {
            ResponseEntity<String> resp = restTemplate.getForEntity(path, String.class);
            assertThat(resp.getStatusCode())
                    .as("Expected 401 UNAUTHORIZED for unauthenticated GET %s", path)
                    .isEqualTo(HttpStatus.UNAUTHORIZED);
        }
    }

    @Test
    @DisplayName("Public listing & seller review endpoints permit unauthenticated GET while unsafe javascript: URLs are rejected")
    void publicReviewsPermittedAndUnsafeUrlsRejected() throws Exception {
        User buyer = createBuyer("b1-sec-b");
        User seller = createSeller("b1-sec-s");
        Listing listing = createActiveListing(seller, 10_000L, 3);

        // Public review & reputation endpoints allow unauthenticated visitors (200 OK)
        for (String publicPath : List.of(
                "/api/v1/reviews/listing/" + listing.getId(),
                "/api/v1/reviews/seller/" + seller.getId(),
                "/api/v1/reviews/seller/" + seller.getId() + "/reputation")) {
            ResponseEntity<String> resp = restTemplate.getForEntity(publicPath, String.class);
            assertThat(resp.getStatusCode())
                    .as("Expected 200 OK for anonymous GET %s", publicPath)
                    .isEqualTo(HttpStatus.OK);
        }

        // Unsafe javascript: URLs are rejected across portfolio (@Valid -> 422), deliverables (@Valid -> 422), and avatar update (400)
        assertThat(postJson("/api/v1/portfolio", seller, Map.of(
                "title", "XSS Demo",
                "projectUrl", "javascript:alert(1)"
        )).getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);

        assertThat(postJson("/api/v1/orders/999999/deliver", seller, Map.of(
                "notes", "Done",
                "sourceUrl", "javascript:alert(document.cookie)"
        )).getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);

        java.net.http.HttpClient httpClient = java.net.http.HttpClient.newHttpClient();
        java.net.http.HttpRequest patchReq = java.net.http.HttpRequest.newBuilder()
                .uri(java.net.URI.create(restTemplate.getRootUri() + "/api/v1/auth/me/avatar"))
                .header("Content-Type", "application/json")
                .header("Authorization", "Bearer " + jwtTokenProvider.generateToken(seller))
                .method("PATCH", java.net.http.HttpRequest.BodyPublishers.ofString("{\"avatarUrl\":\"javascript:alert(1)\"}"))
                .build();
        java.net.http.HttpResponse<String> avatarResp =
                httpClient.send(patchReq, java.net.http.HttpResponse.BodyHandlers.ofString());
        assertThat(avatarResp.statusCode()).isEqualTo(HttpStatus.BAD_REQUEST.value());

        // Authenticated non-admin calling admin route receives 403 FORBIDDEN (not 401), while anonymous receives 401
        assertThat(getJson("/api/v1/admin/dashboard/stats", buyer).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(restTemplate.getForEntity("/api/v1/admin/dashboard/stats", String.class).getStatusCode())
                .isEqualTo(HttpStatus.UNAUTHORIZED);

        // C6: Under spring.jpa.open-in-view=false, public seller profile & Admin endpoints serialize lazy associations without 500
        User admin = createAdmin("b2-osiv-a");
        Long sellerProfileId = seller.getSellerProfile().getId();
        assertThat(restTemplate.getForEntity("/api/v1/sellers/" + sellerProfileId, String.class).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        for (String adminPath : List.of(
                "/api/v1/admin/users",
                "/api/v1/admin/listings",
                "/api/v1/admin/orders",
                "/api/v1/admin/payouts")) {
            assertThat(getJson(adminPath, admin).getStatusCode())
                    .as("Expected 200 OK under open-in-view=false for %s", adminPath)
                    .isEqualTo(HttpStatus.OK);
        }
    }

    @Test
    @DisplayName("IDOR & authorization failures return HTTP 403 Forbidden across orders, invoices, vault, messaging, and portfolio")
    void idorAttemptsReturn403Forbidden() {
        User buyer = createBuyer("authz-b");
        User seller = createSeller("authz-s");
        User stranger = createBuyer("authz-x");
        Listing listing = createActiveListing(seller, 10_000L, 3);
        long orderId = createFundedOrder(buyer, listing);

        Conversation conv = conversationRepository.save(Conversation.builder()
                .buyer(buyer)
                .seller(seller)
                .listing(listing)
                .build());

        PortfolioItem item = portfolioItemRepository.save(PortfolioItem.builder()
                .user(seller)
                .title("Seller Work")
                .description("Private")
                .build());

        // Order GET
        assertThat(getJson("/api/v1/orders/" + orderId, stranger).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);
        // Invoice GET
        assertThat(getJson("/api/v1/wallet/invoices/" + orderId, stranger).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);
        // Vault certificate GET
        assertThat(getJson("/api/v1/vault/certificate/" + orderId, stranger).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);
        // Messaging markAsRead IDOR
        assertThat(postJson("/api/v1/messaging/conversations/" + conv.getId() + "/read", stranger, null)
                .getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        // Messaging getMessages
        assertThat(getJson("/api/v1/messaging/conversations/" + conv.getId() + "/messages", stranger)
                .getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        // Portfolio update by stranger -> 403 (not 500)
        HttpHeaders h = new HttpHeaders();
        h.setBearerAuth(jwtTokenProvider.generateToken(stranger));
        ResponseEntity<String> putResp = restTemplate.exchange(
                "/api/v1/portfolio/" + item.getId(),
                HttpMethod.PUT,
                new HttpEntity<>(Map.of("title", "Hacked", "description", "X"), h),
                String.class);
        assertThat(putResp.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);

        // Participant succeeds on markAsRead
        assertThat(postJson("/api/v1/messaging/conversations/" + conv.getId() + "/read", buyer, null)
                .getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    @DisplayName("WebSocket STOMP interceptor enforces JWT on CONNECT and participant check on SUBSCRIBE/SEND")
    void webSocketInterceptorAuthorizesConnectSubscribeAndSend() {
        User buyer = createBuyer("ws-b");
        User seller = createSeller("ws-s");
        User stranger = createBuyer("ws-x");
        Listing listing = createActiveListing(seller, 10_000L, 3);
        Conversation conv = conversationRepository.save(Conversation.builder()
                .buyer(buyer)
                .seller(seller)
                .listing(listing)
                .build());

        List<ChannelInterceptor> interceptors = clientInboundChannel.getInterceptors();
        assertThat(interceptors).isNotEmpty();

        // 1. CONNECT without token is rejected
        StompHeaderAccessor unauthConnect = StompHeaderAccessor.create(StompCommand.CONNECT);
        assertThatThrownBy(() -> runInterceptors(interceptors, unauthConnect))
                .isInstanceOf(AccessDeniedException.class);

        // 2. CONNECT with valid token succeeds & sets Principal
        StompHeaderAccessor buyerConnect = StompHeaderAccessor.create(StompCommand.CONNECT);
        buyerConnect.addNativeHeader("Authorization", "Bearer " + jwtTokenProvider.generateToken(buyer));
        runInterceptors(interceptors, buyerConnect);
        assertThat(buyerConnect.getUser()).isNotNull();

        // 3. Stranger SUBSCRIBE to private conversation / offers / typing is rejected
        UsernamePasswordAuthenticationToken strangerAuth =
                new UsernamePasswordAuthenticationToken(stranger, null, stranger.getAuthorities());
        for (String dest : List.of(
                "/topic/conversations/" + conv.getId(),
                "/topic/conversations/" + conv.getId() + "/offers",
                "/topic/conversations/" + conv.getId() + "/typing",
                "/topic/arbitrary")) {
            StompHeaderAccessor sub = StompHeaderAccessor.create(StompCommand.SUBSCRIBE);
            sub.setUser(strangerAuth);
            sub.setDestination(dest);
            assertThatThrownBy(() -> runInterceptors(interceptors, sub))
                    .as("Expected AccessDeniedException for stranger SUBSCRIBE %s", dest)
                    .isInstanceOf(AccessDeniedException.class);
        }

        // 4. Buyer SUBSCRIBE to own conversation & /user/queue/notifications succeeds
        UsernamePasswordAuthenticationToken buyerAuth =
                new UsernamePasswordAuthenticationToken(buyer, null, buyer.getAuthorities());
        StompHeaderAccessor okSub = StompHeaderAccessor.create(StompCommand.SUBSCRIBE);
        okSub.setUser(buyerAuth);
        okSub.setDestination("/topic/conversations/" + conv.getId());
        runInterceptors(interceptors, okSub);

        StompHeaderAccessor okUserQueue = StompHeaderAccessor.create(StompCommand.SUBSCRIBE);
        okUserQueue.setUser(buyerAuth);
        okUserQueue.setDestination("/user/queue/notifications");
        runInterceptors(interceptors, okUserQueue);

        // 5. Direct SEND outside /app/ is rejected
        StompHeaderAccessor badSend = StompHeaderAccessor.create(StompCommand.SEND);
        badSend.setUser(buyerAuth);
        badSend.setDestination("/topic/conversations/" + conv.getId());
        assertThatThrownBy(() -> runInterceptors(interceptors, badSend))
                .isInstanceOf(AccessDeniedException.class);

        // 6. ChatWebSocketController rejects spoofed typing event from stranger
        TypingEventDto spoof = TypingEventDto.builder()
                .conversationId(conv.getId())
                .userId(buyer.getId())
                .userName(buyer.getName())
                .typing(true)
                .build();
        assertThatThrownBy(() -> chatWebSocketController.handleTyping(spoof, strangerAuth))
                .isInstanceOf(AccessDeniedException.class);
    }

    private void runInterceptors(List<ChannelInterceptor> interceptors, StompHeaderAccessor accessor) {
        accessor.setLeaveMutable(true);
        Message<?> msg = MessageBuilder.createMessage(new byte[0], accessor.getMessageHeaders());
        for (ChannelInterceptor interceptor : interceptors) {
            msg = interceptor.preSend(msg, clientInboundChannel);
        }
    }
}
