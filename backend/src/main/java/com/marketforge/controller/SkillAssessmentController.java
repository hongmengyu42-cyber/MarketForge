package com.marketforge.controller;

import com.marketforge.config.FeatureFlagsProperties;
import com.marketforge.dto.request.SubmitAssessmentRequest;
import com.marketforge.dto.response.*;
import com.marketforge.entity.User;
import com.marketforge.exception.FeatureDisabledException;
import com.marketforge.service.SkillAssessmentService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.Collections;
import java.util.List;

@RestController
@RequestMapping("/api/v1/assessments")
@RequiredArgsConstructor
public class SkillAssessmentController {

    private final SkillAssessmentService assessmentService;
    private final FeatureFlagsProperties featureFlags;

    @GetMapping
    public ResponseEntity<ApiResponse<List<SkillAssessmentSummaryResponse>>> getAllAssessments(
            @AuthenticationPrincipal User user) {
        if (!featureFlags.isAssessmentsEnabled()) {
            throw new FeatureDisabledException("assessments");
        }
        List<SkillAssessmentSummaryResponse> list = assessmentService.getAllAssessments(user);
        return ResponseEntity.ok(ApiResponse.success(list));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<SkillAssessmentDetailResponse>> getAssessmentDetail(
            @AuthenticationPrincipal User user,
            @PathVariable Long id) {
        if (!featureFlags.isAssessmentsEnabled()) {
            throw new FeatureDisabledException("assessments");
        }
        SkillAssessmentDetailResponse detail = assessmentService.getAssessmentForTest(user, id);
        return ResponseEntity.ok(ApiResponse.success(detail));
    }

    @PostMapping("/{id}/submit")
    public ResponseEntity<ApiResponse<AssessmentResultResponse>> submitAssessment(
            @AuthenticationPrincipal User user,
            @PathVariable Long id,
            @Valid @RequestBody SubmitAssessmentRequest request) {
        if (!featureFlags.isAssessmentsEnabled()) {
            throw new FeatureDisabledException("assessments");
        }
        AssessmentResultResponse result = assessmentService.submitAssessment(user, id, request);
        return ResponseEntity.ok(ApiResponse.success(result.getFeedbackMessage(), result));
    }

    @GetMapping("/badges/me")
    public ResponseEntity<ApiResponse<List<UserSkillBadgeResponse>>> getMyBadges(
            @AuthenticationPrincipal User user) {
        if (!featureFlags.isAssessmentsEnabled()) {
            return ResponseEntity.ok(ApiResponse.success(Collections.emptyList()));
        }
        List<UserSkillBadgeResponse> badges = assessmentService.getUserBadges(user.getId());
        return ResponseEntity.ok(ApiResponse.success(badges));
    }

    @GetMapping("/badges/user/{userId}")
    public ResponseEntity<ApiResponse<List<UserSkillBadgeResponse>>> getUserBadges(
            @PathVariable Long userId) {
        if (!featureFlags.isAssessmentsEnabled()) {
            return ResponseEntity.ok(ApiResponse.success(Collections.emptyList()));
        }
        List<UserSkillBadgeResponse> badges = assessmentService.getUserBadges(userId);
        return ResponseEntity.ok(ApiResponse.success(badges));
    }
}
