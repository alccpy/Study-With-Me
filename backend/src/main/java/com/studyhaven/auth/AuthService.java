package com.studyhaven.auth;

import com.studyhaven.mail.EmailSender;
import com.studyhaven.security.JwtService;
import com.studyhaven.security.PasswordPolicy;
import com.studyhaven.security.SlidingWindowLimiter;
import com.studyhaven.user.UserAccount;
import com.studyhaven.user.AccountRepository;
import com.studyhaven.user.ProfileRepository;
import com.studyhaven.user.SettingsRepository;
import com.studyhaven.user.UserProfile;
import com.studyhaven.user.UserSettings;
import com.studyhaven.web.ApiException;
import java.time.Clock;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {
    public static final Pattern USERNAME = Pattern.compile("[A-Za-z0-9_]{3,20}");

    /** A session handed back to the controller: the access token for the body, the refresh token for the cookie. */
    public record Session(AuthDtos.AuthResponse body, String refreshToken) {}

    private final AccountRepository accounts;
    private final ProfileRepository profiles;
    private final SettingsRepository settings;
    private final PasswordEncoder encoder;
    private final JwtService jwt;
    private final TokenService tokens;
    private final EmailSender mail;
    private final String baseUrl;
    private final String dummyHash;

    private final SlidingWindowLimiter loginByIpEmail, loginByEmail, registerByIp, forgotByIp, recoverByIp, recoverByUser;
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final String CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // no 0/O/1/I, so it can be copied by eye

    public AuthService(AccountRepository accounts, ProfileRepository profiles, SettingsRepository settings,
                       PasswordEncoder encoder, JwtService jwt, TokenService tokens, EmailSender mail, Clock clock,
                       @Value("${app.base-url}") String baseUrl) {
        this.accounts = accounts; this.profiles = profiles; this.settings = settings; this.encoder = encoder; this.jwt = jwt; this.tokens = tokens; this.mail = mail;
        this.baseUrl = baseUrl.replaceAll("/+$", "");
        this.dummyHash = encoder.encode("not-a-real-password-1");
        this.loginByIpEmail = new SlidingWindowLimiter(5, Duration.ofMinutes(15), clock);
        this.loginByEmail = new SlidingWindowLimiter(20, Duration.ofMinutes(15), clock);
        this.registerByIp = new SlidingWindowLimiter(10, Duration.ofHours(1), clock);
        this.forgotByIp = new SlidingWindowLimiter(5, Duration.ofHours(1), clock);
        this.recoverByIp = new SlidingWindowLimiter(10, Duration.ofMinutes(15), clock);
        this.recoverByUser = new SlidingWindowLimiter(5, Duration.ofMinutes(15), clock);
    }

    static String normalize(String email) { return email.trim().toLowerCase(Locale.ROOT); }

    private Session session(UserAccount a, String username) {
        String access = jwt.issue(a.getId());
        String refresh = tokens.startSession(a.getId());
        return new Session(new AuthDtos.AuthResponse(access, "Bearer", jwt.lifetimeSeconds(), new AuthDtos.AuthUser(a.getId(), a.getEmail(), username, a.isEmailVerified())), refresh);
    }

    @Transactional
    public AuthDtos.RegisterResponse register(AuthDtos.RegisterRequest req, String ip) {
        if (!registerByIp.tryAcquire(ip)) throw ApiException.tooMany(registerByIp.retryAfterSeconds(ip));
        String email = normalize(req.email());
        String username = req.username().trim();
        if (!USERNAME.matcher(username).matches()) throw ApiException.badRequest("username", "Use 3-20 letters, numbers or underscores.");
        PasswordPolicy.violation(req.password()).ifPresent(m -> { throw ApiException.badRequest("password", m); });
        if (accounts.existsByEmail(email)) throw ApiException.conflict("EMAIL_TAKEN", "An account with this email already exists.");
        if (profiles.existsByUsernameIgnoreCase(username)) throw ApiException.conflict("USERNAME_TAKEN", "This username is taken.");
        UserAccount account = new UserAccount(UUID.randomUUID(), email, encoder.encode(req.password()));
        String recoveryCode = newRecoveryCode(account);
        try {
            accounts.saveAndFlush(account);
            profiles.save(new UserProfile(account.getId(), username, username));
            settings.save(new UserSettings(account.getId()));
            profiles.flush();
        } catch (DataIntegrityViolationException e) {
            throw ApiException.conflict("CONFLICT", "That email or username is already in use.");
        }
        return new AuthDtos.RegisterResponse(account.getEmail(), recoveryCode);
    }

    @Transactional
    public Session login(AuthDtos.LoginRequest req, String ip) {
        String email = normalize(req.email());
        String k1 = ip + "|" + email;
        if (loginByIpEmail.blocked(k1)) throw ApiException.tooMany(loginByIpEmail.retryAfterSeconds(k1));
        if (loginByEmail.blocked(email)) throw ApiException.tooMany(loginByEmail.retryAfterSeconds(email));
        Optional<UserAccount> found = accounts.findByEmail(email);
        // Always run one BCrypt comparison so unknown emails take as long as wrong passwords.
        boolean ok = encoder.matches(req.password(), found.map(UserAccount::getPasswordHash).orElse(dummyHash)) && found.isPresent() && found.get().isActive();
        if (!ok) {
            loginByIpEmail.record(k1); loginByEmail.record(email);
            throw ApiException.unauthorized("Incorrect email or password.");
        }
        loginByIpEmail.clear(k1);
        UserAccount a = found.get();
        return session(a, profiles.findById(a.getId()).map(UserProfile::getUsername).orElse(""));
    }

    /** Deliberately not transactional: TokenService.rotate must commit its revocations even when this method then throws 401. */
    public Session refresh(String rawRefresh) {
        if (rawRefresh == null || rawRefresh.isBlank()) throw ApiException.unauthorized("Please sign in again.");
        TokenService.RotationResult r = tokens.rotate(rawRefresh);
        if (r.rotation() == null) throw ApiException.unauthorized("Please sign in again.");
        UserAccount a = accounts.findById(r.rotation().userId()).filter(UserAccount::isActive).orElseThrow(() -> ApiException.unauthorized("Please sign in again."));
        String access = jwt.issue(a.getId());
        String username = profiles.findById(a.getId()).map(UserProfile::getUsername).orElse("");
        return new Session(new AuthDtos.AuthResponse(access, "Bearer", jwt.lifetimeSeconds(), new AuthDtos.AuthUser(a.getId(), a.getEmail(), username, a.isEmailVerified())), r.rotation().rawToken());
    }

    public void logout(String rawRefresh) { if (rawRefresh != null && !rawRefresh.isBlank()) tokens.revoke(rawRefresh); }

    @Transactional
    public void forgotPassword(String emailRaw, String ip) {
        if (!forgotByIp.tryAcquire(ip)) throw ApiException.tooMany(forgotByIp.retryAfterSeconds(ip));
        // Same visible result whether or not the account exists, so the endpoint cannot be used to find registered emails.
        accounts.findByEmail(normalize(emailRaw)).filter(UserAccount::isActive).ifPresent(a -> {
            String t = tokens.createEmailToken(a.getId(), TokenService.RESET_PASSWORD, Duration.ofHours(1));
            mail.sendPasswordReset(a.getEmail(), baseUrl + "/reset-password?token=" + t);
        });
    }

    @Transactional
    public void resetPassword(String token, String newPassword) {
        PasswordPolicy.violation(newPassword).ifPresent(m -> { throw ApiException.badRequest("password", m); });
        UUID userId = tokens.consumeEmailToken(token, TokenService.RESET_PASSWORD).orElseThrow(() -> ApiException.badRequest("token", "This link is invalid or has expired."));
        UserAccount a = accounts.findById(userId).orElseThrow(() -> ApiException.badRequest("token", "This link is invalid or has expired."));
        a.setPasswordHash(encoder.encode(newPassword));
        tokens.revokeAll(userId);
    }

    /** 16 random characters shown as XXXX-XXXX-XXXX-XXXX (80 bits). Only a BCrypt hash is kept; the readable code is returned once. */
    private String newRecoveryCode(UserAccount a) {
        StringBuilder raw = new StringBuilder();
        for (int i = 0; i < 16; i++) raw.append(CODE_ALPHABET.charAt(RANDOM.nextInt(CODE_ALPHABET.length())));
        a.setRecoveryCodeHash(encoder.encode(raw.toString()));
        return raw.substring(0, 4) + "-" + raw.substring(4, 8) + "-" + raw.substring(8, 12) + "-" + raw.substring(12);
    }

    private static String normalizeCode(String s) { return s.toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]", ""); }

    /** For people with no email: username + recovery code sets a new password. The code works once; a fresh one is returned. Guessing is rate limited per address and per username. */
    @Transactional
    public AuthDtos.RecoveryCodeResponse recover(AuthDtos.RecoverRequest req, String ip) {
        String name = req.username().trim().toLowerCase(Locale.ROOT);
        if (recoverByIp.blocked(ip)) throw ApiException.tooMany(recoverByIp.retryAfterSeconds(ip));
        if (recoverByUser.blocked(name)) throw ApiException.tooMany(recoverByUser.retryAfterSeconds(name));
        PasswordPolicy.violation(req.password()).ifPresent(m -> { throw ApiException.badRequest("password", m); });
        Optional<UserAccount> found = profiles.findByUsernameIgnoreCase(req.username().trim()).flatMap(p -> accounts.findById(p.getUserId())).filter(UserAccount::isActive);
        String hash = found.map(UserAccount::getRecoveryCodeHash).orElse(dummyHash);
        // one BCrypt comparison in every case, so unknown names and accounts without a code take as long as a wrong code
        boolean ok = encoder.matches(normalizeCode(req.code()), hash == null ? dummyHash : hash) && found.isPresent() && found.get().getRecoveryCodeHash() != null;
        if (!ok) {
            recoverByIp.record(ip); recoverByUser.record(name);
            throw new ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "RECOVERY_FAILED", "The username or recovery code is not correct.");
        }
        UserAccount a = found.get();
        recoverByUser.clear(name);
        a.setPasswordHash(encoder.encode(req.password()));
        String fresh = newRecoveryCode(a);
        tokens.revokeAll(a.getId());
        return new AuthDtos.RecoveryCodeResponse(fresh);
    }

    /** Signed-in people (including accounts made before codes existed) can make a new code; it replaces the old one. Needs the current password. */
    @Transactional
    public AuthDtos.RecoveryCodeResponse regenerateRecoveryCode(UUID userId, String password) {
        String key = "u:" + userId;
        if (recoverByUser.blocked(key)) throw ApiException.tooMany(recoverByUser.retryAfterSeconds(key));
        UserAccount a = accounts.findById(userId).orElseThrow(() -> ApiException.unauthorized("Please sign in again."));
        if (!encoder.matches(password, a.getPasswordHash())) { recoverByUser.record(key); throw ApiException.badRequest("password", "That is not your current password."); }
        recoverByUser.clear(key);
        return new AuthDtos.RecoveryCodeResponse(newRecoveryCode(a));
    }
}
