package com.studyhaven.rewards;

import static com.studyhaven.user.UserController.id;

import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
public class RewardsController {
    private final RewardService rewards;
    private final QuestService quests;
    private final AchievementService achievements;
    public RewardsController(RewardService rewards, QuestService quests, AchievementService achievements) { this.rewards = rewards; this.quests = quests; this.achievements = achievements; }

    @GetMapping("/achievements") public java.util.List<AchievementService.AchievementView> achievements(@AuthenticationPrincipal Jwt jwt) { return achievements.list(id(jwt)); }

    @GetMapping("/rewards/summary") public RewardDtos.Summary summary(@AuthenticationPrincipal Jwt jwt) { return rewards.summary(id(jwt)); }
    @GetMapping("/quests/daily") public RewardDtos.DailyQuests daily(@AuthenticationPrincipal Jwt jwt) { return quests.daily(id(jwt)); }
    /** questId is the id of today's quest as returned by GET /quests/daily. */
    @PostMapping("/quests/{questId}/claim") public RewardDtos.ClaimResult claim(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID questId) { return quests.claim(id(jwt), questId); }
}
