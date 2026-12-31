package com.marketforge.service;

import com.marketforge.dto.request.*;
import com.marketforge.dto.request.ForgotPasswordRequest;
import com.marketforge.dto.request.ResetPasswordRequest;
import com.marketforge.dto.response.AuthResponse;
import com.marketforge.dto.response.UserResponse;
import com.marketforge.entity.BuyerProfile;
import com.marketforge.entity.User;
import com.marketforge.exception.BusinessException;
import com.marketforge.exception.ConflictException;
import com.marketforge.repository.BuyerProfileRepository;
import com.marketforge.repository.UserRepository;
import com.marketforge.security.JwtTokenProvider;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.LocalDateTime;
import java.util.UUID;

@Service
@Slf4j
@RequiredArgsConstructor
public class AuthService {

    private final UserRepository userRepository;
    private final BuyerProfileRepository buyerProfileRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtTokenProvider jwtTokenProvider;
    private final AuthenticationManager authenticationManager;
    private final GoogleAuthService googleAuthService;
    private final EmailService emailService;
    private final RefreshTokenService refreshTokenService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private PlatformControlService platformControlService;

    /**
     * Register a new user. Does NOT issue an access token until email is verified.
     */
    @Transactional
    public AuthResponse register(RegisterRequest request) {
        if (platformControlService != null) {
            platformControlService.enforceInviteAccess(request.getEmail(), request.getInviteCode());
        }
        if (userRepository.existsByEmail(request.getEmail().toLowerCase().trim())) {
            throw new BusinessException("EMAIL_TAKEN", "An account with this email already exists");
        }

        String rawVerificationToken = RefreshTokenService.generateOpaqueToken();
        User user = User.builder()
                .name(request.getName().trim())
                .email(request.getEmail().toLowerCase().trim())
                .password(passwordEncoder.encode(request.getPassword()))
                .isAdmin(false)
                .riskScore(0)
                .isFlaggedForReview(false)
                .emailVerificationToken(RefreshTokenService.sha256Hex(rawVerificationToken))
                .build();

        user = userRepository.save(user);

        // Send verification email with raw token (only hash stored in DB)
        emailService.sendEmailVerification(user, rawVerificationToken);

        BuyerProfile buyerProfile = BuyerProfile.builder()
                .user(user)
                .build();
        buyerProfileRepository.save(buyerProfile);

        return AuthResponse.builder()
                .token(null)
                .user(UserResponse.from(user))
                .message("Account created successfully. Please verify your email before logging in.")
                .build();
    }

    /**
     * Authenticate a user and return a JWT token.
     */
    public AuthResponse login(LoginRequest request) {
        authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(
                        request.getEmail().toLowerCase().trim(),
                        request.getPassword()
                )
        );

        User user = userRepository.findByEmail(request.getEmail().toLowerCase().trim())
                .orElseThrow(() -> new BusinessException("User not found"));

        // Email verification enforcement: block login until email is confirmed
        if (user.getEmailVerifiedAt() == null) {
            throw new BusinessException("EMAIL_NOT_VERIFIED",
                "Please verify your email address before logging in. " +
                "Check your inbox for the verification link.");
        }

        String token = jwtTokenProvider.generateToken(user);

