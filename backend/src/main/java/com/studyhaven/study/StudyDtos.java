package com.studyhaven.study;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.time.Instant;
import java.util.UUID;

public final class StudyDtos {
    private StudyDtos() {}
    public record RecordSession(@NotNull @Pattern(regexp = "focus|short_break|long_break|countdown|stopwatch") String sessionType,
                                @NotNull Instant startedAt, @NotNull Instant endedAt,
                                @NotNull @Min(0) @Max(86400) Integer durationSeconds, @NotNull Boolean completed) {}
    public record SessionView(UUID id, String sessionType, Instant startedAt, Instant endedAt, int durationSeconds, boolean completed) {}
    public record SaveResult(SessionView session, boolean created) {}
}
