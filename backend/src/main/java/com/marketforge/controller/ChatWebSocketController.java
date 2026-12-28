package com.marketforge.controller;

import com.marketforge.dto.websocket.TypingEventDto;
import com.marketforge.entity.Conversation;
import com.marketforge.entity.User;
import com.marketforge.repository.ConversationRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Controller;

import java.security.Principal;

@Slf4j
@Controller
@RequiredArgsConstructor
public class ChatWebSocketController {

    private final SimpMessagingTemplate messagingTemplate;
    private final ConversationRepository conversationRepository;

    @MessageMapping("/chat.typing")
    public void handleTyping(@Payload TypingEventDto typingEvent, Principal principal) {
        if (!(principal instanceof Authentication auth) || !(auth.getPrincipal() instanceof User user)) {
            throw new AccessDeniedException("Authenticated WebSocket session required");
        }
        if (typingEvent == null || typingEvent.getConversationId() == null) {
            return;
        }
        Conversation conv = conversationRepository.findById(typingEvent.getConversationId())
                .orElseThrow(() -> new AccessDeniedException("Conversation not found"));
        boolean isParticipant = (conv.getBuyer() != null && conv.getBuyer().getId().equals(user.getId()))
                || (conv.getSeller() != null && conv.getSeller().getId().equals(user.getId()));
        if (!isParticipant) {
            log.warn("Rejected spoofed typing event: user={} convId={}", user.getId(), typingEvent.getConversationId());
            throw new AccessDeniedException("Not authorized to send typing events to this conversation");
        }

        // Override sender identity from authenticated principal to prevent spoofing
        TypingEventDto sanitized = TypingEventDto.builder()
                .conversationId(conv.getId())
                .userId(user.getId())
                .userName(user.getName())
                .typing(typingEvent.isTyping())
                .build();
        String destination = "/topic/conversations/" + conv.getId() + "/typing";
        messagingTemplate.convertAndSend(destination, sanitized);
    }
}
