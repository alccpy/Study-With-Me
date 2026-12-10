package com.studyhaven.user;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity @Table(name = "user_profiles")
public class UserProfile {
    @Id @Column(name = "user_id") private UUID userId;
    @Column(nullable = false) private String username;
    @Column(name = "display_name", nullable = false) private String displayName;
    @Column(name = "avatar_id") private String avatarId;
    @Column(nullable = false) private int level = 1;
    @Column(nullable = false) private long xp;
    @Column(nullable = false) private long coins;
    @Column(name = "study_streak", nullable = false) private int studyStreak;
    @Column(name = "total_study_seconds", nullable = false) private long totalStudySeconds;
    @Column(name = "created_at", nullable = false, updatable = false) private Instant createdAt;
    @Column(name = "updated_at", nullable = false) private Instant updatedAt;

    protected UserProfile() {}
    public UserProfile(UUID userId, String username, String displayName) { this.userId = userId; this.username = username; this.displayName = displayName; }

    @PrePersist void onCreate() { createdAt = Instant.now(); updatedAt = createdAt; }
    @PreUpdate void onUpdate() { updatedAt = Instant.now(); }

    public UUID getUserId() { return userId; }
    public String getUsername() { return username; }
    public void setUsername(String v) { this.username = v; }
    public String getDisplayName() { return displayName; }
    public void setDisplayName(String v) { this.displayName = v; }
    public String getAvatarId() { return avatarId; }
    public void setAvatarId(String v) { this.avatarId = v; }
    public int getLevel() { return level; }
    public long getXp() { return xp; }
    public long getCoins() { return coins; }
    public int getStudyStreak() { return studyStreak; }
    public long getTotalStudySeconds() { return totalStudySeconds; }
    public void addStudySeconds(long s) { this.totalStudySeconds += s; }
    public Instant getCreatedAt() { return createdAt; }
}
