package com.marketforge.repository;

import com.marketforge.entity.AssessmentAttempt;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface AssessmentAttemptRepository extends JpaRepository<AssessmentAttempt, Long> {
    Optional<AssessmentAttempt> findTopByUserIdAndAssessmentIdOrderByStartedAtDesc(Long userId, Long assessmentId);
}
