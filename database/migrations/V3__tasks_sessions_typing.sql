-- Phase 8b: personal tasks, study-session history and typing results.
-- Deviations from docs/05_BACKEND_SCHEMA.md are listed in that file (due_date is a DATE; typing_attempts gains
-- client_attempt_id, language and errors; room_id / assigned_to / passage_id arrive with the features that need them).

CREATE TABLE tasks (
  id           UUID PRIMARY KEY,
  user_id      UUID          NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  title        VARCHAR(120)  NOT NULL,
  description  VARCHAR(1000) NOT NULL DEFAULT '',
  priority     VARCHAR(10)   NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  status       VARCHAR(12)   NOT NULL DEFAULT 'todo'   CHECK (status IN ('todo', 'in_progress', 'done')),
  scope        VARCHAR(10)   NOT NULL DEFAULT 'personal' CHECK (scope IN ('personal')),
  due_date     DATE,
  completed_at TIMESTAMPTZ,
  created_at   TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CHECK ((status = 'done') = (completed_at IS NOT NULL))
);
CREATE INDEX tasks_user_idx ON tasks (user_id, created_at DESC);

CREATE TABLE study_sessions (
  id               UUID PRIMARY KEY,
  user_id          UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  session_type     VARCHAR(12) NOT NULL CHECK (session_type IN ('focus', 'short_break', 'long_break', 'countdown', 'stopwatch')),
  started_at       TIMESTAMPTZ NOT NULL,
  ended_at         TIMESTAMPTZ NOT NULL,
  duration_seconds INTEGER     NOT NULL CHECK (duration_seconds BETWEEN 0 AND 86400),
  completed        BOOLEAN     NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ended_at >= started_at)
);
-- A retried upload of the same record is ignored instead of being counted twice.
CREATE UNIQUE INDEX study_sessions_dedupe_uq ON study_sessions (user_id, started_at, session_type, ended_at);
CREATE INDEX study_sessions_user_started_idx ON study_sessions (user_id, started_at DESC);

CREATE TABLE typing_attempts (
  id                   UUID PRIMARY KEY,
  user_id              UUID          NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  client_attempt_id    UUID          NOT NULL,
  mode                 VARCHAR(10)   NOT NULL CHECK (mode IN ('time', 'word', 'accuracy', 'sentence', 'paragraph')),
  difficulty           VARCHAR(12)   NOT NULL CHECK (difficulty IN ('beginner', 'intermediate', 'advanced', 'expert', 'programming')),
  language             VARCHAR(12)   CHECK (language IN ('cpp', 'java', 'python', 'javascript', 'sql', 'html-css')),
  duration_seconds     INTEGER       NOT NULL CHECK (duration_seconds BETWEEN 1 AND 3600),
  raw_wpm              NUMERIC(7,2)  NOT NULL CHECK (raw_wpm >= 0),
  net_wpm              NUMERIC(7,2)  NOT NULL CHECK (net_wpm >= 0),
  accuracy             NUMERIC(5,2)  NOT NULL CHECK (accuracy BETWEEN 0 AND 100),
  cpm                  NUMERIC(10,2) NOT NULL CHECK (cpm >= 0),
  correct_characters   INTEGER       NOT NULL CHECK (correct_characters >= 0),
  incorrect_characters INTEGER       NOT NULL CHECK (incorrect_characters >= 0),
  errors               INTEGER       NOT NULL CHECK (errors >= 0),
  consistency          NUMERIC(5,2)  CHECK (consistency BETWEEN 0 AND 100),
  completed_at         TIMESTAMPTZ   NOT NULL,
  created_at           TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX typing_attempts_client_uq ON typing_attempts (user_id, client_attempt_id);
CREATE INDEX typing_attempts_user_completed_idx ON typing_attempts (user_id, completed_at DESC);
