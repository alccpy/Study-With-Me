package com.studyhaven.timer;

import com.studyhaven.realtime.PresenceChanged;
import com.studyhaven.realtime.PresenceService;
import com.studyhaven.realtime.RoomBroadcaster;
import com.studyhaven.realtime.RoomEvent;
import com.studyhaven.social.PersonLookup;
import com.studyhaven.social.RoomAccess;
import com.studyhaven.social.SocialDtos;
import com.studyhaven.timer.PomodoroClock.Config;
import com.studyhaven.timer.PomodoroClock.Ended;
import com.studyhaven.timer.PomodoroClock.Settled;
import com.studyhaven.timer.PomodoroClock.State;
import com.studyhaven.web.ApiException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ScheduledFuture;
import java.util.function.BiFunction;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The room's shared Pomodoro, kept on the server so everyone sees the same clock. Any member can start, pause, resume or reset it.
 *
 * Study time: while a focus phase runs, each person who is live in the room is earning study time. When their stretch ends
 * (the phase finishes, the timer is reset, or they leave) it is saved to their own history, tagged with the room.
 * Stretches in progress are held in memory, so a server restart loses at most the current stretch.
 */
@Service
public class SharedTimerService {
    public record View(Config config, String phase, String status, int focusDone, long durationMs, long elapsedBeforeMs, Instant runStartedAt, Instant serverNow, SocialDtos.Person controlledBy) {}

    private static final class Stretch { Instant start; Instant since; long accMs; Stretch(Instant t) { start = t; since = t; } }

    private final com.studyhaven.rewards.RewardService rewards;
    private final JdbcTemplate jdbc;
    private final TransactionTemplate tx;
    private final Clock clock;
    private final PresenceService presence;
    private final RoomBroadcaster out;
    private final PersonLookup people;
    private final RoomAccess access;
    private final TaskScheduler scheduler;
    private final Map<UUID, Object> locks = new ConcurrentHashMap<>();
    private final Map<UUID, ScheduledFuture<?>> wakeups = new ConcurrentHashMap<>();
    private final Map<UUID, Map<UUID, Stretch>> stretches = new HashMap<>();

    public SharedTimerService(JdbcTemplate jdbc, TransactionTemplate tx, Clock clock, PresenceService presence, RoomBroadcaster out, PersonLookup people, RoomAccess access, TaskScheduler scheduler, com.studyhaven.rewards.RewardService rewards) {
        this.rewards = rewards;
        this.jdbc = jdbc; this.tx = tx; this.clock = clock; this.presence = presence; this.out = out; this.people = people; this.access = access; this.scheduler = scheduler;
    }

    private record Row(State state, UUID controlledBy, boolean exists) {}
    private Row load(UUID room) {
        return jdbc.query("SELECT * FROM shared_timer_sessions WHERE room_id = ? FOR UPDATE", (rs, i) -> {
            Config c = new Config(rs.getInt("focus_min"), rs.getInt("short_min"), rs.getInt("long_min"), rs.getInt("sessions"), rs.getInt("short_every"), rs.getInt("long_every"));
            Timestamp run = rs.getTimestamp("started_at");   // when the current run segment began (null while paused or idle)
            Timestamp ps = rs.getTimestamp("phase_started_at");
            return new Row(new State(c, rs.getString("session_type"), rs.getString("status"), rs.getInt("focus_done"), rs.getLong("elapsed_before_ms"),
                run == null ? null : run.toInstant(), ps == null ? null : ps.toInstant()), (UUID) rs.getObject("host_id"), true);
        }, room).stream().findFirst().orElse(new Row(PomodoroClock.idle(Config.DEFAULT), null, false));
    }

