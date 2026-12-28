package com.marketforge.controller;

import com.marketforge.config.FeatureFlagsProperties;
import com.marketforge.dto.response.ApiResponse;
import com.marketforge.entity.Category;
import com.marketforge.entity.Skill;
import com.marketforge.repository.CategoryRepository;
import com.marketforge.repository.SkillRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class MetadataController {

    private final CategoryRepository categoryRepository;
    private final SkillRepository skillRepository;
    private final FeatureFlagsProperties featureFlags;

    @GetMapping("/config/features")
    public ResponseEntity<ApiResponse<Map<String, Boolean>>> getFeatureFlags() {
        return ResponseEntity.ok(ApiResponse.success(featureFlags.asMap()));
    }

    @GetMapping("/categories")
    public ResponseEntity<ApiResponse<List<Category>>> getCategories() {
        return ResponseEntity.ok(ApiResponse.success(categoryRepository.findAll()));
    }

    @GetMapping("/skills")
    public ResponseEntity<ApiResponse<List<Skill>>> getSkills() {
        return ResponseEntity.ok(ApiResponse.success(skillRepository.findAll()));
    }
}
