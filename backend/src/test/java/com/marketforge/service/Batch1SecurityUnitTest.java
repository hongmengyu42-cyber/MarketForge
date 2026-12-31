package com.marketforge.service;

import com.marketforge.entity.EmailLog;
import com.marketforge.entity.Listing;
import com.marketforge.entity.Order;
import com.marketforge.entity.OrderMilestone;
import com.marketforge.entity.PayoutRequest;
import com.marketforge.entity.User;
import com.marketforge.repository.EmailLogRepository;
import com.marketforge.validation.SafeUrlValidator;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class Batch1SecurityUnitTest {

    @Test
    @DisplayName("SafeUrlValidator allows http(s) and /uploads/ while rejecting javascript:, data:, and traversal")
    void safeUrlValidatorEnforcesSafeSchemes() {
        assertThat(SafeUrlValidator.isSafeUrl(null)).isTrue();
        assertThat(SafeUrlValidator.isSafeUrl("")).isTrue();
        assertThat(SafeUrlValidator.isSafeUrl("https://github.com/org/repo")).isTrue();
        assertThat(SafeUrlValidator.isSafeUrl("http://example.com/file.zip")).isTrue();
        assertThat(SafeUrlValidator.isSafeUrl("/uploads/avatars/u1.png")).isTrue();

        assertThat(SafeUrlValidator.isSafeUrl("javascript:alert(1)")).isFalse();
        assertThat(SafeUrlValidator.isSafeUrl("data:text/html,<script>alert(1)</script>")).isFalse();
        assertThat(SafeUrlValidator.isSafeUrl("vbscript:msgbox(1)")).isFalse();
        assertThat(SafeUrlValidator.isSafeUrl("//evil.example/x")).isFalse();
        assertThat(SafeUrlValidator.isSafeUrl("/uploads/../etc/passwd")).isFalse();
    }

    @Test
    @DisplayName("EmailService HTML-escapes user names, titles, notes, payout destinations, and strips javascript: links")
    void emailServiceEscapesUntrustedFields() {
        EmailLogRepository repo = mock(EmailLogRepository.class);
        when(repo.save(any(EmailLog.class))).thenAnswer(inv -> inv.getArgument(0));
        EmailService emailService = new EmailService(repo);

        User buyer = User.builder().id(1L).name("<img src=x onerror=alert(1)>").email("b@test.dev").build();
        User seller = User.builder().id(2L).name("<script>alert('s')</script>").email("s@test.dev").build();
        Listing listing = Listing.builder().id(3L).title("<b>Injected Title</b>").build();
        Order order = Order.builder()
                .id(10L)
                .orderNumber("MF-100")
                .amountTotal(5000L)
                .buyer(buyer)
                .seller(seller)
                .listing(listing)
                .build();

        OrderMilestone milestone = OrderMilestone.builder()
                .milestoneIndex(1)
                .title("<svg onload=alert(2)>")
                .amountTotal(2500L)
                .deliverableNotes("<iframe src='javascript:alert(3)'></iframe>")
                .deliverableUrl("javascript:alert(4)")
                .build();

        PayoutRequest payout = PayoutRequest.builder()
                .amount(2000L)
                .payoutMethod("PAYPAL")
                .transactionReference("TX-1")
                .destinationDetails("\"><script>alert(5)</script>")
                .build();

        emailService.sendOrderEscrowFunded(order);
        emailService.sendMilestoneDelivered(order, milestone);
        emailService.sendMilestoneRevisionRequested(order, milestone, "<img src=y onerror=alert(6)>");
        emailService.sendPayoutCompleted(seller, payout);

        ArgumentCaptor<EmailLog> captor = ArgumentCaptor.forClass(EmailLog.class);
        verify(repo, times(5)).save(captor.capture());
        List<EmailLog> logs = captor.getAllValues();

        for (EmailLog log : logs) {
            String html = log.getHtmlBody();
            assertThat(html).doesNotContain("<script>");
            assertThat(html).doesNotContain("<img src=x");
            assertThat(html).doesNotContain("<img src=y");
            assertThat(html).doesNotContain("<svg onload=");
            assertThat(html).doesNotContain("<iframe");
            assertThat(html).doesNotContain("href='javascript:");
        }
    }
}
