package com.marketforge.repository;

import com.marketforge.entity.JobProposal;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface JobProposalRepository extends JpaRepository<JobProposal, Long> {

    @Query("SELECT p.job.id FROM JobProposal p WHERE p.id = :id")
    Optional<Long> findJobIdById(@Param("id") Long id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM JobProposal p WHERE p.id = :id")
    Optional<JobProposal> findByIdForUpdate(@Param("id") Long id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM JobProposal p WHERE p.job.id = :jobId AND p.freelancer.id = :freelancerId")
    Optional<JobProposal> findByJobIdAndFreelancerIdForUpdate(@Param("jobId") Long jobId, @Param("freelancerId") Long freelancerId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM JobProposal p WHERE p.job.id = :jobId")
    List<JobProposal> findByJobIdForUpdate(@Param("jobId") Long jobId);

    List<JobProposal> findByJobIdOrderByCreatedAtDesc(Long jobId);

    Page<JobProposal> findByFreelancerIdOrderByCreatedAtDesc(Long freelancerId, Pageable pageable);

    Optional<JobProposal> findByJobIdAndFreelancerId(Long jobId, Long freelancerId);

    boolean existsByJobIdAndFreelancerId(Long jobId, Long freelancerId);

    int countByJobId(Long jobId);
}
