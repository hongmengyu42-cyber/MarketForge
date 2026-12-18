package com.marketforge.repository;

import jakarta.persistence.EntityManager;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Applies transaction-local PostgreSQL lock_timeout before acquiring FOR UPDATE row locks
 * so lock contention fails fast with SQLState 55P03 (mapped to HTTP 409 Conflict).
 */
@Component
public class LockTimeoutService {

    private final EntityManager entityManager;
    private final long lockTimeoutMs;

    public LockTimeoutService(
            EntityManager entityManager,
            @Value("${marketforge.locking.timeout-ms:2000}") long lockTimeoutMs) {
        if (lockTimeoutMs <= 0) {
            throw new IllegalArgumentException("marketforge.locking.timeout-ms must be > 0");
        }
        this.entityManager = entityManager;
        this.lockTimeoutMs = lockTimeoutMs;
    }

    public void applyLockTimeout() {
        entityManager.createNativeQuery("SET LOCAL lock_timeout = '" + lockTimeoutMs + "ms'")
                .executeUpdate();
    }
}
