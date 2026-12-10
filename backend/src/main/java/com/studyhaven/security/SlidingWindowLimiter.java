package com.studyhaven.security;

import java.time.Clock;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Counts events per key inside a sliding time window. In memory, so it protects one server instance;
 * a shared store (for example Redis) is needed before running several instances.
 */
public class SlidingWindowLimiter {
    private final int max;
    private final Duration window;
    private final Clock clock;
    private final ConcurrentHashMap<String, Deque<Long>> events = new ConcurrentHashMap<>();
    private int calls;

    public SlidingWindowLimiter(int max, Duration window, Clock clock) { this.max = max; this.window = window; this.clock = clock; }

    private void prune(Deque<Long> q, long now) {
        long cutoff = now - window.toMillis();
        while (!q.isEmpty() && q.peekFirst() <= cutoff) q.pollFirst();
    }

    /** True when the key has used up its allowance inside the window. */
    public boolean blocked(String key) {
        long now = clock.millis();
        Deque<Long> q = events.get(key);
        if (q == null) return false;
        synchronized (q) { prune(q, now); return q.size() >= max; }
    }

    /** Counts one event for the key. */
    public void record(String key) {
        long now = clock.millis();
        Deque<Long> q = events.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (q) { prune(q, now); q.addLast(now); }
        if (++calls % 1000 == 0) purge(now);
    }

    /** Counts one event if allowed; returns false (and counts nothing) when the key is blocked. */
    public boolean tryAcquire(String key) {
        if (blocked(key)) return false;
        record(key);
        return true;
    }

    public void clear(String key) { events.remove(key); }

    /** Seconds until the oldest event leaves the window (at least 1). */
    public long retryAfterSeconds(String key) {
        Deque<Long> q = events.get(key);
        if (q == null) return 1;
        synchronized (q) {
            Long oldest = q.peekFirst();
            if (oldest == null) return 1;
            return Math.max(1, (oldest + window.toMillis() - clock.millis() + 999) / 1000);
        }
    }

    private void purge(long now) {
        events.entrySet().removeIf(e -> { synchronized (e.getValue()) { prune(e.getValue(), now); return e.getValue().isEmpty(); } });
    }
}
