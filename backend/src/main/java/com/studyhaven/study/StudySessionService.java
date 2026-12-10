package com.studyhaven.study;

import com.studyhaven.web.ApiException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class StudySessionService {
    static final Duration FUTURE_SKEW = Duration.ofMinutes(5);
    static final Instant EARLIEST = Instant.parse("2020-01-01T00:00:00Z");
    private final JdbcTemplate jdbc;
    private final Clock clock;
    private final com.studyhaven.rewards.RewardService rewards;

    public StudySessionService(JdbcTemplate jdbc, Clock clock, com.studyhaven.rewards.RewardService rewards) { this.jdbc = jdbc; this.clock = clock; this.rewards = rewards; }

    /** Saves one finished session. Sending the same record again is a no-op, so retries never double-count study time. */
    @Transactional
    public StudyDtos.SaveResult record(UUID userId, StudyDtos.RecordSession r) {
        Instant now = clock.instant();
        if (r.startedAt().isBefore(EARLIEST)) throw ApiException.badRequest("startedAt", "Start time is out of range.");
        if (r.endedAt().isBefore(r.startedAt())) throw ApiException.badRequest("endedAt", "End time is before the start time.");
        if (r.endedAt().isAfter(now.plus(FUTURE_SKEW))) throw ApiException.badRequest("endedAt", "End time is in the future.");
        long wall = Duration.between(r.startedAt(), r.endedAt()).toSeconds();
        // Time spent paused is not counted, so the duration may be shorter than the wall clock span but never longer (1 s rounding slack).
        if (r.durationSeconds() > wall + 1) throw ApiException.badRequest("durationSeconds", "Duration is longer than the time between start and end.");

        UUID id = UUID.randomUUID();
        int inserted = jdbc.update("""
            insert into study_sessions (id, user_id, session_type, started_at, ended_at, duration_seconds, completed)
            values (?, ?, ?, ?, ?, ?, ?) on conflict (user_id, started_at, session_type, ended_at) do nothing""",
            id, userId, r.sessionType(), Timestamp.from(r.startedAt()), Timestamp.from(r.endedAt()), r.durationSeconds(), r.completed());
        if (inserted == 1 && "focus".equals(r.sessionType())) {
            jdbc.update("update user_profiles set total_study_seconds = total_study_seconds + ?, updated_at = now() where user_id = ?", r.durationSeconds(), userId);
            rewards.onFocusSession(userId, id, r.startedAt(), r.durationSeconds(), r.completed());
        }
        UUID storedId = jdbc.queryForObject("select id from study_sessions where user_id = ? and started_at = ? and session_type = ? and ended_at = ?", UUID.class,
            userId, Timestamp.from(r.startedAt()), r.sessionType(), Timestamp.from(r.endedAt()));
        return new StudyDtos.SaveResult(new StudyDtos.SessionView(storedId, r.sessionType(), r.startedAt(), r.endedAt(), r.durationSeconds(), r.completed()), inserted == 1);
    }

    @Transactional(readOnly = true)
    public List<StudyDtos.SessionView> history(UUID userId, int limit, Instant before) {
        int n = Math.max(1, Math.min(limit, 500));
        Timestamp cutoff = Timestamp.from(before == null ? clock.instant().plus(FUTURE_SKEW).plusSeconds(1) : before);
        return jdbc.query("""
            select id, session_type, started_at, ended_at, duration_seconds, completed from study_sessions
            where user_id = ? and started_at < ? order by started_at desc limit ?""",
            (rs, i) -> new StudyDtos.SessionView(rs.getObject("id", UUID.class), rs.getString("session_type"), rs.getTimestamp("started_at").toInstant(),
                rs.getTimestamp("ended_at").toInstant(), rs.getInt("duration_seconds"), rs.getBoolean("completed")), userId, cutoff, n);
    }
}
