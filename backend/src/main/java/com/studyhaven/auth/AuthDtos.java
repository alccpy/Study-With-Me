package com.studyhaven.auth;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.UUID;

public final class AuthDtos {
    private AuthDtos() {}

    public record RegisterRequest(
        @NotBlank @Email @Size(max = 254) String email,
        @NotBlank @Size(min = 3, max = 20) String username,
        @NotBlank @Size(max = 200) String password) {}
    public record LoginRequest(@NotBlank @Size(max = 254) String email, @NotBlank @Size(max = 200) String password) {}
    public record ForgotPasswordRequest(@NotBlank @Size(max = 254) String email) {}
    public record ResetPasswordRequest(@NotBlank @Size(max = 200) String token, @NotBlank @Size(max = 200) String password) {}
    public record VerifyEmailRequest(@NotBlank @Size(max = 200) String token) {}

    public record ResendRequest(@NotBlank @Size(max = 254) String email) {}
    /** Registering does not sign anyone in: the email address has to be verified first. */
    public record RegisterResponse(String email, boolean verificationRequired) {}
    public record AuthUser(UUID id, String email, String username, boolean emailVerified) {}
    public record AuthResponse(String accessToken, String tokenType, long expiresIn, AuthUser user) {}
}
