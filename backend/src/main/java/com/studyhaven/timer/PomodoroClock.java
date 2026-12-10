package com.studyhaven.timer;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * The Pomodoro rules, on the server's clock. Pure and immutable: every operation returns a new state, so it is easy to test.
 * The rules mirror the personal timer in the front end: a focus phase, then a long break after every longEvery focus sessions,
 * otherwise a short break after every shortEvery, until the total number of focus sessions is done.
 */
public final class PomodoroClock {
    private PomodoroClock() {}

    public record Config(int focusMin, int shortMin, int longMin, int sessions, int shortEvery, int longEvery) {
        public static final Config DEFAULT = new Config(25, 5, 15, 8, 1, 4);
        private static boolean mins(int v) { return v >= 1 && v <= 600; }
        private static boolean count(int v) { return v >= 1 && v <= 99; }
        public boolean valid() { return mins(focusMin) && mins(shortMin) && mins(longMin) && count(sessions) && count(shortEvery) && count(longEvery); }
        public long phaseMs(String phase) { return 60_000L * switch (phase) { case "focus" -> focusMin; case "short" -> shortMin; default -> longMin; }; }
        /** The phase that follows the done-th focus session, or "end" when the run is finished. */
        public String afterFocus(int done) { return done >= sessions ? "end" : done % longEvery == 0 ? "long" : done % shortEvery == 0 ? "short" : "focus"; }
    }

    public record State(Config cfg, String phase, String status, int focusDone, long elapsedBeforeMs, Instant runStartedAt, Instant phaseStartedAt) {
        public long durationMs() { return cfg.phaseMs(phase); }
        public Instant endsAt() { return runStartedAt == null ? null : runStartedAt.plusMillis(durationMs() - elapsedBeforeMs); }
        public boolean running() { return "running".equals(status); }
    }
    /** A phase that has finished on its own. */
    public record Ended(String phase, Instant startedAt, Instant endedAt, long durationMs) {}
    public record Settled(State state, List<Ended> ended) {}

    public static State idle(Config cfg) { return new State(cfg, "focus", "idle", 0, 0, null, null); }
    public static State start(Config cfg, Instant now) { return new State(cfg, "focus", "running", 0, 0, now, now); }

    /** Moves the timer forward to `now`, finishing any phases whose time is up. */
    public static Settled settle(State s, Instant now) {
        List<Ended> ended = new ArrayList<>();
        for (int guard = 0; s.running() && !now.isBefore(s.endsAt()) && guard < 1000; guard++) {
            Instant endAt = s.endsAt();
            ended.add(new Ended(s.phase(), s.phaseStartedAt(), endAt, s.durationMs()));
            int done = s.focusDone() + ("focus".equals(s.phase()) ? 1 : 0);
            String next = "focus".equals(s.phase()) ? s.cfg().afterFocus(done) : "focus";
            if (next.equals("end")) s = new State(s.cfg(), s.phase(), "completed", done, s.durationMs(), null, s.phaseStartedAt());
            else s = new State(s.cfg(), next, "running", done, 0, endAt, endAt);
        }
        return new Settled(s, ended);
    }

    public static State pause(State s, Instant now) { return new State(s.cfg(), s.phase(), "paused", s.focusDone(), s.elapsedBeforeMs() + (now.toEpochMilli() - s.runStartedAt().toEpochMilli()), null, s.phaseStartedAt()); }
    public static State resume(State s, Instant now) { return new State(s.cfg(), s.phase(), "running", s.focusDone(), s.elapsedBeforeMs(), now, s.phaseStartedAt()); }
}
