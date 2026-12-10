-- Coins come faster (owner's request): daily quest coin rewards are doubled. Focus, task and typing coins are in RewardRules.java.
UPDATE daily_quests SET coin_reward = coin_reward * 2;
