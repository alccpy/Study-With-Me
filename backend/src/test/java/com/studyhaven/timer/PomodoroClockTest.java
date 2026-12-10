package com.studyhaven.timer;

import static org.junit.jupiter.api.Assertions.*;

import com.studyhaven.timer.PomodoroClock.*;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;

class PomodoroClockTest {
    static final Instant T0 = Instant.parse("2026-12-10T09:00:00Z");
    static Instant at(long minutes) { return T0.plus(Duration.ofMinutes(minutes)); }

    @Test void defaultsMatchThePersonalTimer() {
        Config c = Config.DEFAULT;
        assertEquals(new Config(25, 5, 15, 8, 1, 4), c);
        assertEquals("short", c.afterFocus(1)); assertEquals("short", c.afterFocus(3));
        assertEquals("long", c.afterFocus(4));      // the long break wins when both apply
        assertEquals("long", c.afterFocus(4)); assertEquals("short", c.afterFocus(5)); assertEquals("long", c.afterFocus(8 - 4)); assertEquals("end", c.afterFocus(8));
    }

    @Test void validation() {
        assertTrue(Config.DEFAULT.valid());
        assertFalse(new Config(0, 5, 15, 8, 1, 4).valid()); assertFalse(new Config(25, 601, 15, 8, 1, 4).valid()); assertFalse(new Config(25, 5, 15, 100, 1, 4).valid());
        assertFalse(new Config(25, 5, 15, 8, 0, 4).valid());
    }

    @Test void nothingHappensBeforeThePhaseEnds() {
        State s = PomodoroClock.start(Config.DEFAULT, T0);
        Settled r = PomodoroClock.settle(s, at(24));
        assertTrue(r.ended().isEmpty()); assertEquals("focus", r.state().phase());
        assertEquals(at(25), s.endsAt());
    }

    @Test void focusThenShortBreakThenFocus() {
        Settled r = PomodoroClock.settle(PomodoroClock.start(Config.DEFAULT, T0), at(26));
        assertEquals(1, r.ended().size());
        assertEquals("focus", r.ended().get(0).phase()); assertEquals(at(25), r.ended().get(0).endedAt());
        assertEquals("short", r.state().phase()); assertEquals(1, r.state().focusDone()); assertEquals(at(25), r.state().runStartedAt());
        Settled r2 = PomodoroClock.settle(r.state(), at(31));   // the 5-minute break ends at 30
        assertEquals("focus", r2.state().phase()); assertEquals(at(30), r2.state().runStartedAt());
    }

    @Test void aLongGapFinishesSeveralPhasesAndTheWholeRun() {
        Config c = new Config(10, 2, 5, 2, 1, 2);   // focus, short, focus, then the run ends (no break after the last)
        Settled r = PomodoroClock.settle(PomodoroClock.start(c, T0), at(500));
        assertEquals(List.of("focus", "short", "focus"), r.ended().stream().map(Ended::phase).toList());
        assertEquals("completed", r.state().status()); assertEquals(2, r.state().focusDone()); assertNull(r.state().runStartedAt());
        assertEquals(at(22), r.ended().get(2).endedAt());
        // a finished timer stays finished
        assertTrue(PomodoroClock.settle(r.state(), at(900)).ended().isEmpty());
    }

    @Test void longBreakAfterEveryFourthFocus() {
        Config c = new Config(1, 1, 3, 5, 1, 4);
        Settled r = PomodoroClock.settle(PomodoroClock.start(c, T0), at(7));   // f1 s1 f2 s1 f3 s1 f4 -> long
        assertEquals("long", r.state().phase()); assertEquals(4, r.state().focusDone());
    }

    @Test void pausingStopsTheClock() {
        State s = PomodoroClock.start(Config.DEFAULT, T0);
        State p = PomodoroClock.pause(s, at(10));
        assertEquals("paused", p.status()); assertEquals(10 * 60_000L, p.elapsedBeforeMs()); assertNull(p.runStartedAt());
        assertTrue(PomodoroClock.settle(p, at(600)).ended().isEmpty());   // paused for hours: nothing ends
        State r = PomodoroClock.resume(p, at(40));
        assertEquals(at(55), r.endsAt());                                    // 15 minutes were left
        assertEquals(1, PomodoroClock.settle(r, at(56)).ended().size());
    }
}
