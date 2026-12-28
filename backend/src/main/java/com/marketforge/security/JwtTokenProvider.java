package com.marketforge.security;

import com.marketforge.entity.User;
import io.jsonwebtoken.*;
import io.jsonwebtoken.security.Keys;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;

@Component
@Slf4j
public class JwtTokenProvider {

    public static final String ISSUER = "marketforge";
    public static final String AUDIENCE = "marketforge-api";

    @Value("${jwt.secret}")
    private String jwtSecret;

    @Value("${jwt.expiration-ms:900000}")
    private long jwtExpirationMs;

    public String generateToken(UserDetails userDetails) {
        Map<String, Object> claims = new HashMap<>();
        if (userDetails instanceof User user) {
            claims.put("tv", user.getTokenVersion() != null ? user.getTokenVersion() : 0);
            claims.put("uid", user.getId());
        }
        return buildToken(claims, userDetails.getUsername(), jwtExpirationMs);
    }

    public String generateToken(Map<String, Object> extraClaims, UserDetails userDetails) {
        Map<String, Object> claims = new HashMap<>(extraClaims);
        if (userDetails instanceof User user) {
            claims.putIfAbsent("tv", user.getTokenVersion() != null ? user.getTokenVersion() : 0);
            claims.putIfAbsent("uid", user.getId());
        }
        return buildToken(claims, userDetails.getUsername(), jwtExpirationMs);
    }

    private String buildToken(Map<String, Object> extraClaims, String subject, long expirationMs) {
        long now = System.currentTimeMillis();
        return Jwts.builder()
                .claims(extraClaims)
                .claim("typ", "access")
                .id(UUID.randomUUID().toString())
                .issuer(ISSUER)
                .audience().add(AUDIENCE).and()
                .subject(subject)
                .issuedAt(new Date(now))
                .expiration(new Date(now + expirationMs))
                .signWith(getSignInKey(), Jwts.SIG.HS256)
                .compact();
    }

    public String extractUsername(String token) {
        return extractClaim(token, Claims::getSubject);
    }

    public boolean isTokenValid(String token, UserDetails userDetails) {
        Claims claims = extractAllClaims(token);
        String username = claims.getSubject();
        if (username == null || !username.equals(userDetails.getUsername())) {
            return false;
        }
        Date expiration = claims.getExpiration();
        if (expiration == null || expiration.before(new Date())) {
            return false;
        }
        String typ = claims.get("typ", String.class);
        if (!"access".equals(typ)) {
            return false;
        }
        if (userDetails instanceof User user) {
            Integer tokenTv = claims.get("tv", Integer.class);
            int currentTv = user.getTokenVersion() != null ? user.getTokenVersion() : 0;
            if (tokenTv == null || tokenTv != currentTv) {
                return false;
            }
        }
        return true;
    }

    public <T> T extractClaim(String token, Function<Claims, T> claimsResolver) {
        return claimsResolver.apply(extractAllClaims(token));
    }

    private Claims extractAllClaims(String token) {
        return Jwts.parser()
                .verifyWith(getSignInKey())
                .requireIssuer(ISSUER)
                .requireAudience(AUDIENCE)
                .build()
                .parseSignedClaims(token)
                .getPayload();
    }

    private SecretKey getSignInKey() {
        return Keys.hmacShaKeyFor(jwtSecret.getBytes(StandardCharsets.UTF_8));
    }
}
