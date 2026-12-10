package com.studyhaven.typing;

import com.studyhaven.web.ApiException;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class TypingService {
    static final double MAX_WPM = 400;   // far above any human record; anything higher is not a real result
    private static final Instant EARLIEST = Instant.parse("2020-01-01T00:00:00Z");
    private final JdbcTemplate jdbc;
    private final Clock clock;

    private final com.studyhaven.rewards.RewardService rewards;
    public TypingService(JdbcTemplate jdbc, Clock clock, com.studyhaven.rewards.RewardService rewards) { this.jdbc = jdbc; this.clock = clock; this.rewards = rewards; }

    private static ApiException bad(String field, String msg) { return ApiException.badRequest(field, msg); }

    /**
     * The client reports its own numbers, so they are recomputed from the character counts and the duration with the same
     * formulas the game uses (5 characters = 1 word). Duration is rounded to whole seconds by the client, so each figure is
     * checked against the range that +/- 0.5 s allows. A result that does not add up is rejected.
     */
    static void validate(TypingDtos.SubmitAttempt r) {
        int typed = r.correctCharacters() + r.incorrectCharacters();
        if (typed == 0) throw bad("correctCharacters", "No characters were typed.");
        if ("time".equals(r.mode()) && r.durationSeconds() > 31) throw bad("durationSeconds", "Time mode lasts 30 seconds.");
        if ("programming".equals(r.difficulty()) != (r.language() != null)) throw bad("language", "A language is required for programming, and only for programming.");
        if ("programming".equals(r.difficulty()) && "word".equals(r.mode())) throw bad("mode", "Word mode is not available for programming.");
        if (r.errors() < r.incorrectCharacters()) throw bad("errors", "Errors cannot be fewer than the characters left wrong.");

        double dLo = Math.max(1.0, r.durationSeconds() - 0.5), dHi = Math.max(1.0, r.durationSeconds() + 0.5);
        double rawHi = typed / 5.0 / (dLo / 60), rawLo = typed / 5.0 / (dHi / 60);
        double netHi = Math.max(0, typed / 5.0 - r.incorrectCharacters()) / (dLo / 60), netLo = Math.max(0, typed / 5.0 - r.incorrectCharacters()) / (dHi / 60);
        double cpmHi = r.correctCharacters() / (dLo / 60), cpmLo = r.correctCharacters() / (dHi / 60);
        if (!within(r.rawWpm(), rawLo, rawHi)) throw bad("rawWpm", "Raw WPM does not match the characters typed and the time taken.");
        if (!within(r.netWpm(), netLo, netHi)) throw bad("netWpm", "Net WPM does not match the characters typed and the time taken.");
        if (!within(r.cpm(), cpmLo, cpmHi)) throw bad("cpm", "CPM does not match the characters typed and the time taken.");
        if (r.rawWpm().doubleValue() > MAX_WPM) throw bad("rawWpm", "That speed is not possible.");
        if (r.netWpm().compareTo(r.rawWpm()) > 0) throw bad("netWpm", "Net WPM cannot exceed raw WPM.");
        // accuracy = (keystrokes - mistakes) / keystrokes: no mistakes means exactly 100%, any mistake means below it.
        if (r.errors() == 0 && r.accuracy().doubleValue() < 99.99) throw bad("accuracy", "Accuracy does not match the number of errors.");
        if (r.errors() > 0 && r.accuracy().doubleValue() > 99.99) throw bad("accuracy", "Accuracy does not match the number of errors.");
    }

    private static boolean within(BigDecimal v, double lo, double hi) { double x = v.doubleValue(); return x >= lo - 0.02 && x <= hi + 0.02; }

    @Transactional
    public TypingDtos.SaveResult submit(UUID userId, TypingDtos.SubmitAttempt r) {
        validate(r);
        Instant now = clock.instant();
        Instant at = r.completedAt() == null ? now : r.completedAt();
        if (at.isBefore(EARLIEST) || at.isAfter(now.plus(Duration.ofMinutes(5)))) throw bad("completedAt", "Completion time is out of range.");
        int inserted = jdbc.update("""
            insert into typing_attempts (id, user_id, client_attempt_id, mode, difficulty, language, duration_seconds, raw_wpm, net_wpm, accuracy, cpm,
              correct_characters, incorrect_characters, errors, consistency, completed_at)
            values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) on conflict (user_id, client_attempt_id) do nothing""",
            UUID.randomUUID(), userId, r.clientAttemptId(), r.mode(), r.difficulty(), r.language(), r.durationSeconds(), r.rawWpm(), r.netWpm(), r.accuracy(), r.cpm(),
            r.correctCharacters(), r.incorrectCharacters(), r.errors(), r.consistency(), Timestamp.from(at));
        TypingDtos.AttemptView v = jdbc.queryForObject(SELECT + " where user_id = ? and client_attempt_id = ?", MAP, userId, r.clientAttemptId());
        if (inserted == 1) rewards.onTypingAttempt(userId, v.id(), at, r.durationSeconds(), r.accuracy(), r.netWpm());
        return new TypingDtos.SaveResult(v, inserted == 1);
    }

    private static final String SELECT = "select id, client_attempt_id, mode, difficulty, language, duration_seconds, raw_wpm, net_wpm, accuracy, cpm, correct_characters, incorrect_characters, errors, consistency, completed_at from typing_attempts";
    private static final RowMapper<TypingDtos.AttemptView> MAP = (rs, i) -> new TypingDtos.AttemptView(rs.getObject("id", UUID.class), rs.getObject("client_attempt_id", UUID.class),
        rs.getString("mode"), rs.getString("difficulty"), rs.getString("language"), rs.getInt("duration_seconds"), rs.getBigDecimal("raw_wpm"), rs.getBigDecimal("net_wpm"),
        rs.getBigDecimal("accuracy"), rs.getBigDecimal("cpm"), rs.getInt("correct_characters"), rs.getInt("incorrect_characters"), rs.getInt("errors"),
        rs.getBigDecimal("consistency"), rs.getTimestamp("completed_at").toInstant());

    @Transactional(readOnly = true)
    public List<TypingDtos.AttemptView> history(UUID userId, int limit) {
        return jdbc.query(SELECT + " where user_id = ? order by completed_at desc limit ?", MAP, userId, Math.max(1, Math.min(limit, 200)));
    }

    @Transactional(readOnly = true)
    public List<TypingDtos.CategoryStats> statistics(UUID userId) {
        return jdbc.query("""
            select mode, difficulty, language, count(*) n, max(net_wpm) best_net, max(accuracy) best_acc, round(avg(net_wpm), 2) avg_net
            from typing_attempts where user_id = ? group by mode, difficulty, language order by mode, difficulty, language""",
            (rs, i) -> new TypingDtos.CategoryStats(rs.getString("mode"), rs.getString("difficulty"), rs.getString("language"), rs.getLong("n"),
                rs.getBigDecimal("best_net"), rs.getBigDecimal("best_acc"), rs.getBigDecimal("avg_net")), userId);
    }
}
