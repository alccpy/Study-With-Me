package com.studyhaven.rewards;

import java.sql.Timestamp;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Achievements (badges) for study time and typing. Progress is measured from what the server has stored, so it cannot be set by a client.
 * A badge unlocks once and pays its XP and coins once (the ledger makes a second payment impossible).
 */
@Service
public class AchievementService {
    public record AchievementView(UUID id, String name, String description, String type, String category, int requirement, double progress, boolean unlocked, java.time.Instant unlockedAt, int xpReward, int coinReward) {}

    private final JdbcTemplate jdbc;
    private final RewardService rewards;
    public AchievementService(JdbcTemplate jdbc, @org.springframework.context.annotation.Lazy RewardService rewards) { this.jdbc = jdbc; this.rewards = rewards; }

    static String category(String type) { return type.startsWith("typing") ? "typing" : "study"; }

    Map<String, Double> metrics(UUID u) {
        Map<String, Double> m = new HashMap<>();
        m.put("study_hours", jdbc.queryForObject("select total_study_seconds / 3600.0 from user_profiles where user_id = ?", Double.class, u));
        m.put("longest_session_minutes", jdbc.queryForObject("select coalesce(max(duration_seconds), 0) / 60.0 from study_sessions where user_id = ? and session_type = 'focus'", Double.class, u));
        m.put("typing_attempts", jdbc.queryForObject("select count(*)::float8 from typing_attempts where user_id = ?", Double.class, u));
        m.put("typing_wpm", jdbc.queryForObject("select coalesce(max(net_wpm), 0)::float8 from typing_attempts where user_id = ?", Double.class, u));
        m.put("typing_perfect", jdbc.queryForObject("select count(*)::float8 from typing_attempts where user_id = ? and accuracy >= 99.99 and duration_seconds >= ?", Double.class, u, RewardRules.TYPING_MIN_SECONDS));
        return m;
    }

    /** Unlocks every badge whose requirement is now met and pays its reward. Safe to call at any time and as often as you like. Returns the names newly unlocked. */
    @Transactional
    public List<String> check(UUID userId) {
        Map<String, Double> m = metrics(userId);
        List<Object[]> locked = jdbc.query("""
            select a.id, a.name, a.achievement_type, a.requirement_value, a.xp_reward, a.coin_reward from achievements a
            where not exists (select 1 from user_achievements ua where ua.user_id = ? and ua.achievement_id = a.id)""",
            (rs, i) -> new Object[] {rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getInt(4), rs.getInt(5), rs.getInt(6)}, userId);
        List<String> unlocked = new java.util.ArrayList<>();
        for (Object[] a : locked) {
            if (m.getOrDefault((String) a[2], 0.0) < (int) a[3]) continue;
            int n = jdbc.update("insert into user_achievements (id, user_id, achievement_id) values (?, ?, ?) on conflict do nothing", UUID.randomUUID(), userId, a[0]);
            if (n == 1) { rewards.award(userId, "achievement", "achievement", (UUID) a[0], (int) a[4], (int) a[5]); unlocked.add((String) a[1]); }
        }
        return unlocked;
    }

    @Transactional
    public List<AchievementView> list(UUID userId) {
        check(userId);
        Map<String, Double> m = metrics(userId);
        return jdbc.query("""
            select a.id, a.name, a.description, a.achievement_type, a.requirement_value, a.xp_reward, a.coin_reward, ua.unlocked_at
            from achievements a left join user_achievements ua on ua.achievement_id = a.id and ua.user_id = ?
            order by case when a.achievement_type like 'typing%' then 1 else 0 end, a.achievement_type, a.requirement_value""",
            (rs, i) -> {
                String type = rs.getString(4);
                int req = rs.getInt(5);
                Timestamp at = rs.getTimestamp(8);
                double p = Math.min(req, Math.floor(m.getOrDefault(type, 0.0) * 10) / 10.0);
                return new AchievementView(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), type, category(type), req, at != null ? req : p, at != null, at == null ? null : at.toInstant(), rs.getInt(6), rs.getInt(7));
            }, userId);
    }
}
