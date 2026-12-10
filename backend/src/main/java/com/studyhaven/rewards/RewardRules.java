package com.studyhaven.rewards;

/**
 * The numbers that decide what is rewarded. They are not in the project documents, so they are collected here, in one place,
 * for the owner to review and change.
 */
public final class RewardRules {
    private RewardRules() {}

    /** Focus time: XP per full minute studied, one coin per COINS_PER minutes, and a bonus for finishing the whole session. */
    public static final int XP_PER_FOCUS_MINUTE = 1, MINUTES_PER_COIN = 2, FINISHED_SESSION_XP = 10, FINISHED_SESSION_COINS = 10;
    /** Time-based rewards stop after this many focus minutes in one local day (so a forged session record cannot earn without limit). */
    public static final int FOCUS_MINUTES_REWARDED_PER_DAY = 480;
    /** A completed personal task, at most TASKS_PER_DAY a day. Shared room tasks earn nothing, so friends cannot trade tasks for rewards. */
    public static final int TASK_XP = 5, TASK_COINS = 5, TASKS_PER_DAY = 10;
    /** A typing test lasting at least this long, with at least this accuracy: base XP plus one XP per 10 net WPM (up to TYPING_SPEED_XP_MAX), at most TYPING_PER_DAY a day. */
    public static final int TYPING_MIN_SECONDS = 20, TYPING_MIN_ACCURACY = 80, TYPING_XP = 5, TYPING_COINS = 2, TYPING_SPEED_XP_MAX = 10, TYPING_PER_DAY = 10;
    /** A study day counts towards the streak after this many focus minutes. */
    public static final int STREAK_MINUTES_PER_DAY = 10;
    public static final int QUESTS_PER_DAY = 3;
    /** Only things that happened in the last this-many hours earn rewards: a retried save from a phone that was offline still counts, but old data (such as an import from this browser) or invented history does not. */
    public static final int REWARD_WINDOW_HOURS = 48;

    /** Total XP needed to reach a level: level 2 at 100, level 3 at 300, level 4 at 600, level 5 at 1000 … */
    public static long xpForLevel(int level) { return level <= 1 ? 0 : 50L * level * (level - 1); }

    public static int levelForXp(long xp) {
        int level = (int) Math.floor((1 + Math.sqrt(1 + Math.max(0, xp) / 12.5)) / 2);
        while (xpForLevel(level + 1) <= xp) level++;      // guard against rounding
        while (level > 1 && xpForLevel(level) > xp) level--;
        return Math.max(1, level);
    }
}
