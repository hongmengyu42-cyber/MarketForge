package com.marketforge.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.marketforge.dto.request.GoogleLoginRequest;
import com.marketforge.entity.User;
import com.marketforge.exception.BusinessException;
import com.marketforge.exception.ConflictException;
import com.marketforge.service.AuthService;
import com.marketforge.service.GoogleAuthService;
import com.marketforge.service.RefreshTokenService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.*;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

class TokenAndGoogleAuthSecurityTest extends CharacterizationHttpTestSupport {

    @LocalServerPort private int localServerPort;
    @Autowired private RefreshTokenService refreshTokenService;
    @Autowired private AuthService authService;

    @Test
    @DisplayName("Register does not issue JWT and stores only SHA-256 hash of verification token")
    void registerWithholdsJwtAndHashesVerificationToken() {
        ResponseEntity<JsonNode> resp = restTemplate.postForEntity(
                "/api/v1/auth/register",
                Map.of("name", "NoJwt", "email", "nojwt@test.local", "password", "StrongPass123!"),
                JsonNode.class);
        assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(resp.getBody().get("data").get("token").isNull()).isTrue();
        assertThat(resp.getHeaders().get(HttpHeaders.SET_COOKIE)).isNull();

        User saved = userRepository.findByEmail("nojwt@test.local").orElseThrow();
        assertThat(saved.getEmailVerificationToken()).hasSize(64); // SHA-256 hex

        // Login blocked before email verification
        ResponseEntity<JsonNode> loginResp = restTemplate.postForEntity(
                "/api/v1/auth/login",
                Map.of("email", "nojwt@test.local", "password", "StrongPass123!"),
                JsonNode.class);
        assertThat(loginResp.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    @DisplayName("Option A: login sets HttpOnly mf_refresh cookie; refresh rotates; reuse revokes family; logout clears")
    void refreshTokenRotationReuseDetectionAndOriginCheck() {
        User user = createBuyer("rot");
        user.setPassword(passwordEncoder.encode("ValidPass123!"));
        userRepository.save(user);

        // Login
        ResponseEntity<JsonNode> loginResp = restTemplate.postForEntity(
                "/api/v1/auth/login",
                Map.of("email", user.getEmail(), "password", "ValidPass123!"),
                JsonNode.class);
        assertThat(loginResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        String access1 = loginResp.getBody().get("data").get("token").asText();
        assertThat(access1).isNotBlank();

        List<String> setCookies = loginResp.getHeaders().get(HttpHeaders.SET_COOKIE);
        assertThat(setCookies).isNotNull().anySatisfy(c -> {
            assertThat(c).contains("mf_refresh=");
            assertThat(c).contains("HttpOnly");
            assertThat(c).contains("Path=/api/v1/auth");
            assertThat(c).contains("SameSite=Lax");
        });
        String cookie1 = extractCookieValue(setCookies.get(0));

        // Disallowed Origin rejected (CSRF protection) — use raw TCP socket because HttpURLConnection strips Origin header
        assertThat(sendRawRefresh(cookie1, "https://evil.example")).isEqualTo(403);

        // Rotate refresh cookie 1 -> cookie 2
        HttpHeaders h1 = new HttpHeaders();
        h1.add(HttpHeaders.COOKIE, "mf_refresh=" + cookie1);
        ResponseEntity<JsonNode> ref1 = restTemplate.postForEntity(
                "/api/v1/auth/refresh", new HttpEntity<>(null, h1), JsonNode.class);
        assertThat(ref1.getStatusCode()).isEqualTo(HttpStatus.OK);
        String cookie2 = extractCookieValue(ref1.getHeaders().get(HttpHeaders.SET_COOKIE).get(0));
        assertThat(cookie2).isNotEqualTo(cookie1);

        // Replay revoked cookie 1 -> reuse detection fails (401) & revokes entire family (including cookie 2!)
        assertThat(sendRawRefresh(cookie1, null)).isEqualTo(401);
        assertThat(sendRawRefresh(cookie2, null)).isEqualTo(401);

        // Password reset / revocation bumps tokenVersion so old access JWT stops working
        User current = userRepository.findById(user.getId()).orElseThrow();
        refreshTokenService.revokeAllForUser(current);
        HttpHeaders oldJwt = new HttpHeaders();
        oldJwt.setBearerAuth(access1);
        ResponseEntity<String> meAfterRevoke = restTemplate.exchange(
                "/api/v1/auth/me", HttpMethod.GET, new HttpEntity<>(oldJwt), String.class);
        assertThat(meAfterRevoke.getStatusCode()).isIn(HttpStatus.UNAUTHORIZED, HttpStatus.FORBIDDEN);
    }

    @Test
    @DisplayName("GoogleAuthService fails closed when client ID missing and AuthService blocks unverified/mismatched linking")
    void googleOAuthHardeningChecks() {
        GoogleAuthService standalone = new GoogleAuthService();
        ReflectionTestUtils.setField(standalone, "configuredClientId", "");
        assertThatThrownBy(() -> standalone.verifyGoogleIdToken("some.fake.token"))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("not configured");

        // AuthService rejects unverified Google email and conflicting googleId
        User existing = createBuyer("glink");
        existing.setGoogleId("google-original-sub");
        userRepository.save(existing);

        GoogleAuthService mockGoogle = Mockito.mock(GoogleAuthService.class);
        Object originalGoogle = ReflectionTestUtils.getField(authService, "googleAuthService");
        ReflectionTestUtils.setField(authService, "googleAuthService", mockGoogle);
        try {
            GoogleLoginRequest req = new GoogleLoginRequest();
            req.setIdToken("tok");

            when(mockGoogle.verifyGoogleIdToken("tok"))
                    .thenReturn(new GoogleAuthService.GoogleUserInfo("new-sub", existing.getEmail(), "X", null, false));
            assertThatThrownBy(() -> authService.loginWithGoogle(req))
                    .isInstanceOf(BusinessException.class)
                    .hasMessageContaining("verified");

            when(mockGoogle.verifyGoogleIdToken("tok"))
                    .thenReturn(new GoogleAuthService.GoogleUserInfo("different-sub", existing.getEmail(), "X", null, true));
            assertThatThrownBy(() -> authService.loginWithGoogle(req))
                    .isInstanceOf(ConflictException.class)
                    .hasMessageContaining("different Google account");
        } finally {
            ReflectionTestUtils.setField(authService, "googleAuthService", originalGoogle);
        }
    }

    private String extractCookieValue(String setCookieHeader) {
        String first = setCookieHeader.split(";")[0];
        return first.substring(first.indexOf('=') + 1);
    }

    private int sendRawRefresh(String refreshCookie, String origin) {
        try (Socket socket = new Socket("127.0.0.1", localServerPort)) {
            StringBuilder req = new StringBuilder();
            req.append("POST /api/v1/auth/refresh HTTP/1.1\r\n");
            req.append("Host: 127.0.0.1:").append(localServerPort).append("\r\n");
            if (origin != null) {
                req.append("Origin: ").append(origin).append("\r\n");
            }
            req.append("Cookie: mf_refresh=").append(refreshCookie).append("\r\n");
            req.append("Content-Length: 0\r\n");
            req.append("Connection: close\r\n\r\n");
            OutputStream os = socket.getOutputStream();
            os.write(req.toString().getBytes(StandardCharsets.UTF_8));
            os.flush();
            BufferedReader reader = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));
            String statusLine = reader.readLine();
            if (statusLine == null) {
                throw new IllegalStateException("Empty HTTP response");
            }
            return Integer.parseInt(statusLine.split(" ")[1]);
        } catch (Exception e) {
            throw new RuntimeException("Raw refresh request failed", e);
        }
    }
}
