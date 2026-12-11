package com.studyhaven.character;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

/**
 * How a person's character looks. Every field is a choice from a fixed list kept in the game (the number is the position in that list),
 * so the server only has to check that every choice is there and in range. The ranges here must match frontend/src/features/character/look.ts.
 */
public record Look(
    @NotNull @Min(0) @Max(1) Integer body,          // 0 female, 1 male
    @NotNull @Min(0) @Max(7) Integer skin,
    @NotNull @Min(0) @Max(7) Integer hairStyle,
    @NotNull @Min(0) @Max(9) Integer hairColor,
    @NotNull @Min(0) @Max(4) Integer topStyle,
    @NotNull @Min(0) @Max(11) Integer topColor,
    @NotNull @Min(0) @Max(3) Integer bottomStyle,
    @NotNull @Min(0) @Max(11) Integer bottomColor,
    @NotNull @Min(0) @Max(2) Integer shoeStyle,
    @NotNull @Min(0) @Max(9) Integer shoeColor,
    @NotNull @Min(0) @Max(8) Integer hatStyle,      // 0 = no hat
    @NotNull @Min(0) @Max(9) Integer hatColor) {}
