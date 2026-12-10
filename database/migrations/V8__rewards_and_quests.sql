-- Phase 10a: reward ledger and daily quests.
-- Deviations from docs/05_BACKEND_SCHEMA.md are listed in that file (the ledger is one row per currency; a unique index makes every award idempotent).

CREATE TABLE reward_transactions (
  id               UUID PRIMARY KEY,
  user_id          UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  transaction_type VARCHAR(20) NOT NULL CHECK (transaction_type IN ('focus', 'task', 'typing', 'quest')),
  currency_type    VARCHAR(5)  NOT NULL CHECK (currency_type IN ('xp', 'coins')),
  amount           BIGINT      NOT NULL CHECK (amount > 0),
  reference_type   VARCHAR(20) NOT NULL,
  reference_id     UUID,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- the same thing can never be rewarded twice
CREATE UNIQUE INDEX reward_transactions_ref_uq ON reward_transactions (user_id, reference_type, reference_id, currency_type) WHERE reference_id IS NOT NULL;
CREATE INDEX reward_transactions_user_idx ON reward_transactions (user_id, created_at DESC);

CREATE TABLE daily_quests (
  id          UUID PRIMARY KEY,
  title       VARCHAR(80)  NOT NULL,
  description VARCHAR(200) NOT NULL,
  quest_type  VARCHAR(20)  NOT NULL CHECK (quest_type IN ('focus_minutes', 'pomodoros', 'tasks', 'typing', 'room_study')),
  target_value INTEGER     NOT NULL CHECK (target_value > 0),
  xp_reward   INTEGER      NOT NULL CHECK (xp_reward >= 0),
  coin_reward INTEGER      NOT NULL CHECK (coin_reward >= 0),
  active      BOOLEAN      NOT NULL DEFAULT TRUE
);

CREATE TABLE user_daily_quests (
  id            UUID PRIMARY KEY,
  user_id       UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  quest_id      UUID        NOT NULL REFERENCES daily_quests (id),
  progress      INTEGER     NOT NULL DEFAULT 0 CHECK (progress >= 0),
  status        VARCHAR(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'claimed')),
  assigned_date DATE        NOT NULL,
  completed_at  TIMESTAMPTZ,
  claimed_at    TIMESTAMPTZ,
  UNIQUE (user_id, quest_id, assigned_date)
);
CREATE INDEX user_daily_quests_day_idx ON user_daily_quests (user_id, assigned_date);

INSERT INTO daily_quests (id, title, description, quest_type, target_value, xp_reward, coin_reward) VALUES
  (gen_random_uuid(), 'Warm up',            'Focus for 25 minutes today.',                 'focus_minutes', 25, 30, 10),
  (gen_random_uuid(), 'Deep work',          'Focus for 45 minutes today.',                 'focus_minutes', 45, 50, 15),
  (gen_random_uuid(), 'Marathon',           'Focus for 90 minutes today.',                 'focus_minutes', 90, 90, 25),
  (gen_random_uuid(), 'One round',          'Finish 1 focus session today.',               'pomodoros',      1, 25,  8),
  (gen_random_uuid(), 'Two rounds',         'Finish 2 focus sessions today.',              'pomodoros',      2, 45, 14),
  (gen_random_uuid(), 'Full cycle',         'Finish 4 focus sessions today.',              'pomodoros',      4, 80, 24),
  (gen_random_uuid(), 'Check one off',      'Complete 1 task today.',                      'tasks',          1, 15,  5),
  (gen_random_uuid(), 'Getting things done','Complete 3 tasks today.',                     'tasks',          3, 35, 12),
  (gen_random_uuid(), 'Clear the list',     'Complete 5 tasks today.',                     'tasks',          5, 60, 20),
  (gen_random_uuid(), 'Quick fingers',      'Finish 1 typing test today.',                 'typing',         1, 15,  5),
  (gen_random_uuid(), 'Typing practice',    'Finish 3 typing tests today.',                'typing',         3, 35, 12),
  (gen_random_uuid(), 'Study together',     'Study for 15 minutes in a shared room.',      'room_study',    15, 40, 15),
  (gen_random_uuid(), 'Group session',      'Study for 30 minutes in a shared room.',      'room_study',    30, 70, 25);
