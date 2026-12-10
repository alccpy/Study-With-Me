-- Phase 9a: friends, study rooms, membership and invitations (REST only; live features come in 9b to 9d).
-- Deviations from docs/05_BACKEND_SCHEMA.md are listed there.

CREATE TABLE friendships (
  id           UUID PRIMARY KEY,
  requester_id UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  addressee_id UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  status       VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (requester_id <> addressee_id)
);
-- one row per pair, whichever way round the request was sent
CREATE UNIQUE INDEX friendships_pair_uq ON friendships (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id));
CREATE INDEX friendships_addressee_idx ON friendships (addressee_id, status);
CREATE INDEX friendships_requester_idx ON friendships (requester_id, status);

CREATE TABLE study_rooms (
  id              UUID PRIMARY KEY,
  owner_id        UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  room_name       VARCHAR(40) NOT NULL,
  room_type       VARCHAR(10) NOT NULL CHECK (room_type IN ('public', 'private')),
  room_code       VARCHAR(8)  NOT NULL UNIQUE,
  maximum_members SMALLINT    NOT NULL CHECK (maximum_members BETWEEN 2 AND 8),
  room_status     VARCHAR(10) NOT NULL DEFAULT 'open' CHECK (room_status IN ('open', 'closed')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX study_rooms_public_idx ON study_rooms (room_type, room_status, created_at DESC);

CREATE TABLE room_members (
  id             UUID PRIMARY KEY,
  room_id        UUID        NOT NULL REFERENCES study_rooms (id) ON DELETE CASCADE,
  user_id        UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role           VARCHAR(10) NOT NULL CHECK (role IN ('host', 'member')),
  joined_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (room_id, user_id)
);
CREATE INDEX room_members_user_idx ON room_members (user_id);
CREATE UNIQUE INDEX room_members_one_host_uq ON room_members (room_id) WHERE role = 'host';

CREATE TABLE room_invitations (
  id              UUID PRIMARY KEY,
  room_id         UUID        NOT NULL REFERENCES study_rooms (id) ON DELETE CASCADE,
  inviter_id      UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  invitee_id      UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  invitation_code VARCHAR(12) NOT NULL UNIQUE,
  status          VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  expires_at      TIMESTAMPTZ NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX room_invitations_pending_uq ON room_invitations (room_id, invitee_id) WHERE status = 'pending';
CREATE INDEX room_invitations_invitee_idx ON room_invitations (invitee_id, status);
