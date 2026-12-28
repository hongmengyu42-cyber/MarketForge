package com.marketforge.controller;

import com.marketforge.dto.request.GenerateVaultTokenRequest;
import com.marketforge.dto.response.ApiResponse;
import com.marketforge.dto.response.IpCertificateResponse;
import com.marketforge.entity.User;
import com.marketforge.service.DeliverableVaultService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/v1/vault")
@RequiredArgsConstructor
public class DeliverableVaultController {

    private final DeliverableVaultService vaultService;

    @GetMapping("/certificate/{orderId}")
    public ResponseEntity<ApiResponse<IpCertificateResponse>> getIpCertificate(
            @AuthenticationPrincipal User currentUser,
            @PathVariable Long orderId) {
        return ResponseEntity.ok(ApiResponse.success(
                vaultService.generateIpCertificate(currentUser, orderId)));
    }

    @PostMapping("/token")
    public ResponseEntity<ApiResponse<Map<String, Object>>> generateVaultToken(
            @AuthenticationPrincipal User currentUser,
            @Valid @RequestBody GenerateVaultTokenRequest req) {
        return ResponseEntity.ok(ApiResponse.success(
                "Secure vault token generated",
                vaultService.generateSecureVaultToken(currentUser, req.getOrderId(), req.getAssetUrl())));
    }
}
