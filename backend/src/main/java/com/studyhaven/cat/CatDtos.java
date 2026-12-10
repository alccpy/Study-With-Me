package com.studyhaven.cat;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.UUID;

public final class CatDtos {
    private CatDtos() {}

    public record Needs(
        @NotNull @DecimalMin("0") @DecimalMax("100") Double hunger,
        @NotNull @DecimalMin("0") @DecimalMax("100") Double thirst,
        @NotNull @DecimalMin("0") @DecimalMax("100") Double energy,
        @NotNull @DecimalMin("0") @DecimalMax("100") Double happiness,
        @NotNull @DecimalMin("0") @DecimalMax("100") Double playfulness) {}

    /** Where the cat is and what it is doing. Typed (never free-form JSON), so only these fields can be stored. */
    public record Position(
        @NotNull @DecimalMin("-100") @DecimalMax("100") Double x,
        @NotNull @DecimalMin("-100") @DecimalMax("100") Double y,
        @NotNull @DecimalMin("-100") @DecimalMax("100") Double z,
        @NotNull @DecimalMin("-10") @DecimalMax("10") Double heading,
        @Size(max = 40) String perchId,
        @NotNull @DecimalMin("0") @DecimalMax("100") Double foodAmount,
        @NotNull @DecimalMin("0") @DecimalMax("100") Double waterAmount) {}

    public record State(@NotNull @Valid Needs needs, @NotNull @Valid Position position, @NotNull Long savedAt, @Size(max = 20) String currentState) {}

    /** variantId is required; name is optional (kept as is when omitted); state is optional. */
    public record SaveCat(@NotNull Integer variantId, @Size(max = 40) String name, @Valid State state) {}

    public record CatView(UUID id, int variantId, String name, Needs needs, Position position, String currentState, Instant lastSimulatedAt, Instant updatedAt) {}
    public record CatStatus(UUID id, Needs needs, String currentState, Instant lastSimulatedAt) {}
}
