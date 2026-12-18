package com.marketforge.repository;

import com.marketforge.entity.CustomOffer;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface CustomOfferRepository extends JpaRepository<CustomOffer, Long> {

    @Query("SELECT o FROM CustomOffer o WHERE o.conversation.id = :conversationId ORDER BY o.createdAt DESC")
    List<CustomOffer> findByConversationId(@Param("conversationId") Long conversationId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT o FROM CustomOffer o WHERE o.id = :id")
    Optional<CustomOffer> findByIdForUpdate(@Param("id") Long id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT o FROM CustomOffer o WHERE o.order.id = :orderId")
    Optional<CustomOffer> findByOrderIdForUpdate(@Param("orderId") Long orderId);
}
