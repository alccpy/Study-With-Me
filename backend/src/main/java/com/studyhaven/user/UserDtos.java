package com.studyhaven.user;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.UUID;

public final class UserDtos {
    private UserDtos() {}

    public record Me(UUID id, String email, boolean emailVerified, String username, String displayName, String avatarId,
                     int level, long xp, long coins, int studyStreak, long totalStudySeconds) {}
    public record PublicProfile(UUID id, String username, String displayName, String avatarId, int level, int studyStreak) {}
    /** Every field is optional; only the ones present are changed. */
    public record UpdateMe(@Size(min = 3, max = 20) String username, @Size(min = 1, max = 60) String displayName,
                           @Size(max = 60) @Pattern(regexp = "[A-Za-z0-9_-]*") String avatarId) {}

    public record SettingsView(String theme, float masterVolume, float musicVolume, float soundVolume, int timerFocusMin, int timerShortMin,
                               int timerLongMin, int timerSessions, int timerShortEvery, int timerLongEvery, boolean reducedMotion, String timezone) {}
    public record UpdateSettings(
        @Pattern(regexp = "system|light|dark") String theme,
        @DecimalMin("0") @DecimalMax("1") Float masterVolume,
        @DecimalMin("0") @DecimalMax("1") Float musicVolume,
        @DecimalMin("0") @DecimalMax("1") Float soundVolume,
        @Min(1) @Max(600) Integer timerFocusMin, @Min(1) @Max(600) Integer timerShortMin, @Min(1) @Max(600) Integer timerLongMin,
        @Min(1) @Max(99) Integer timerSessions, @Min(1) @Max(99) Integer timerShortEvery, @Min(1) @Max(99) Integer timerLongEvery,
        Boolean reducedMotion, @Size(max = 64) String timezone) {}
}
