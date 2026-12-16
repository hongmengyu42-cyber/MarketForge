package com.marketforge.repository;

import com.marketforge.entity.FinancialLedgerTransaction;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface FinancialLedgerTransactionRepository extends JpaRepository<FinancialLedgerTransaction, Long> {
    Optional<FinancialLedgerTransaction> findByIdempotencyKey(String idempotencyKey);
    boolean existsByIdempotencyKey(String idempotencyKey);
}
