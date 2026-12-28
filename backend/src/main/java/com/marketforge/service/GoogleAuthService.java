package com.marketforge.service;

import com.marketforge.exception.BusinessException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.util.UriComponentsBuilder;

import java.net.URI;
import java.time.Instant;
import java.util.Map;
import java.util.Set;

@Service
@Slf4j
public class GoogleAuthService {

    private static final Set<String> VALID_ISSUERS = Set.of(
            "https://accounts.google.com",
            "accounts.google.com"
    );

    @Value("${google.client-id:}")
    private String configuredClientId;

    private final RestClient restClient = RestClient.create();

    public record GoogleUserInfo(
            String googleId,
            String email,
            String name,
            String picture,
            boolean emailVerified
    ) {}

    public GoogleUserInfo verifyGoogleIdToken(String idToken) {
        if (!StringUtils.hasText(idToken)) {
            throw new BusinessException("EMPTY_TOKEN", "Google ID token must not be empty");
        }
        if (!StringUtils.hasText(configuredClientId)) {
            throw new BusinessException("GOOGLE_NOT_CONFIGURED", "Google OAuth client ID is not configured");
        }

        try {
            URI verifyUri = UriComponentsBuilder
                    .fromHttpUrl("https://oauth2.googleapis.com/tokeninfo")
                    .queryParam("id_token", idToken.trim())
                    .build()
                    .encode()
                    .toUri();

            Map<String, Object> claims = restClient.get()
                    .uri(verifyUri)
                    .retrieve()
                    .body(new ParameterizedTypeReference<Map<String, Object>>() {});

            if (claims == null || claims.containsKey("error")) {
                String error = claims != null ? String.valueOf(claims.get("error_description")) : "Invalid token";
                throw new BusinessException("INVALID_GOOGLE_TOKEN", "Google token verification failed: " + error);
            }

            String iss = claims.get("iss") != null ? String.valueOf(claims.get("iss")) : null;
            if (iss == null || !VALID_ISSUERS.contains(iss)) {
                log.warn("Google token issuer mismatch: {}", iss);
                throw new BusinessException("INVALID_GOOGLE_ISSUER", "Invalid Google token issuer");
            }

            String aud = claims.get("aud") != null ? String.valueOf(claims.get("aud")) : null;
            if (!configuredClientId.equals(aud)) {
                log.warn("Google token audience mismatch. Expected: {}, received: {}", configuredClientId, aud);
                throw new BusinessException("TOKEN_AUDIENCE_MISMATCH", "Token was not issued for this application");
            }

            String expStr = claims.get("exp") != null ? String.valueOf(claims.get("exp")) : null;
            if (expStr == null) {
                throw new BusinessException("INVALID_GOOGLE_TOKEN", "Google token missing expiration claim");
            }
            long expEpoch = Long.parseLong(expStr);
            if (expEpoch <= Instant.now().getEpochSecond()) {
                throw new BusinessException("INVALID_GOOGLE_TOKEN", "Google token has expired");
            }

            String googleId = claims.get("sub") != null ? String.valueOf(claims.get("sub")) : null;
            if (!StringUtils.hasText(googleId)) {
                throw new BusinessException("INVALID_GOOGLE_TOKEN", "Google token missing subject claim");
            }

            String email = claims.get("email") != null ? String.valueOf(claims.get("email")) : null;
            String name = claims.get("name") != null ? String.valueOf(claims.get("name")) : null;
            String picture = claims.get("picture") != null ? String.valueOf(claims.get("picture")) : null;
            Object emailVerifiedObj = claims.get("email_verified");
            boolean emailVerified = Boolean.TRUE.equals(emailVerifiedObj)
                    || "true".equalsIgnoreCase(String.valueOf(emailVerifiedObj));

            if (!StringUtils.hasText(email)) {
                throw new BusinessException("MISSING_EMAIL", "Google account does not have an associated email address");
            }

            return new GoogleUserInfo(googleId, email, name, picture, emailVerified);
        } catch (RestClientResponseException e) {
            log.warn("Google token verification HTTP error: {}", e.getStatusCode());
            throw new BusinessException("INVALID_GOOGLE_TOKEN", "Google authentication failed: Token is invalid or expired");
        } catch (BusinessException be) {
            throw be;
        } catch (Exception e) {
            log.error("Unexpected error during Google token verification", e);
            throw new BusinessException("GOOGLE_AUTH_ERROR", "Failed to verify Google account");
        }
    }
}
