-- Phase 10b: achievements (badges). Progress is counted from stored data; a badge unlocks once, pays its reward once.

ALTER TABLE reward_transactions DROP CONSTRAINT reward_transactions_transaction_type_check;
ALTER TABLE reward_transactions ADD CONSTRAINT reward_transactions_transaction_type_check CHECK (transaction_type IN ('focus', 'task', 'typing', 'quest', 'achievement'));

CREATE TABLE achievements (
  id                UUID PRIMARY KEY,
  name              VARCHAR(60)  NOT NULL UNIQUE,
  description       VARCHAR(200) NOT NULL,
  achievement_type  VARCHAR(30)  NOT NULL CHECK (achievement_type IN ('study_hours', 'longest_session_minutes', 'typing_attempts', 'typing_wpm', 'typing_perfect')),
  requirement_value INTEGER      NOT NULL CHECK (requirement_value > 0),
  xp_reward         INTEGER      NOT NULL CHECK (xp_reward >= 0),
  coin_reward       INTEGER      NOT NULL CHECK (coin_reward >= 0)
);

CREATE TABLE user_achievements (
  id             UUID PRIMARY KEY,
  user_id        UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  achievement_id UUID        NOT NULL REFERENCES achievements (id),
  unlocked_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, achievement_id)
);

INSERT INTO achievements (id, name, description, achievement_type, requirement_value, xp_reward, coin_reward) VALUES
  (gen_random_uuid(), 'First Hour',         'Study for 1 hour in total.',                   'study_hours',              1,  20,   5),
  (gen_random_uuid(), 'Getting Settled',    'Study for 5 hours in total.',                  'study_hours',              5,  40,  10),
  (gen_random_uuid(), 'Ten Hour Club',      'Study for 10 hours in total.',                 'study_hours',             10,  75,  15),
  (gen_random_uuid(), 'Dedicated Student',  'Study for 25 hours in total.',                 'study_hours',             25, 120,  25),
  (gen_random_uuid(), 'Half a Hundred',     'Study for 50 hours in total.',                 'study_hours',             50, 180,  40),
  (gen_random_uuid(), 'Century of Focus',   'Study for 100 hours in total.',                'study_hours',            100, 300,  60),
  (gen_random_uuid(), 'Scholar',            'Study for 250 hours in total.',                'study_hours',            250, 500, 100),
  (gen_random_uuid(), 'Half Hour Flow',     'Focus for 30 minutes in a single session.',    'longest_session_minutes', 30,  20,   5),
  (gen_random_uuid(), 'Hour of Power',      'Focus for 60 minutes in a single session.',    'longest_session_minutes', 60,  40,  10),
  (gen_random_uuid(), 'Deep Dive',          'Focus for 120 minutes in a single session.',   'longest_session_minutes',120,  80,  20),
  (gen_random_uuid(), 'First Keystrokes',   'Finish 1 typing test.',                        'typing_attempts',          1,  15,   5),
  (gen_random_uuid(), 'Warming Up',         'Finish 10 typing tests.',                      'typing_attempts',         10,  30,   8),
  (gen_random_uuid(), 'Keyboard Regular',   'Finish 50 typing tests.',                      'typing_attempts',         50,  60,  15),
  (gen_random_uuid(), 'Typing Devotee',     'Finish 100 typing tests.',                     'typing_attempts',        100, 100,  25),
  (gen_random_uuid(), 'Steady Hands',       'Reach 30 net words per minute.',               'typing_wpm',              30,  20,   5),
  (gen_random_uuid(), 'Swift Fingers',      'Reach 50 net words per minute.',               'typing_wpm',              50,  40,  10),
  (gen_random_uuid(), 'Speed Typist',       'Reach 80 net words per minute.',               'typing_wpm',              80,  80,  20),
  (gen_random_uuid(), 'Lightning',          'Reach 100 net words per minute.',              'typing_wpm',             100, 150,  35),
  (gen_random_uuid(), 'Flawless',           'Finish a test of 20 seconds or more with 100% accuracy.', 'typing_perfect', 1,  30, 10),
  (gen_random_uuid(), 'Perfectionist',      'Finish 10 flawless tests of 20 seconds or more.',         'typing_perfect', 10, 100, 25);
