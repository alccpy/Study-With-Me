package com.studyhaven.typing;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public final class TypingDtos {
    private TypingDtos() {}
    public record SubmitAttempt(
        @NotNull UUID clientAttemptId,
        @NotNull @Pattern(regexp = "time|word|accuracy|sentence|paragraph") String mode,
        @NotNull @Pattern(regexp = "beginner|intermediate|advanced|expert|programming") String difficulty,
        @Pattern(regexp = "cpp|java|python|javascript|sql|html-css") String language,
        @NotNull @Min(1) @Max(3600) Integer durationSeconds,
        @NotNull @DecimalMin("0") @DecimalMax("1000") BigDecimal rawWpm,
        @NotNull @DecimalMin("0") @DecimalMax("1000") BigDecimal netWpm,
        @NotNull @DecimalMin("0") @DecimalMax("100") BigDecimal accuracy,
        @NotNull @DecimalMin("0") @DecimalMax("10000") BigDecimal cpm,
        @NotNull @Min(0) @Max(100000) Integer correctCharacters,
        @NotNull @Min(0) @Max(100000) Integer incorrectCharacters,
        @NotNull @Min(0) @Max(100000) Integer errors,
        @DecimalMin("0") @DecimalMax("100") BigDecimal consistency,
        Instant completedAt) {}

    public record AttemptView(UUID id, UUID clientAttemptId, String mode, String difficulty, String language, int durationSeconds, BigDecimal rawWpm,
                              BigDecimal netWpm, BigDecimal accuracy, BigDecimal cpm, int correctCharacters, int incorrectCharacters, int errors,
                              BigDecimal consistency, Instant completedAt) {}
    public record SaveResult(AttemptView attempt, boolean created) {}
    public record CategoryStats(String mode, String difficulty, String language, long attempts, BigDecimal bestNetWpm, BigDecimal bestAccuracy, BigDecimal averageNetWpm) {}
}
