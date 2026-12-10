package com.studyhaven.auth;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Optional;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Random one-time tokens. Only SHA-256 hashes are stored, so a database leak does not expose usable tokens. */
@Service
public class TokenService {
    public static final String VERIFY_EMAIL = "VERIFY_EMAIL";
    public static final String RESET_PASSWORD = "RESET_PASSWORD";
    public static final Duration REFRESH_LIFETIME = Duration.ofDays(30);
    static final Duration GRACE = Duration.ofSeconds(10);
    private static final SecureRandom RANDOM = new SecureRandom();

    public record Rotation(String rawToken, UUID userId) {}
    public enum Failure { INVALID, REUSED_RECENTLY }
    public record RotationResult(Rotation rotation, Failure failure) {}

    private final RefreshTokenRepository refresh;
    private final EmailTokenRepository email;
    private final Clock clock;

    public TokenService(RefreshTokenRepository refresh, EmailTokenRepository email, Clock clock) {
        this.refresh = refresh; this.email = email; this.clock = clock;
    }

    static String newRaw() { byte[] b = new byte[32]; RANDOM.nextBytes(b); return Base64.getUrlEncoder().withoutPadding().encodeToString(b); }

    static String hash(String raw) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(raw.getBytes(StandardCharsets.UTF_8))); }
        catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }

    @Transactional
    public String startSession(UUID userId) { return issue(userId, UUID.randomUUID()); }

    private String issue(UUID userId, UUID family) {
        Instant now = clock.instant();
        String raw = newRaw();
        refresh.save(new RefreshToken(userId, hash(raw), family, now.plus(REFRESH_LIFETIME), now));
        return raw;
    }

    /**
     * Swaps a refresh token for a new one. Presenting an already-used token after the grace window is treated as theft:
     * the whole family is revoked. Inside the window (two tabs refreshing together) the call just fails without revoking.
     */
    @Transactional
    public RotationResult rotate(String raw) {
        Instant now = clock.instant();
        Optional<RefreshToken> found = refresh.findByTokenHash(hash(raw));
        if (found.isEmpty()) return new RotationResult(null, Failure.INVALID);
        RefreshToken t = found.get();
        if (t.getRevokedAt() != null) {
            if (now.isBefore(t.getRevokedAt().plus(GRACE))) return new RotationResult(null, Failure.REUSED_RECENTLY);
            refresh.findByFamilyId(t.getFamilyId()).forEach(x -> x.revoke(now));
            return new RotationResult(null, Failure.INVALID);
        }
        if (!t.getExpiresAt().isAfter(now)) return new RotationResult(null, Failure.INVALID);
        t.revoke(now);
        return new RotationResult(new Rotation(issue(t.getUserId(), t.getFamilyId()), t.getUserId()), null);
    }

    @Transactional
    public void revoke(String raw) {
        Instant now = clock.instant();
        refresh.findByTokenHash(hash(raw)).ifPresent(t -> refresh.findByFamilyId(t.getFamilyId()).forEach(x -> x.revoke(now)));
    }

    @Transactional
    public void revokeAll(UUID userId) {
        Instant now = clock.instant();
        refresh.findByUserIdAndRevokedAtIsNull(userId).forEach(x -> x.revoke(now));
    }

    @Transactional
    public String createEmailToken(UUID userId, String purpose, Duration ttl) {
        Instant now = clock.instant();
        String raw = newRaw();
        email.save(new EmailToken(userId, purpose, hash(raw), now.plus(ttl), now));
        return raw;
    }

    /** Marks the token used and returns its user, or empty if it is unknown, expired or already used. */
    @Transactional
    public Optional<UUID> consumeEmailToken(String raw, String purpose) {
        Instant now = clock.instant();
        return email.findByTokenHashAndPurpose(hash(raw), purpose)
            .filter(t -> t.getUsedAt() == null && t.getExpiresAt().isAfter(now))
            .map(t -> { t.markUsed(now); return t.getUserId(); });
    }

    @Scheduled(fixedDelay = 6 * 60 * 60 * 1000L, initialDelay = 60_000L)
    @Transactional
    public void purgeExpired() {
        Instant cutoff = clock.instant().minus(Duration.ofDays(1));
        refresh.deleteExpired(cutoff);
        email.deleteExpired(cutoff);
    }
}
