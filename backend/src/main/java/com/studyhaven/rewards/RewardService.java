package com.studyhaven.rewards;

import static com.studyhaven.rewards.RewardRules.*;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * All XP and coins are granted here, on the server, from facts the server has stored (a saved study session, a completed task, a saved typing attempt).
 * Every grant is one ledger row per currency with a unique reference, so the same thing can never be rewarded twice, even if a request is repeated.
 */
@Service
public class RewardService {
    private final JdbcTemplate jdbc;
    private final Clock clock;
    private final QuestService quests;
    private final AchievementService achievements;

    public RewardService(JdbcTemplate jdbc, Clock clock, @org.springframework.context.annotation.Lazy QuestService quests, @org.springframework.context.annotation.Lazy AchievementService achievements) { this.jdbc = jdbc; this.clock = clock; this.quests = quests; this.achievements = achievements; }

    public ZoneId zoneOf(UUID userId) {
        List<String> z = jdbc.queryForList("select timezone from user_settings where user_id = ?", String.class, userId);
        try { return z.isEmpty() ? ZoneOffset.UTC : ZoneId.of(z.get(0)); } catch (DateTimeException e) { return ZoneOffset.UTC; }
    }
    static Instant dayStart(LocalDate d, ZoneId z) { return d.atStartOfDay(z).toInstant(); }

    /** Grants XP and coins for one referenced thing. Returns null when it was already rewarded (or earns nothing). */
    @Transactional
    public RewardDtos.Award award(UUID userId, String type, String refType, UUID refId, long xp, long coins) {
        if (xp <= 0 && coins <= 0) return null;
        if (xp > 0 && !ledger(userId, type, "xp", xp, refType, refId)) return null;
        if (xp <= 0 && !ledger(userId, type, "coins", coins, refType, refId)) return null;
        if (xp > 0 && coins > 0) ledger(userId, type, "coins", coins, refType, refId);
        long total = jdbc.queryForObject("update user_profiles set xp = xp + ?, coins = coins + ?, updated_at = now() where user_id = ? returning xp", Long.class, Math.max(xp, 0), Math.max(coins, 0), userId);
        int before = jdbc.queryForObject("select level from user_profiles where user_id = ?", Integer.class, userId), level = levelForXp(total);
        if (level != before) jdbc.update("update user_profiles set level = ? where user_id = ?", level, userId);
        return new RewardDtos.Award(xp, coins, level, level > before);
    }
    private boolean ledger(UUID user, String type, String currency, long amount, String refType, UUID refId) {
        return jdbc.update("insert into reward_transactions (id, user_id, transaction_type, currency_type, amount, reference_type, reference_id) values (?, ?, ?, ?, ?, ?, ?) on conflict do nothing",
            UUID.randomUUID(), user, type, currency, amount, refType, refId) == 1;
    }

    // ---------- the things that earn ----------

    /** Call after a focus session has been newly saved. Study time counts whether or not the session ran to its end. */
    @Transactional
    public void onFocusSession(UUID userId, UUID sessionId, Instant startedAt, int durationSeconds, boolean completed) {
        if (!recent(startedAt)) { refreshStreak(userId); quests.refresh(userId); achievements.check(userId); return; }
        ZoneId z = zoneOf(userId);
        LocalDate day = startedAt.atZone(z).toLocalDate();
        long before = jdbc.queryForObject("select coalesce(sum(duration_seconds), 0) from study_sessions where user_id = ? and session_type = 'focus' and started_at >= ? and started_at < ?", Long.class,
            userId, Timestamp.from(dayStart(day, z)), Timestamp.from(dayStart(day.plusDays(1), z))) - durationSeconds;
        long room = Math.max(0, FOCUS_MINUTES_REWARDED_PER_DAY - Math.max(0, before) / 60);
        long minutes = Math.min(durationSeconds / 60, room);
        if (minutes > 0) {
            long xp = minutes * XP_PER_FOCUS_MINUTE + (completed ? FINISHED_SESSION_XP : 0), coins = minutes / MINUTES_PER_COIN + (completed ? FINISHED_SESSION_COINS : 0);
            award(userId, "focus", "study_session", sessionId, xp, coins);
        }
        refreshStreak(userId);
        quests.refresh(userId);
        achievements.check(userId);
    }

