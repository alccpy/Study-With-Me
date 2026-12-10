package com.studyhaven.rewards;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public final class RewardDtos {
    private RewardDtos() {}

    public record Summary(int level, long xp, long xpIntoLevel, long xpForNextLevel, long coins, int studyStreak) {}
    /** id is the assignment (what you claim). */
    public record QuestView(UUID id, String title, String description, String questType, int target, int progress, int xpReward, int coinReward, String status, Instant completedAt) {}
    public record DailyQuests(LocalDate date, String timezone, Instant resetsAt, List<QuestView> quests) {}
    public record ClaimResult(QuestView quest, Summary summary, boolean leveledUp) {}
    /** What one action earned. */
    public record Award(long xp, long coins, int level, boolean leveledUp) {}
}
