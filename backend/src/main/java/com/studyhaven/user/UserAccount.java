package com.studyhaven.user;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity @Table(name = "users")
public class UserAccount {
    public static final String ACTIVE = "ACTIVE";

    @Id private UUID id;
    @Column(nullable = false) private String email;
    @Column(name = "password_hash", nullable = false) private String passwordHash;
    @Column(name = "account_status", nullable = false) private String accountStatus = ACTIVE;
    @Column(name = "email_verified", nullable = false) private boolean emailVerified;
    @Column(name = "recovery_code_hash") private String recoveryCodeHash;
    @Column(name = "created_at", nullable = false, updatable = false) private Instant createdAt;
    @Column(name = "updated_at", nullable = false) private Instant updatedAt;

    protected UserAccount() {}
    public UserAccount(UUID id, String email, String passwordHash) { this.id = id; this.email = email; this.passwordHash = passwordHash; this.emailVerified = true; }

    @PrePersist void onCreate() { createdAt = Instant.now(); updatedAt = createdAt; }
    @PreUpdate void onUpdate() { updatedAt = Instant.now(); }

    public UUID getId() { return id; }
    public String getEmail() { return email; }
    public String getPasswordHash() { return passwordHash; }
    public void setPasswordHash(String h) { this.passwordHash = h; }
    public String getAccountStatus() { return accountStatus; }
    public boolean isEmailVerified() { return emailVerified; }
    public void setEmailVerified(boolean v) { this.emailVerified = v; }
    public String getRecoveryCodeHash() { return recoveryCodeHash; }
    public void setRecoveryCodeHash(String h) { this.recoveryCodeHash = h; }
    public Instant getCreatedAt() { return createdAt; }
    public boolean isActive() { return ACTIVE.equals(accountStatus); }
}
