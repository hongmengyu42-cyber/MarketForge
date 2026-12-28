package com.marketforge.dto.response;

import com.marketforge.entity.EmailLog;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class EmailLogDto {
    private Long id;
    private String recipientEmail;
    private String recipientName;
    private String subject;
    private String templateType;
    private String htmlBody;
    private String status;
    private Long orderId;
    private LocalDateTime sentAt;

    public static final String REDACTED_AUTH_BODY =
            "<p><em>[Body redacted — contains sensitive authentication link]</em></p>";

    public static EmailLogDto from(EmailLog log) {
        boolean sensitiveTemplate = "EMAIL_VERIFICATION".equalsIgnoreCase(log.getTemplateType())
                || "PASSWORD_RESET".equalsIgnoreCase(log.getTemplateType());
        return EmailLogDto.builder()
                .id(log.getId())
                .recipientEmail(log.getRecipientEmail())
                .recipientName(log.getRecipientName())
                .subject(log.getSubject())
                .templateType(log.getTemplateType())
                .htmlBody(sensitiveTemplate ? REDACTED_AUTH_BODY : log.getHtmlBody())
                .status(log.getStatus())
                .orderId(log.getOrderId())
                .sentAt(log.getSentAt())
                .build();
    }
}
