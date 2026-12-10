package com.studyhaven.auth;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity @Table(name = "email_tokens")
public class EmailToken {
    @Id private UUID id;
    @Column(name = "user_id", nullable = false) private UUID userId;
    @Column(nullable = false) private String purpose;
    @Column(name = "token_hash", nullable = false) private String tokenHash;
    @Column(name = "expires_at", nullable = false) private Instant expiresAt;
    @Column(name = "used_at") private Instant usedAt;
    @Column(name = "created_at", nullable = false) private Instant createdAt;

    protected EmailToken() {}
    public EmailToken(UUID userId, String purpose, String tokenHash, Instant expiresAt, Instant now) {
        this.id = UUID.randomUUID(); this.userId = userId; this.purpose = purpose; this.tokenHash = tokenHash; this.expiresAt = expiresAt; this.createdAt = now;
    }
    public UUID getUserId() { return userId; }
    public Instant getExpiresAt() { return expiresAt; }
    public Instant getUsedAt() { return usedAt; }
    public void markUsed(Instant at) { usedAt = at; }
}
