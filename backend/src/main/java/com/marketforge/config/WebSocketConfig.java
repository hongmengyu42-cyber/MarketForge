package com.marketforge.config;

import com.marketforge.entity.Conversation;
import com.marketforge.entity.User;
import com.marketforge.repository.ConversationRepository;
import com.marketforge.security.JwtTokenProvider;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;

import java.security.Principal;
import java.util.Arrays;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Slf4j
@Configuration
@EnableWebSocketMessageBroker
@Order(Ordered.HIGHEST_PRECEDENCE + 99)
@RequiredArgsConstructor
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {

    private static final Pattern CONVERSATION_TOPIC_PATTERN =
            Pattern.compile("^/topic/conversations/(\\d+)(?:/(offers|typing))?$");

    private final JwtTokenProvider jwtTokenProvider;
    private final UserDetailsService userDetailsService;
    private final ConversationRepository conversationRepository;

    @Value("${app.cors.allowed-origins:http://localhost:5173,http://localhost:3000}")
    private String allowedOriginsRaw;

    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        String[] origins = Arrays.stream(allowedOriginsRaw.split(","))
                .map(String::trim)
                .filter(s -> !s.isBlank() && !s.equals("*"))
                .toArray(String[]::new);

        registry.addEndpoint("/ws")
                .setAllowedOrigins(origins)
                .withSockJS();

        registry.addEndpoint("/ws-raw")
                .setAllowedOrigins(origins);
    }

    @Override
    public void configureMessageBroker(MessageBrokerRegistry registry) {
        registry.enableSimpleBroker("/topic", "/queue");
        registry.setApplicationDestinationPrefixes("/app");
        registry.setUserDestinationPrefix("/user");
    }

    @Override
    public void configureClientInboundChannel(ChannelRegistration registration) {
        registration.interceptors(new ChannelInterceptor() {
            @Override
            public Message<?> preSend(Message<?> message, MessageChannel channel) {
                StompHeaderAccessor accessor =
                        MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);

                if (accessor == null || accessor.getCommand() == null) {
                    return message;
                }

                switch (accessor.getCommand()) {
                    case CONNECT -> handleConnect(accessor);
                    case SUBSCRIBE -> handleSubscribe(accessor);
                    case SEND -> handleSend(accessor);
                    default -> { }
                }
                return message;
            }
        });
    }

    private void handleConnect(StompHeaderAccessor accessor) {
        String token = extractToken(accessor);
        if (token == null || token.isBlank()) {
            log.warn("WebSocket CONNECT rejected: no JWT token provided");
            throw new AccessDeniedException("WebSocket connection requires a valid JWT token");
        }
        try {
            String email = jwtTokenProvider.extractUsername(token);
            if (email == null) {
                throw new AccessDeniedException("WebSocket token missing subject");
            }
            UserDetails userDetails = userDetailsService.loadUserByUsername(email);
            if (!jwtTokenProvider.isTokenValid(token, userDetails)) {
                log.warn("WebSocket CONNECT rejected: token invalid or expired");
                throw new AccessDeniedException("WebSocket token is invalid or expired");
            }
            UsernamePasswordAuthenticationToken authentication =
                    new UsernamePasswordAuthenticationToken(userDetails, null, userDetails.getAuthorities());
            accessor.setUser(authentication);
            log.info("WebSocket authenticated: userId={}", (userDetails instanceof User u ? u.getId() : "unknown"));
        } catch (AccessDeniedException ade) {
            throw ade;
        } catch (Exception e) {
            log.warn("WebSocket CONNECT rejected: JWT error — {}", e.getMessage());
            throw new AccessDeniedException("WebSocket authentication failed");
        }
    }

    private void handleSubscribe(StompHeaderAccessor accessor) {
        User user = requireAuthenticatedUser(accessor.getUser());
        String destination = accessor.getDestination();
        if (destination == null || destination.isBlank()) {
            throw new AccessDeniedException("Subscription destination is required");
        }

        // User-scoped queues are automatically isolated to the authenticated principal by Spring
        if (destination.startsWith("/user/queue/")) {
            return;
        }

        Matcher convMatcher = CONVERSATION_TOPIC_PATTERN.matcher(destination);
        if (convMatcher.matches()) {
            long conversationId = Long.parseLong(convMatcher.group(1));
            Conversation conv = conversationRepository.findById(conversationId)
                    .orElseThrow(() -> new AccessDeniedException("Conversation not found"));
            boolean isParticipant = (conv.getBuyer() != null && conv.getBuyer().getId().equals(user.getId()))
                    || (conv.getSeller() != null && conv.getSeller().getId().equals(user.getId()))
                    || Boolean.TRUE.equals(user.getIsAdmin());
            if (!isParticipant) {
                log.warn("WebSocket SUBSCRIBE denied: user={} dest={}", user.getId(), destination);
                throw new AccessDeniedException("Not authorized to subscribe to this conversation");
            }
            return;
        }

        log.warn("WebSocket SUBSCRIBE denied: disallowed destination user={} dest={}", user.getId(), destination);
        throw new AccessDeniedException("Subscription to destination is not permitted");
    }

    private void handleSend(StompHeaderAccessor accessor) {
        requireAuthenticatedUser(accessor.getUser());
        String destination = accessor.getDestination();
        if (destination == null || !destination.startsWith("/app/")) {
            throw new AccessDeniedException("Direct SEND outside /app/ is not permitted");
        }
    }

    private User requireAuthenticatedUser(Principal principal) {
        if (principal instanceof Authentication auth && auth.getPrincipal() instanceof User user) {
            return user;
        }
        throw new AccessDeniedException("Authenticated WebSocket session required");
    }

    private String extractToken(StompHeaderAccessor accessor) {
        List<String> authHeaders = accessor.getNativeHeader("Authorization");
        if (authHeaders != null && !authHeaders.isEmpty()) {
            String header = authHeaders.get(0);
            if (header != null && header.startsWith("Bearer ")) {
                return header.substring(7);
            }
            if (header != null && !header.isBlank()) {
                return header;
            }
        }
        List<String> tokenHeaders = accessor.getNativeHeader("token");
        if (tokenHeaders != null && !tokenHeaders.isEmpty()) {
            return tokenHeaders.get(0);
        }
        return null;
    }
}
