package com.studyhaven.security;

import java.nio.charset.StandardCharsets;
import java.util.Optional;

/** Password rules chosen by the product owner: at least 8 characters, with a letter and a number. */
public final class PasswordPolicy {
    public static final int MIN_LENGTH = 8;
    /** bcrypt only reads the first 72 bytes, so longer passwords are refused rather than silently truncated. */
    public static final int MAX_BYTES = 72;

    private PasswordPolicy() {}

    /** @return an explanation of the first rule that fails, or empty when the password is acceptable */
    public static Optional<String> violation(String password) {
        if (password == null || password.codePointCount(0, password.length()) < MIN_LENGTH) return Optional.of("Use at least " + MIN_LENGTH + " characters.");
        if (password.getBytes(StandardCharsets.UTF_8).length > MAX_BYTES) return Optional.of("Use at most " + MAX_BYTES + " bytes (about 72 characters).");
        if (password.codePoints().noneMatch(Character::isLetter)) return Optional.of("Include at least one letter.");
        if (password.codePoints().noneMatch(Character::isDigit)) return Optional.of("Include at least one number.");
        return Optional.empty();
    }
}