    private void save(UUID room, State s, UUID controller, boolean exists) {
        Config c = s.cfg();
        Timestamp run = s.runStartedAt() == null ? null : Timestamp.from(s.runStartedAt());
        Timestamp ends = s.endsAt() == null ? null : Timestamp.from(s.endsAt());
        Timestamp ps = s.phaseStartedAt() == null ? null : Timestamp.from(s.phaseStartedAt());
        if (exists) jdbc.update("""
            UPDATE shared_timer_sessions SET host_id = ?, session_type = ?, status = ?, duration_seconds = ?, elapsed_before_ms = ?, started_at = ?, paused_at = NULL, ends_at = ?, focus_done = ?,
              focus_min = ?, short_min = ?, long_min = ?, sessions = ?, short_every = ?, long_every = ?, phase_started_at = ?, updated_at = now() WHERE room_id = ?""",
            controller, s.phase(), s.status(), s.durationMs() / 1000, s.elapsedBeforeMs(), run, ends, s.focusDone(), c.focusMin(), c.shortMin(), c.longMin(), c.sessions(), c.shortEvery(), c.longEvery(), ps, room);
        else jdbc.update("""
            INSERT INTO shared_timer_sessions (id, room_id, host_id, session_type, status, duration_seconds, elapsed_before_ms, started_at, ends_at, focus_done,
              focus_min, short_min, long_min, sessions, short_every, long_every, phase_started_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            UUID.randomUUID(), room, controller, s.phase(), s.status(), s.durationMs() / 1000, s.elapsedBeforeMs(), run, ends, s.focusDone(), c.focusMin(), c.shortMin(), c.longMin(), c.sessions(), c.shortEvery(), c.longEvery(), ps);
    }

    private View view(State s, UUID controller, Instant now) {
        return new View(s.cfg(), s.phase(), s.status(), s.focusDone(), s.durationMs(), s.elapsedBeforeMs(), s.runStartedAt(), now, controller == null ? null : people.byId(controller));
    }

    /* ---------- study time ---------- */
    private Map<UUID, Stretch> stretchesOf(UUID room) { return stretches.computeIfAbsent(room, k -> new HashMap<>()); }

    private void openStretches(UUID room, Instant at) { for (UUID u : presence.presentUsers(room)) stretchesOf(room).computeIfAbsent(u, k -> new Stretch(at)).since = at; }
    private void flush(Stretch s, Instant at) { if (s.since != null) { s.accMs += Math.max(0, at.toEpochMilli() - s.since.toEpochMilli()); s.since = null; } }
    private void flushAll(UUID room, Instant at) { for (Stretch s : stretchesOf(room).values()) flush(s, at); }

    /** Saves a person's stretch as a focus session and clears it. */
    private void close(UUID room, UUID user, Stretch s, Instant at, boolean completed) {
        flush(s, at);
        stretchesOf(room).remove(user);
        long secs = Math.round(s.accMs / 1000.0);
        if (secs < 1) return;
        Instant end = at.isAfter(s.start) ? at : s.start;
        UUID sessionId = UUID.randomUUID();
        int ins = jdbc.update("INSERT INTO study_sessions (id, user_id, session_type, started_at, ended_at, duration_seconds, completed, room_id) VALUES (?, ?, 'focus', ?, ?, ?, ?, ?) ON CONFLICT (user_id, started_at, session_type, ended_at) DO NOTHING",
            sessionId, user, Timestamp.from(s.start), Timestamp.from(end), (int) secs, completed, room);
        if (ins == 1) {
            jdbc.update("UPDATE user_profiles SET total_study_seconds = total_study_seconds + ?, updated_at = now() WHERE user_id = ?", secs, user);
            rewards.onFocusSession(user, sessionId, s.start, (int) secs, completed);
        }
    }
    private void closeAll(UUID room, Instant at, boolean natural, long phaseMs) {
        for (Map.Entry<UUID, Stretch> e : List.copyOf(stretchesOf(room).entrySet())) {
            flush(e.getValue(), at);
            close(room, e.getKey(), e.getValue(), at, natural && e.getValue().accMs >= phaseMs - 1000);
        }
    }

    /* ---------- the one place state changes ---------- */
    private Object lock(UUID room) { return locks.computeIfAbsent(room, k -> new Object()); }

    private interface Op { State apply(State current, Instant now, UUID user); }

    /** Finishes any phases whose time is up (saving the study time earned) and commits that before anything else is attempted. Returns true if something finished. */
    private boolean settleStep(UUID room, Instant now) {
        Boolean changed = tx.execute(st -> {
            Row row = load(room);
            if (!row.exists()) return false;
            Settled settled = PomodoroClock.settle(row.state(), now);
            if (settled.ended().isEmpty()) return false;
            State s = settled.state();
            for (Ended e : settled.ended()) if ("focus".equals(e.phase())) closeAll(room, e.endedAt(), true, e.durationMs());
            if (s.running() && "focus".equals(s.phase())) openStretches(room, s.runStartedAt());
            save(room, s, row.controlledBy(), true);
            return true;
        });
        return Boolean.TRUE.equals(changed);
    }

    /** Settles the timer to now, applies the change (if any), saves, reschedules and tells the room. Returns the new view. */
    private View run(UUID room, UUID user, boolean controls, Op op) {
        synchronized (lock(room)) {
            Instant now = clock.instant();
            boolean settledChanged = settleStep(room, now);
            Row result = tx.execute(st -> {
                Row row = load(room);
                if (op == null) return row;
                State next = op.apply(row.state(), now, user);
                UUID controller = controls ? user : row.controlledBy();
                save(room, next, controller, row.exists());
                return new Row(next, controller, true);
            });
            reschedule(room, result.state());
            View v = view(result.state(), result.controlledBy(), now);
            if (op != null || settledChanged) out.publish(RoomEvent.of("timer.state.updated", room, user == null ? new UUID(0, 0) : user, v));
            return v;
        }
    }

    private static ApiException conflict(String code, String msg) { return ApiException.conflict(code, msg); }

    public View get(UUID room, UUID user) { access.requireMember(room, user); return run(room, user, false, null); }

    public View start(UUID room, UUID user, Config cfg) {
        access.requireMember(room, user);
        if (cfg == null || !cfg.valid()) throw ApiException.badRequest("config", "Check the timer lengths: minutes 1 to 600, counts 1 to 99.");
        return run(room, user, true, (s, now, u) -> {
            if (s.status().equals("running") || s.status().equals("paused")) throw conflict("TIMER_ACTIVE", "The timer is already running. Reset it first.");
            State n = PomodoroClock.start(cfg, now);
            openStretches(room, now);
            return n;
        });
    }
    public View pause(UUID room, UUID user) {
        access.requireMember(room, user);
        return run(room, user, true, (s, now, u) -> {
            if (!s.running()) throw conflict("NOT_RUNNING", "The timer is not running.");
            flushAll(room, now);
            return PomodoroClock.pause(s, now);
        });
    }
    public View resume(UUID room, UUID user) {
        access.requireMember(room, user);
        return run(room, user, true, (s, now, u) -> {
            if (!s.status().equals("paused")) throw conflict("NOT_PAUSED", "The timer is not paused.");
            State n = PomodoroClock.resume(s, now);
            if ("focus".equals(n.phase())) openStretches(room, now);
            return n;
        });
    }
    public View reset(UUID room, UUID user) {
        access.requireMember(room, user);
        return run(room, user, true, (s, now, u) -> {
            if ("focus".equals(s.phase()) && (s.running() || s.status().equals("paused"))) closeAll(room, now, false, s.durationMs());
            stretchesOf(room).clear();
            return PomodoroClock.idle(s.cfg());
        });
    }

    /* ---------- people coming and going ---------- */
    @EventListener
    public void presenceChanged(PresenceChanged e) {
        synchronized (lock(e.roomId())) {
            Instant now = clock.instant();
            boolean settledChanged = settleStep(e.roomId(), now);
            Row row = tx.execute(st -> {
                Row r = load(e.roomId());
                if (!r.exists()) return r;
                State s = r.state();
                if (e.present()) {
                    if (s.running() && "focus".equals(s.phase())) stretchesOf(e.roomId()).computeIfAbsent(e.userId(), k -> new Stretch(now));
                } else {
                    Stretch mine = stretchesOf(e.roomId()).get(e.userId());
                    if (mine != null) close(e.roomId(), e.userId(), mine, now, false);
                }
                return r;
            });
            if (row.exists()) {
                reschedule(e.roomId(), row.state());
                if (settledChanged) out.publish(RoomEvent.of("timer.state.updated", e.roomId(), new UUID(0, 0), view(row.state(), row.controlledBy(), now)));
            }
        }
    }

    /* ---------- waking up when a phase ends ---------- */
    void reschedule(UUID room, State s) {
        ScheduledFuture<?> old = wakeups.remove(room);
        if (old != null) old.cancel(false);
        if (s.running()) wakeups.put(room, scheduler.schedule(() -> run(room, null, false, null), s.endsAt().plusMillis(50)));
    }

    @EventListener(ApplicationReadyEvent.class)
    public void resumeAfterRestart() {
        for (UUID room : jdbc.query("SELECT room_id FROM shared_timer_sessions WHERE status = 'running'", (rs, i) -> (UUID) rs.getObject("room_id"))) run(room, null, false, null);
    }
}
