package com.studyhaven.auth;

import com.studyhaven.web.ApiException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.time.Duration;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {
    static final String COOKIE = "sh_refresh";
    private final AuthService auth;
    private final boolean secure;
    private final String sameSite;
    private final List<String> allowedOrigins;

    public AuthController(AuthService auth, @Value("${app.cookie.secure}") boolean secure, @Value("${app.cookie.same-site}") String sameSite,
                          @Value("${app.cors.allowed-origins}") List<String> allowedOrigins) {
        this.auth = auth; this.secure = secure; this.sameSite = sameSite; this.allowedOrigins = allowedOrigins;
    }

    @PostMapping("/register")
    public ResponseEntity<AuthDtos.RegisterResponse> register(@Valid @RequestBody AuthDtos.RegisterRequest req, HttpServletRequest http) {
        return ResponseEntity.status(HttpStatus.CREATED).body(auth.register(req, http.getRemoteAddr()));
    }

    @PostMapping("/login")
    public ResponseEntity<AuthDtos.AuthResponse> login(@Valid @RequestBody AuthDtos.LoginRequest req, HttpServletRequest http) {
        return withCookie(HttpStatus.OK, auth.login(req, http.getRemoteAddr()));
    }

    @PostMapping("/refresh")
    public ResponseEntity<AuthDtos.AuthResponse> refresh(HttpServletRequest http) {
        requireCookieGuards(http);
        return withCookie(HttpStatus.OK, auth.refresh(readCookie(http)));
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(HttpServletRequest http) {
        requireCookieGuards(http);
        auth.logout(readCookie(http));
        return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, cookie("", Duration.ZERO).toString()).build();
    }

    @PostMapping("/forgot-password")
    public ResponseEntity<Void> forgot(@Valid @RequestBody AuthDtos.ForgotPasswordRequest req, HttpServletRequest http) {
        auth.forgotPassword(req.email(), http.getRemoteAddr());
        return ResponseEntity.accepted().build();
    }

    @PostMapping("/recover")
    public AuthDtos.RecoveryCodeResponse recover(@Valid @RequestBody AuthDtos.RecoverRequest req, HttpServletRequest http) {
        return auth.recover(req, http.getRemoteAddr());
    }

    @PostMapping("/recovery-code")
    public AuthDtos.RecoveryCodeResponse newRecoveryCode(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody AuthDtos.NewRecoveryCodeRequest req) {
        return auth.regenerateRecoveryCode(java.util.UUID.fromString(jwt.getSubject()), req.password());
    }

    @PostMapping("/reset-password")
    public ResponseEntity<Void> reset(@Valid @RequestBody AuthDtos.ResetPasswordRequest req) {
        auth.resetPassword(req.token(), req.password());
        return ResponseEntity.noContent().build();
    }

    /** The cookie is sent automatically by browsers, so these two endpoints demand a header a cross-site form cannot set, and a known Origin. */
    private void requireCookieGuards(HttpServletRequest http) {
        if (http.getHeader("X-Requested-With") == null) throw ApiException.forbidden("Missing required header.");
        String origin = http.getHeader(HttpHeaders.ORIGIN);
        if (origin != null && !allowedOrigins.contains(origin)) throw ApiException.forbidden("Origin not allowed.");
    }

    private String readCookie(HttpServletRequest http) {
        if (http.getCookies() == null) return null;
        for (Cookie c : http.getCookies()) if (COOKIE.equals(c.getName())) return c.getValue();
        return null;
    }

    private ResponseCookie cookie(String value, Duration age) {
        return ResponseCookie.from(COOKIE, value).httpOnly(true).secure(secure).sameSite(sameSite).path("/api/v1/auth").maxAge(age).build();
    }

    private ResponseEntity<AuthDtos.AuthResponse> withCookie(HttpStatus status, AuthService.Session s) {
        return ResponseEntity.status(status).header(HttpHeaders.SET_COOKIE, cookie(s.refreshToken(), TokenService.REFRESH_LIFETIME).toString())
            .header(HttpHeaders.CACHE_CONTROL, "no-store").body(s.body());
    }
}
