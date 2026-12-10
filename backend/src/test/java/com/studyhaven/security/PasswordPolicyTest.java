package com.studyhaven.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class PasswordPolicyTest {
    @Test void acceptsLetterAndDigit() { assertTrue(PasswordPolicy.violation("abcdefg1").isEmpty()); }
    @Test void rejectsShort() { assertTrue(PasswordPolicy.violation("abc12").isPresent()); }
    @Test void rejectsNoDigit() { assertTrue(PasswordPolicy.violation("abcdefghi").isPresent()); }
    @Test void rejectsNoLetter() { assertTrue(PasswordPolicy.violation("12345678").isPresent()); }
    @Test void rejectsOver72Bytes() { assertTrue(PasswordPolicy.violation("a1".repeat(40)).isPresent()); }
    @Test void rejectsNull() { assertEquals(true, PasswordPolicy.violation(null).isPresent()); }
}
