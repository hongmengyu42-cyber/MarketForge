package com.marketforge.service;

import com.marketforge.entity.RefreshToken;
import com.marketforge.entity.User;
import com.marketforge.repository.RefreshTokenRepository;
import com.marketforge.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.UUID;

/**
 * Manages opaque rotating refresh tokens stored only as SHA-256 hashes in PostgreSQL.
 * Detects token reuse and revokes the entire token family immediately.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class RefreshTokenService {

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final RefreshTokenRepository refreshTokenRepository;
    private final UserRepository userRepository;

    @Value("${jwt.refresh-expiration-ms:604800000}")
    private long refreshExpirationMs;

    public record RotationResult(User user, String newRawRefreshToken) {}

    @Transactional
    public String issueRefreshToken(User user) {
        return createToken(user, UUID.randomUUID()).rawToken();
    }

    @Transactional(noRollbackFor = BadCredentialsException.class)
    public RotationResult rotateRefreshToken(String rawToken) {
        if (rawToken == null || rawToken.isBlank()) {
            throw new BadCredentialsException("Refresh token is missing");
        }
        String hash = sha256Hex(rawToken);
        RefreshToken existing = refreshTokenRepository.findByTokenHashForUpdate(hash)
                .orElseThrow(() -> new BadCredentialsException("Invalid refresh token"));

        Instant now = Instant.now();
        if (existing.getRevokedAt() != null) {
            // Reuse detected: invalidate entire family to stop token theft replay
            int revoked = refreshTokenRepository.revokeFamily(existing.getFamilyId(), now);
            log.warn("SECURITY: Refresh token reuse detected for userId={} familyId={}; revoked {} tokens",
                    existing.getUser().getId(), existing.getFamilyId(), revoked);
            throw new BadCredentialsException("Refresh token has been revoked");
        }
        if (existing.getExpiresAt().isBefore(now)) {
            existing.setRevokedAt(now);
            refreshTokenRepository.save(existing);
            throw new BadCredentialsException("Refresh token has expired");
        }

        User user = existing.getUser();
        IssuedToken next = createToken(user, existing.getFamilyId());
        existing.setRevokedAt(now);
        existing.setReplacedByHash(next.hash());
        refreshTokenRepository.save(existing);
        return new RotationResult(user, next.rawToken());
    }

    @Transactional
    public void revokeByRawToken(String rawToken) {
        if (rawToken == null || rawToken.isBlank()) {
            return;
        }
        String hash = sha256Hex(rawToken);
        refreshTokenRepository.findByTokenHashForUpdate(hash).ifPresent(existing ->
                refreshTokenRepository.revokeFamily(existing.getFamilyId(), Instant.now()));
    }

    @Transactional
    public void revokeAllForUser(User user) {
        User managed = userRepository.findById(user.getId()).orElse(user);
        managed.setTokenVersion((managed.getTokenVersion() != null ? managed.getTokenVersion() : 0) + 1);
        userRepository.save(managed);
        refreshTokenRepository.revokeAllForUser(managed.getId(), Instant.now());
    }

    public static String generateOpaqueToken() {
        byte[] bytes = new byte[32];
        SECURE_RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    public static String sha256Hex(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(input.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    private record IssuedToken(String rawToken, String hash) {}

    private IssuedToken createToken(User user, UUID familyId) {
        String raw = generateOpaqueToken();
        String hash = sha256Hex(raw);
        refreshTokenRepository.save(RefreshToken.builder()
                .user(user)
                .tokenHash(hash)
                .familyId(familyId)
                .expiresAt(Instant.now().plusMillis(refreshExpirationMs))
                .build());
        return new IssuedToken(raw, hash);
    }
}
