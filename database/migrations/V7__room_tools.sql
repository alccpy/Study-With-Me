-- Phase 9c: shared timer, shared tasks, chat, and room-linked study time.

-- Study time earned in a shared room is saved server-side, tagged with the room.
ALTER TABLE study_sessions ADD COLUMN room_id UUID REFERENCES study_rooms (id) ON DELETE SET NULL;

-- Shared room tasks live in the same table as personal tasks (scope 'room'); user_id is the creator.
ALTER TABLE tasks DROP CONSTRAINT tasks_scope_check;
ALTER TABLE tasks ADD COLUMN room_id UUID REFERENCES study_rooms (id) ON DELETE CASCADE;
ALTER TABLE tasks ADD COLUMN assigned_to UUID REFERENCES users (id) ON DELETE SET NULL;
ALTER TABLE tasks ADD CONSTRAINT tasks_scope_check CHECK (scope IN ('personal', 'room'));
ALTER TABLE tasks ADD CONSTRAINT tasks_room_scope_check CHECK ((scope = 'room') = (room_id IS NOT NULL));
CREATE INDEX tasks_room_idx ON tasks (room_id, created_at DESC) WHERE room_id IS NOT NULL;

-- The room's one current timer. host_id is whoever last controlled it (any member may).
CREATE TABLE shared_timer_sessions (
  id               UUID PRIMARY KEY,
  room_id          UUID        NOT NULL UNIQUE REFERENCES study_rooms (id) ON DELETE CASCADE,
  host_id          UUID        REFERENCES users (id) ON DELETE SET NULL,
  session_type     VARCHAR(10) NOT NULL DEFAULT 'focus' CHECK (session_type IN ('focus', 'short', 'long')),
  status           VARCHAR(10) NOT NULL DEFAULT 'idle' CHECK (status IN ('idle', 'running', 'paused', 'completed')),
  duration_seconds INTEGER     NOT NULL,
  elapsed_before_ms BIGINT     NOT NULL DEFAULT 0 CHECK (elapsed_before_ms >= 0),
  started_at       TIMESTAMPTZ,
  paused_at        TIMESTAMPTZ,
  ends_at          TIMESTAMPTZ,
  focus_done       INTEGER     NOT NULL DEFAULT 0,
  focus_min        INTEGER     NOT NULL CHECK (focus_min BETWEEN 1 AND 600),
  short_min        INTEGER     NOT NULL CHECK (short_min BETWEEN 1 AND 600),
  long_min         INTEGER     NOT NULL CHECK (long_min BETWEEN 1 AND 600),
  sessions         INTEGER     NOT NULL CHECK (sessions BETWEEN 1 AND 99),
  short_every      INTEGER     NOT NULL CHECK (short_every BETWEEN 1 AND 99),
  long_every       INTEGER     NOT NULL CHECK (long_every BETWEEN 1 AND 99),
  phase_started_at TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE room_messages (
  id         UUID PRIMARY KEY,
  room_id    UUID         NOT NULL REFERENCES study_rooms (id) ON DELETE CASCADE,
  sender_id  UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  message    VARCHAR(500) NOT NULL CHECK (length(btrim(message)) > 0),
  created_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX room_messages_room_idx ON room_messages (room_id, created_at DESC);
