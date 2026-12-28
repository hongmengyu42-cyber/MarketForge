package com.marketforge.repository;

import com.marketforge.entity.User;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface UserRepository extends JpaRepository<User, Long> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT u FROM User u WHERE u.id = :id")
    Optional<User> findByIdForUpdate(@Param("id") Long id);

    @Query("SELECT u FROM User u WHERE LOWER(u.email) = LOWER(:email)")
    Optional<User> findByEmail(@Param("email") String email);

    @Query("SELECT CASE WHEN COUNT(u) > 0 THEN true ELSE false END FROM User u WHERE LOWER(u.email) = LOWER(:email)")
    boolean existsByEmail(@Param("email") String email);

    Optional<User> findByEmailVerificationToken(String token);

    Optional<User> findByResetPasswordToken(String token);

    @Query("SELECT COUNT(u) FROM User u WHERE u.isAdmin = true")
    long countAdmins();

    @Query("SELECT u FROM User u LEFT JOIN FETCH u.sellerProfile LEFT JOIN FETCH u.buyerProfile WHERE u.id = :id")
    Optional<User> findByIdWithProfiles(@Param("id") Long id);

    @Query("SELECT u FROM User u WHERE " +
           "(:search IS NULL OR LOWER(u.name) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')) OR LOWER(u.email) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))) " +
           "AND (:isAdmin IS NULL OR u.isAdmin = :isAdmin) " +
           "AND (:flagged IS NULL OR u.isFlaggedForReview = :flagged)")
    Page<User> findUsersWithFilters(
            @Param("search") String search,
            @Param("isAdmin") Boolean isAdmin,
            @Param("flagged") Boolean flagged,
            Pageable pageable);
}
