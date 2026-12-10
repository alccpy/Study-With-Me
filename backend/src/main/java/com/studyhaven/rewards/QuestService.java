package com.studyhaven.rewards;

import com.studyhaven.web.ApiException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Daily quests. Each person gets {@link RewardRules#QUESTS_PER_DAY} quests of different kinds on first opening the list for their local day.
 * Progress is counted from what the server has stored for that local day (so it can never be forged by a client and a repeated request changes nothing).
 * A finished quest is claimed once, and only on the day it was assigned.
 */
@Service
public class QuestService {
    private final JdbcTemplate jdbc;
    private final Clock clock;
    private final RewardService rewards;

    public QuestService(JdbcTemplate jdbc, Clock clock, @org.springframework.context.annotation.Lazy RewardService rewards) { this.jdbc = jdbc; this.clock = clock; this.rewards = rewards; }

    private static final String VIEW = """
        select u.id, q.title, q.description, q.quest_type, q.target_value, u.progress, q.xp_reward, q.coin_reward, u.status, u.completed_at
        from user_daily_quests u join daily_quests q on q.id = u.quest_id""";
    private static RewardDtos.QuestView map(java.sql.ResultSet rs, int i) throws java.sql.SQLException {
        Timestamp done = rs.getTimestamp("completed_at");
        return new RewardDtos.QuestView(rs.getObject("id", UUID.class), rs.getString("title"), rs.getString("description"), rs.getString("quest_type"), rs.getInt("target_value"),
            rs.getInt("progress"), rs.getInt("xp_reward"), rs.getInt("coin_reward"), rs.getString("status"), done == null ? null : done.toInstant());
    }

    /** Today's quests, assigning them the first time. */
    @Transactional
    public RewardDtos.DailyQuests daily(UUID userId) {
        ZoneId z = rewards.zoneOf(userId);
        LocalDate today = clock.instant().atZone(z).toLocalDate();
        jdbc.query("select pg_advisory_xact_lock(hashtext(?))", rs -> { }, "quests:" + userId);   // two first requests at once must not assign twice
        Integer have = jdbc.queryForObject("select count(*) from user_daily_quests where user_id = ? and assigned_date = ?", Integer.class, userId, today);
        if (have == 0) assign(userId, today);
        refresh(userId);
        List<RewardDtos.QuestView> list = jdbc.query(VIEW + " where u.user_id = ? and u.assigned_date = ? order by q.quest_type, q.target_value", QuestService::map, userId, today);
        return new RewardDtos.DailyQuests(today, z.getId(), RewardService.dayStart(today.plusDays(1), z), list);
    }

    private void assign(UUID userId, LocalDate today) {
        boolean inRoom = jdbc.queryForObject("select exists (select 1 from room_members m join study_rooms r on r.id = m.room_id where m.user_id = ? and r.room_status = 'open')", Boolean.class, userId);
        Map<String, List<UUID>> byType = new LinkedHashMap<>();
        jdbc.query("select id, quest_type from daily_quests where active", rs -> {
            String t = rs.getString("quest_type");
            if (!"room_study".equals(t) || inRoom) byType.computeIfAbsent(t, k -> new ArrayList<>()).add(rs.getObject("id", UUID.class));   // a room quest is only offered to someone who is in a room
        });
        List<String> types = new ArrayList<>(byType.keySet());
        Collections.shuffle(types);
        for (String t : types.subList(0, Math.min(RewardRules.QUESTS_PER_DAY, types.size()))) {
            List<UUID> options = byType.get(t);
            jdbc.update("insert into user_daily_quests (id, user_id, quest_id, assigned_date) values (?, ?, ?, ?)", UUID.randomUUID(), userId, options.get((int) (Math.random() * options.size())), today);
        }
    }

    /** Recounts today's progress and marks quests that reached their target as completed. Does nothing before the day's quests exist. */
    @Transactional
    public void refresh(UUID userId) {
        ZoneId z = rewards.zoneOf(userId);
        LocalDate today = clock.instant().atZone(z).toLocalDate();
        Timestamp from = Timestamp.from(RewardService.dayStart(today, z)), to = Timestamp.from(RewardService.dayStart(today.plusDays(1), z));
        List<Object[]> open = jdbc.query("select u.id, q.quest_type, q.target_value, u.progress, u.status from user_daily_quests u join daily_quests q on q.id = u.quest_id where u.user_id = ? and u.assigned_date = ? and u.status = 'active'",
            (rs, i) -> new Object[] {rs.getObject("id", UUID.class), rs.getString("quest_type"), rs.getInt("target_value"), rs.getInt("progress")}, userId, today);
        for (Object[] q : open) {
            int target = (int) q[2];
            long count = count((String) q[1], userId, from, to);
            int progress = (int) Math.min(count, target);
            if (progress != (int) q[3] || progress >= target)
                jdbc.update("update user_daily_quests set progress = ?, status = case when ? >= ? then 'completed' else status end, completed_at = case when ? >= ? then coalesce(completed_at, now()) else completed_at end where id = ?",
                    progress, progress, target, progress, target, q[0]);
        }
    }

    private long count(String type, UUID u, Timestamp from, Timestamp to) {
        return switch (type) {
            case "focus_minutes" -> jdbc.queryForObject("select coalesce(sum(duration_seconds), 0) / 60 from study_sessions where user_id = ? and session_type = 'focus' and started_at >= ? and started_at < ?", Long.class, u, from, to);
            case "pomodoros" -> jdbc.queryForObject("select count(*) from study_sessions where user_id = ? and session_type = 'focus' and completed and started_at >= ? and started_at < ?", Long.class, u, from, to);
            case "tasks" -> jdbc.queryForObject("select count(*) from tasks where user_id = ? and scope = 'personal' and status = 'done' and completed_at >= ? and completed_at < ?", Long.class, u, from, to);
            case "typing" -> jdbc.queryForObject("select count(*) from typing_attempts where user_id = ? and completed_at >= ? and completed_at < ?", Long.class, u, from, to);
            case "room_study" -> jdbc.queryForObject("select coalesce(sum(duration_seconds), 0) / 60 from study_sessions where user_id = ? and session_type = 'focus' and room_id is not null and started_at >= ? and started_at < ?", Long.class, u, from, to);
            default -> 0L;
        };
    }

    @Transactional
    public RewardDtos.ClaimResult claim(UUID userId, UUID assignmentId) {
        jdbc.query("select pg_advisory_xact_lock(hashtext(?))", rs -> { }, "quests:" + userId);
        ZoneId z = rewards.zoneOf(userId);
        LocalDate today = clock.instant().atZone(z).toLocalDate();
        List<Object[]> row = jdbc.query("select u.status, u.assigned_date, q.xp_reward, q.coin_reward from user_daily_quests u join daily_quests q on q.id = u.quest_id where u.id = ? and u.user_id = ?",
            (rs, i) -> new Object[] {rs.getString(1), rs.getObject(2, LocalDate.class), rs.getInt(3), rs.getInt(4)}, assignmentId, userId);
        if (row.isEmpty()) throw ApiException.notFound("That quest was not found.");
        Object[] r = row.get(0);
        if ("claimed".equals(r[0])) throw ApiException.conflict("ALREADY_CLAIMED", "You already claimed this reward.");
        if (!today.equals(r[1])) throw ApiException.conflict("QUEST_EXPIRED", "That quest was for an earlier day and can no longer be claimed.");
        if (!"completed".equals(r[0])) throw ApiException.conflict("NOT_COMPLETED", "Finish the quest first.");
        jdbc.update("update user_daily_quests set status = 'claimed', claimed_at = now() where id = ?", assignmentId);
        RewardDtos.Award a = rewards.award(userId, "quest", "quest", assignmentId, (int) r[2], (int) r[3]);
        RewardDtos.QuestView v = jdbc.queryForObject(VIEW + " where u.id = ?", QuestService::map, assignmentId);
        return new RewardDtos.ClaimResult(v, rewards.summary(userId), a != null && a.leveledUp());
    }
}
