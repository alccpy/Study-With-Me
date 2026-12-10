package com.studyhaven.sound;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class SoundDtos {
    private SoundDtos() {}

    public record Item(@NotNull String soundType, @NotNull @DecimalMin("0") @DecimalMax("1") Double volume, @NotNull Boolean enabled, @NotNull @Min(0) @Max(5) Integer intensity) {}
    /** id is optional: a client-chosen UUID makes a retried request safe. */
    public record CreatePreset(UUID id, @NotNull @Size(max = 40) String name, @NotNull @Size(min = 1, max = 8) List<@Valid @NotNull Item> items) {}
    public record PresetView(UUID id, String name, List<Item> items, Instant createdAt) {}
    public record CreateResult(PresetView preset, boolean created) {}
}
