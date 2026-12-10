package com.studyhaven.rewards;

import static com.studyhaven.rewards.RewardRules.*;
import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

class RewardRulesTest {
    @Test void levelsStartAtOneAndGrow() {
        assertEquals(0, xpForLevel(1)); assertEquals(100, xpForLevel(2)); assertEquals(300, xpForLevel(3)); assertEquals(600, xpForLevel(4)); assertEquals(1000, xpForLevel(5));
        assertEquals(1, levelForXp(0)); assertEquals(1, levelForXp(99)); assertEquals(2, levelForXp(100)); assertEquals(2, levelForXp(299));
        assertEquals(3, levelForXp(300)); assertEquals(3, levelForXp(599)); assertEquals(4, levelForXp(600));
    }
    @Test void levelAndThresholdsAgreeEverywhere() {
        for (long xp = 0; xp < 200_000; xp += 7) {
            int l = levelForXp(xp);
            assertTrue(xpForLevel(l) <= xp && xp < xpForLevel(l + 1), "xp " + xp + " level " + l);
        }
        assertEquals(1, levelForXp(-5));
        assertTrue(levelForXp(Long.MAX_VALUE / 4) > 1000);
    }
}
