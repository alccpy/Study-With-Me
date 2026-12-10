package com.studyhaven.security;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

class SlidingWindowLimiterTest {
    static class MutableClock extends Clock {
        Instant now = Instant.parse("2026-01-01T00:00:00Z");
        public java.time.ZoneId getZone() { return ZoneOffset.UTC; }
        public Clock withZone(java.time.ZoneId z) { return this; }
        public Instant instant() { return now; }
    }

    @Test void blocksAfterMaxAndRecoversAfterWindow() {
        MutableClock c = new MutableClock();
        SlidingWindowLimiter l = new SlidingWindowLimiter(3, Duration.ofMinutes(10), c);
        for (int i = 0; i < 3; i++) { assertFalse(l.blocked("k")); l.record("k"); }
        assertTrue(l.blocked("k"));
        assertFalse(l.blocked("other"));
        c.now = c.now.plus(Duration.ofMinutes(11));
        assertFalse(l.blocked("k"));
    }

    @Test void clearResets() {
        SlidingWindowLimiter l = new SlidingWindowLimiter(1, Duration.ofMinutes(10), new MutableClock());
        l.record("k"); assertTrue(l.blocked("k")); l.clear("k"); assertFalse(l.blocked("k"));
    }

    @Test void tryAcquireCountsAttempts() {
        SlidingWindowLimiter l = new SlidingWindowLimiter(2, Duration.ofMinutes(10), new MutableClock());
        assertTrue(l.tryAcquire("k")); assertTrue(l.tryAcquire("k")); assertFalse(l.tryAcquire("k"));
    }
}
