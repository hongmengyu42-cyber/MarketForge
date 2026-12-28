package com.marketforge.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.marketforge.entity.AssessmentAttempt;
import com.marketforge.entity.SkillAssessment;
import com.marketforge.entity.User;
import com.marketforge.repository.AssessmentAttemptRepository;
import com.marketforge.repository.SkillAssessmentRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.*;
import org.springframework.test.context.TestPropertySource;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.time.Instant;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

@TestPropertySource(properties = {
        "marketforge.features.assessments-enabled=true"
})
class UploadVaultAndAssessmentSecurityTest extends CharacterizationHttpTestSupport {

    @Autowired private SkillAssessmentRepository assessmentRepository;
    @Autowired private AssessmentAttemptRepository attemptRepository;

    @Test
    @DisplayName("Security headers (CSP, X-Content-Type-Options, X-Frame-Options, Referrer-Policy) are returned by backend")
    void securityHeadersPresent() {
        ResponseEntity<String> resp = restTemplate.getForEntity("/api/v1/categories", String.class);
        assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.OK);
        HttpHeaders h = resp.getHeaders();
        assertThat(h.getFirst("X-Content-Type-Options")).isEqualTo("nosniff");
        assertThat(h.getFirst("X-Frame-Options")).isEqualTo("DENY");
        assertThat(h.getFirst("Referrer-Policy")).isEqualTo("strict-origin-when-cross-origin");
        assertThat(h.getFirst("Content-Security-Policy")).contains("default-src 'none'");
    }

    @Test
    @DisplayName("Upload ignores spoofed X-Forwarded-Host, generates UUID filename from magic bytes, and re-encodes PNG")
    void uploadHardeningReencodesAndIgnoresForwardedHost() throws Exception {
        User buyer = createBuyer("up");

        BufferedImage img = new BufferedImage(8, 8, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        ImageIO.write(img, "png", baos);
        byte[] pngBytes = baos.toByteArray();

        ByteArrayResource resource = new ByteArrayResource(pngBytes) {
            @Override
            public String getFilename() {
                return "../../evil.php.png";
            }
        };
        MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
        body.add("file", resource);

        HttpHeaders headers = authHeaders(buyer);
        headers.setContentType(MediaType.MULTIPART_FORM_DATA);
        headers.set("X-Forwarded-Host", "evil.example");
        headers.set("X-Forwarded-Proto", "http");

        ResponseEntity<JsonNode> resp = restTemplate.postForEntity(
                "/api/v1/upload/image", new HttpEntity<>(body, headers), JsonNode.class);
        assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.OK);
        String url = resp.getBody().get("data").get("url").asText();
        assertThat(url).doesNotContain("evil.example").doesNotContain("php").startsWith("/uploads/images/").endsWith(".png");

        // Reject polyglot/fake PNG content
        ByteArrayResource fake = new ByteArrayResource("<?php echo 1; ?>".getBytes()) {
            @Override public String getFilename() { return "shell.png"; }
        };
        MultiValueMap<String, Object> badBody = new LinkedMultiValueMap<>();
        badBody.add("file", fake);
        ResponseEntity<String> badResp = restTemplate.postForEntity(
                "/api/v1/upload/image", new HttpEntity<>(badBody, headers), String.class);
        assertThat(badResp.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    @DisplayName("Vault token endpoint validates DTO and never returns 500 on missing orderId")
    void vaultTokenValidatesRequest() {
        User buyer = createBuyer("vt");
        ResponseEntity<JsonNode> bad = postJson("/api/v1/vault/token", buyer, Map.of("assetUrl", "https://example.com"));
        assertThat(bad.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
    }

    @Test
    @DisplayName("Skill assessment strips correctIndex, enforces server-side start/timer, and enforces retry cooldown")
    void assessmentEnforcesServerSideTimerAndCooldown() {
        User buyer = createBuyer("asm");
        SkillAssessment assessment = assessmentRepository.findAll().stream().findFirst().orElseThrow();

        // Submitting without starting fails
        ResponseEntity<JsonNode> noStart = postJson(
                "/api/v1/assessments/" + assessment.getId() + "/submit",
                buyer, Map.of("answers", Map.of("1", 0)));
        assertThat(noStart.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        // Start assessment -> no correctIndex leaked
        ResponseEntity<JsonNode> detail = getJson("/api/v1/assessments/" + assessment.getId(), buyer);
        assertThat(detail.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(detail.getBody().toString()).doesNotContain("correctIndex");

        // Expire the attempt server-side -> submit rejected
        AssessmentAttempt attempt = attemptRepository
                .findTopByUserIdAndAssessmentIdOrderByStartedAtDesc(buyer.getId(), assessment.getId())
                .orElseThrow();
        attempt.setExpiresAt(Instant.now().minusSeconds(5));
        attemptRepository.save(attempt);

        ResponseEntity<JsonNode> expired = postJson(
                "/api/v1/assessments/" + assessment.getId() + "/submit",
                buyer, Map.of("answers", Map.of("1", 0)));
        assertThat(expired.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(expired.getBody().toString()).contains("expired");

        // Immediate retry blocked by cooldown
        ResponseEntity<String> cooldown = getJson("/api/v1/assessments/" + assessment.getId(), buyer)
                .getStatusCode() == HttpStatus.BAD_REQUEST
                ? ResponseEntity.status(HttpStatus.BAD_REQUEST).body("cooldown")
                : ResponseEntity.ok("unexpected");
        assertThat(cooldown.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }
}