    /** Call when a personal task has just been completed. */
    @Transactional
    public void onTaskDone(UUID userId, UUID taskId) {
        if (rewardedToday(userId, "task") < TASKS_PER_DAY) award(userId, "task", "task", taskId, TASK_XP, TASK_COINS);
        quests.refresh(userId);
    }

    /** Call after a typing attempt has been newly saved. */
    @Transactional
    public void onTypingAttempt(UUID userId, UUID attemptId, Instant completedAt, int durationSeconds, BigDecimal accuracy, BigDecimal netWpm) {
        if (recent(completedAt) && durationSeconds >= TYPING_MIN_SECONDS && accuracy.compareTo(BigDecimal.valueOf(TYPING_MIN_ACCURACY)) >= 0 && rewardedToday(userId, "typing") < TYPING_PER_DAY) {
            long speed = Math.min(TYPING_SPEED_XP_MAX, netWpm.divideToIntegralValue(BigDecimal.TEN).longValue());
            award(userId, "typing", "typing_attempt", attemptId, TYPING_XP + Math.max(0, speed), TYPING_COINS);
        }
        quests.refresh(userId);
        achievements.check(userId);
    }

    private boolean recent(Instant at) { return at.isAfter(clock.instant().minus(java.time.Duration.ofHours(REWARD_WINDOW_HOURS))); }

    private long rewardedToday(UUID userId, String type) {
        ZoneId z = zoneOf(userId);
        LocalDate today = clock.instant().atZone(z).toLocalDate();
        return jdbc.queryForObject("select count(*) from reward_transactions where user_id = ? and transaction_type = ? and currency_type = 'xp' and created_at >= ? and created_at < ?", Long.class,
            userId, type, Timestamp.from(dayStart(today, z)), Timestamp.from(dayStart(today.plusDays(1), z)));
    }

    // ---------- streak and summary ----------

    /** Study streak: consecutive local days (ending today, or yesterday if today has not counted yet) with enough focus time. */
    @Transactional
    public int refreshStreak(UUID userId) {
        ZoneId z = zoneOf(userId);
        LocalDate today = clock.instant().atZone(z).toLocalDate();
        List<LocalDate> days = new ArrayList<>(jdbc.query("""
            select (started_at at time zone ?)::date as d from study_sessions
            where user_id = ? and session_type = 'focus' and started_at > ?
            group by d having sum(duration_seconds) >= ? order by d desc""",
            (rs, i) -> rs.getObject("d", LocalDate.class), z.getId(), userId, Timestamp.from(clock.instant().minusSeconds(86400L * 800)), STREAK_MINUTES_PER_DAY * 60));
        LocalDate expect = !days.isEmpty() && days.get(0).equals(today) ? today : today.minusDays(1);
        int streak = 0;
        for (LocalDate d : days) { if (d.equals(expect)) { streak++; expect = expect.minusDays(1); } else if (d.isBefore(expect)) break; }
        jdbc.update("update user_profiles set study_streak = ? where user_id = ? and study_streak <> ?", streak, userId, streak);
        return streak;
    }

    @Transactional
    public RewardDtos.Summary summary(UUID userId) {
        int streak = refreshStreak(userId);
        return jdbc.queryForObject("select xp, coins from user_profiles where user_id = ?", (rs, i) -> {
            long xp = rs.getLong(1);
            int level = levelForXp(xp);
            return new RewardDtos.Summary(level, xp, xp - xpForLevel(level), xpForLevel(level + 1) - xpForLevel(level), rs.getLong(2), streak);
        }, userId);
    }
}
