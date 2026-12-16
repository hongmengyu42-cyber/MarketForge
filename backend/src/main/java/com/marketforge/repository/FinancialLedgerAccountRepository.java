package com.marketforge.repository;

import com.marketforge.entity.FinancialLedgerAccount;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface FinancialLedgerAccountRepository extends JpaRepository<FinancialLedgerAccount, Long> {
    Optional<FinancialLedgerAccount> findByCode(String code);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT a FROM FinancialLedgerAccount a WHERE a.code = :code")
    Optional<FinancialLedgerAccount> findByCodeForUpdate(@Param("code") String code);
}
