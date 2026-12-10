package com.studyhaven.user;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity @Table(name = "user_settings")
public class UserSettings {
    @Id @Column(name = "user_id") private UUID userId;
    @Column(nullable = false) private String theme = "system";
    @Column(name = "master_volume", nullable = false) private float masterVolume = 0.7f;
    @Column(name = "music_volume", nullable = false) private float musicVolume = 0.6f;
    @Column(name = "sound_volume", nullable = false) private float soundVolume = 0.6f;
    @Column(name = "timer_focus_min", nullable = false) private int timerFocusMin = 25;
    @Column(name = "timer_short_min", nullable = false) private int timerShortMin = 5;
    @Column(name = "timer_long_min", nullable = false) private int timerLongMin = 15;
    @Column(name = "timer_sessions", nullable = false) private int timerSessions = 8;
    @Column(name = "timer_short_every", nullable = false) private int timerShortEvery = 1;
    @Column(name = "timer_long_every", nullable = false) private int timerLongEvery = 4;
    @Column(name = "reduced_motion", nullable = false) private boolean reducedMotion;
    @Column(nullable = false) private String timezone = "UTC";
    @Column(name = "updated_at", nullable = false) private Instant updatedAt;

    protected UserSettings() {}
    public UserSettings(UUID userId) { this.userId = userId; }

    @PrePersist @PreUpdate void touch() { updatedAt = Instant.now(); }

    public UUID getUserId() { return userId; }
    public String getTheme() { return theme; }
    public void setTheme(String v) { theme = v; }
    public float getMasterVolume() { return masterVolume; }
    public void setMasterVolume(float v) { masterVolume = v; }
    public float getMusicVolume() { return musicVolume; }
    public void setMusicVolume(float v) { musicVolume = v; }
    public float getSoundVolume() { return soundVolume; }
    public void setSoundVolume(float v) { soundVolume = v; }
    public int getTimerFocusMin() { return timerFocusMin; }
    public void setTimerFocusMin(int v) { timerFocusMin = v; }
    public int getTimerShortMin() { return timerShortMin; }
    public void setTimerShortMin(int v) { timerShortMin = v; }
    public int getTimerLongMin() { return timerLongMin; }
    public void setTimerLongMin(int v) { timerLongMin = v; }
    public int getTimerSessions() { return timerSessions; }
    public void setTimerSessions(int v) { timerSessions = v; }
    public int getTimerShortEvery() { return timerShortEvery; }
    public void setTimerShortEvery(int v) { timerShortEvery = v; }
    public int getTimerLongEvery() { return timerLongEvery; }
    public void setTimerLongEvery(int v) { timerLongEvery = v; }
    public boolean isReducedMotion() { return reducedMotion; }
    public void setReducedMotion(boolean v) { reducedMotion = v; }
    public String getTimezone() { return timezone; }
    public void setTimezone(String v) { timezone = v; }
}