        return AuthResponse.builder()
                .token(token)
                .user(UserResponse.from(user))
                .message("Login successful")
                .build();
    }

    /**
     * Authenticate or register a user via Google OAuth2 / Identity Services.
     */
    @Transactional
    public AuthResponse loginWithGoogle(GoogleLoginRequest request) {
        GoogleAuthService.GoogleUserInfo googleUser;

        // FIX #4: Always verify the Google idToken against Google's tokeninfo endpoint.
        // The "demo_" bypass allowed unauthenticated logins by supplying any email — removed.
        if (!StringUtils.hasText(request.getIdToken())) {
            throw new BusinessException("INVALID_REQUEST", "A valid Google ID token is required");
        }
        googleUser = googleAuthService.verifyGoogleIdToken(request.getIdToken());
        if (!googleUser.emailVerified()) {
            throw new BusinessException("GOOGLE_EMAIL_UNVERIFIED",
                    "Your Google email address must be verified before signing in.");
        }

        String email = googleUser.email().trim().toLowerCase();

        // Check if user already exists
        User user = userRepository.findByEmail(email).orElse(null);

        if (user != null) {
            if (user.getGoogleId() != null && !user.getGoogleId().equals(googleUser.googleId())) {
                throw new ConflictException("GOOGLE_ACCOUNT_MISMATCH",
                        "This email is already linked to a different Google account.");
            }
            if (user.getGoogleId() == null && googleUser.googleId() != null) {
                user.setGoogleId(googleUser.googleId());
            }
            if (user.getAvatarUrl() == null && googleUser.picture() != null) {
                user.setAvatarUrl(googleUser.picture());
            }
            if (user.getEmailVerifiedAt() == null) {
                user.setEmailVerifiedAt(LocalDateTime.now());
            }
            userRepository.save(user);
            log.info("User logged in via Google: id={}", user.getId());
        } else {
            if (platformControlService != null) {
                platformControlService.enforceInviteAccess(email, request.getInviteCode());
            }
            // Register new user via Google
            user = User.builder()
                    .name(StringUtils.hasText(googleUser.name()) ? googleUser.name() : email.split("@")[0])
                    .email(email)
                    .password(passwordEncoder.encode(UUID.randomUUID().toString()))
                    .avatarUrl(googleUser.picture())
                    .googleId(googleUser.googleId())
                    .authProvider("GOOGLE")
                    .emailVerifiedAt(googleUser.emailVerified() ? LocalDateTime.now() : null)
                    .isAdmin(false)
                    .riskScore(0)
                    .isFlaggedForReview(false)
                    .build();

            BuyerProfile buyerProfile = BuyerProfile.builder()
                    .user(user)
                    .build();
            user.setBuyerProfile(buyerProfile);

            userRepository.save(user);
            log.info("Registered new user via Google Sign-In: id={}", user.getId());
        }

        String token = jwtTokenProvider.generateToken(user);

        return AuthResponse.builder()
                .token(token)
                .user(UserResponse.from(user))
                .message("Google login successful")
                .build();
    }

    /**
     * Get the currently authenticated user profile.
     */
    @Transactional(readOnly = true)
    public User requireUserByEmail(String email) {
        return userRepository.findByEmail(email.toLowerCase().trim())
                .orElseThrow(() -> new BusinessException("USER_NOT_FOUND", "User not found"));
    }

    @Transactional(readOnly = true)
    public UserResponse me(User currentUser) {
        // Re-fetch with relationships loaded
        User user = userRepository.findByIdWithProfiles(currentUser.getId())
                .orElse(currentUser);
        return UserResponse.from(user);
    }

    /**
     * Update profile info (name, phone, bio, etc.)
     */
    @Transactional
    public UserResponse updateProfile(User currentUser, UpdateProfileRequest request) {
        User user = userRepository.findByIdWithProfiles(currentUser.getId())
                .orElse(currentUser);
        if (request.getName() != null) {
            user.setName(request.getName().trim());
        }
        if (request.getPhone() != null) {
            user.setPhone(request.getPhone().trim());
        }
        if (request.getAvatarUrl() != null) {
            String trimmed = request.getAvatarUrl().trim();
            user.setAvatarUrl(trimmed.isEmpty() ? null : trimmed);
        }

        // Update seller profile if it exists and seller fields are provided
        if (user.getSellerProfile() != null) {
            var sp = user.getSellerProfile();
            if (request.getDisplayName() != null) sp.setDisplayName(request.getDisplayName().trim());
            if (request.getBio() != null) sp.setBio(request.getBio().trim());
            if (request.getAvatarUrl() != null) {
                String trimmed = request.getAvatarUrl().trim();
                sp.setAvatarUrl(trimmed.isEmpty() ? null : trimmed);
            }
            if (request.getHourlyRate() != null) sp.setHourlyRate(request.getHourlyRate()); // minor units (cents)
        }

        userRepository.save(user);
        return UserResponse.from(user);
    }

    /**
     * Direct update for user avatar URL (used by upload and quick selector).
     */
    @Transactional
    public UserResponse updateAvatar(User currentUser, String avatarUrl) {
        String cleanUrl = (avatarUrl != null && !avatarUrl.trim().isEmpty()) ? avatarUrl.trim() : null;
        if (cleanUrl != null && !com.marketforge.validation.SafeUrlValidator.isSafeUrl(cleanUrl)) {
            throw new BusinessException("INVALID_URL", "Avatar URL must use http://, https://, or a local /uploads/ path");
        }
        User user = userRepository.findByIdWithProfiles(currentUser.getId())
                .orElse(currentUser);
        user.setAvatarUrl(cleanUrl);
        if (user.getSellerProfile() != null) {
            user.getSellerProfile().setAvatarUrl(cleanUrl);
        }
        userRepository.save(user);
        return UserResponse.from(user);
    }

    /**
     * Change the user's password.
     */
    @Transactional
    public void updatePassword(User currentUser, UpdatePasswordRequest request) {
        if (!passwordEncoder.matches(request.getCurrentPassword(), currentUser.getPassword())) {
            throw new BusinessException("WRONG_PASSWORD", "Current password is incorrect");
        }
        if (!request.getNewPassword().equals(request.getNewPasswordConfirmation())) {
            throw new BusinessException("PASSWORD_MISMATCH", "New passwords do not match");
        }
        User managed = userRepository.findById(currentUser.getId()).orElse(currentUser);
        managed.setPassword(passwordEncoder.encode(request.getNewPassword()));
        userRepository.save(managed);
        refreshTokenService.revokeAllForUser(managed);
    }

    // ─────────────────────────────────────────────────────────────────
    // EMAIL VERIFICATION
    // ─────────────────────────────────────────────────────────────────

    @Transactional
    public void verifyEmail(String token) {
        if (!StringUtils.hasText(token)) {
            throw new BusinessException("INVALID_TOKEN",
                    "Verification link is invalid or has already been used");
        }
        String tokenHash = RefreshTokenService.sha256Hex(token);
        User user = userRepository.findByEmailVerificationToken(tokenHash)
                .orElseThrow(() -> new BusinessException("INVALID_TOKEN",
                        "Verification link is invalid or has already been used"));

        user.setEmailVerifiedAt(LocalDateTime.now());
        user.setEmailVerificationToken(null);
        userRepository.save(user);
        log.info("Email verified for userId={}", user.getId());
    }

    @Transactional
    public void resendVerificationEmail(String email) {
        // Silent no-op when user is absent or already verified to prevent email enumeration
        userRepository.findByEmail(email.toLowerCase().trim()).ifPresent(user -> {
            if (user.getEmailVerifiedAt() == null) {
                String rawToken = RefreshTokenService.generateOpaqueToken();
                user.setEmailVerificationToken(RefreshTokenService.sha256Hex(rawToken));
                userRepository.save(user);
                emailService.sendEmailVerification(user, rawToken);
            }
        });
    }

    // ─────────────────────────────────────────────────────────────────
    // PASSWORD RESET
    // ─────────────────────────────────────────────────────────────────

    @Transactional
    public void forgotPassword(ForgotPasswordRequest request) {
        userRepository.findByEmail(request.getEmail().toLowerCase().trim()).ifPresent(user -> {
            String rawResetToken = RefreshTokenService.generateOpaqueToken();
            user.setResetPasswordToken(RefreshTokenService.sha256Hex(rawResetToken));
            user.setResetPasswordExpiresAt(LocalDateTime.now().plusHours(1));
            userRepository.save(user);
            emailService.sendPasswordReset(user, rawResetToken);
            log.info("Password reset requested for userId={}", user.getId());
        });
    }

    @Transactional
    public void resetPassword(ResetPasswordRequest request) {
        String tokenHash = RefreshTokenService.sha256Hex(request.getToken());
        User user = userRepository.findByResetPasswordToken(tokenHash)
                .orElseThrow(() -> new BusinessException("INVALID_TOKEN",
                        "Reset link is invalid or has already been used"));

        if (user.getResetPasswordExpiresAt() == null
                || user.getResetPasswordExpiresAt().isBefore(LocalDateTime.now())) {
            user.setResetPasswordToken(null);
            user.setResetPasswordExpiresAt(null);
            userRepository.save(user);
            throw new BusinessException("TOKEN_EXPIRED",
                    "Reset link has expired. Please request a new one.");
        }

        user.setPassword(passwordEncoder.encode(request.getNewPassword()));
        user.setResetPasswordToken(null);
        user.setResetPasswordExpiresAt(null);
        userRepository.save(user);
        refreshTokenService.revokeAllForUser(user);
        log.info("Password reset successful for userId={}", user.getId());
    }

}