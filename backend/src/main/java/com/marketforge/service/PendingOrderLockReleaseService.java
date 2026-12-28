package com.marketforge.service;

import com.marketforge.entity.JobProposal;
import com.marketforge.entity.Order;
import com.marketforge.repository.CustomOfferRepository;
import com.marketforge.repository.JobPostRepository;
import com.marketforge.repository.JobProposalRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/**
 * Releases awaiting_payment locks held on linked CustomOffer or JobPost/JobProposal rows
 * when a PENDING_PAYMENT order is cancelled, fails, or expires.
 * Must always be invoked AFTER the parent Order row lock has been acquired.
 */
@Service
@RequiredArgsConstructor
public class PendingOrderLockReleaseService {

    private final CustomOfferRepository customOfferRepository;
    private final JobPostRepository jobPostRepository;
    private final JobProposalRepository jobProposalRepository;

    public void releaseLinkedLocks(Order order) {
        if (order == null || order.getId() == null) {
            return;
        }
        customOfferRepository.findByOrderIdForUpdate(order.getId()).ifPresent(offer -> {
            if ("awaiting_payment".equalsIgnoreCase(offer.getStatus())) {
                offer.setStatus("pending");
                offer.setOrder(null);
                customOfferRepository.save(offer);
            }
        });

        jobPostRepository.findByOrderIdForUpdate(order.getId()).ifPresent(job -> {
            if ("PAYMENT_PENDING".equalsIgnoreCase(job.getStatus())) {
                job.setStatus("OPEN");
                job.setOrder(null);
                job.setHiredFreelancer(null);
                jobPostRepository.save(job);
            }
            for (JobProposal prop : jobProposalRepository.findByJobIdForUpdate(job.getId())) {
                if ("PAYMENT_PENDING".equalsIgnoreCase(prop.getStatus())) {
                    prop.setStatus("SUBMITTED");
                    jobProposalRepository.save(prop);
                }
            }
        });
    }
}
