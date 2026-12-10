-- Phase 8d: the user's cat and saved sound presets. cat_variants already exists (V1).
-- personality is kept as in the schema document but nothing writes it yet (Phase 10 gameplay).

CREATE TABLE cats (
  id                UUID PRIMARY KEY,
  owner_id          UUID         NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
  variant_id        SMALLINT     NOT NULL REFERENCES cat_variants (id),
  cat_name          VARCHAR(40)  NOT NULL,
  personality       VARCHAR(40),
  hunger            SMALLINT     NOT NULL DEFAULT 80 CHECK (hunger      BETWEEN 0 AND 100),
  thirst            SMALLINT     NOT NULL DEFAULT 80 CHECK (thirst      BETWEEN 0 AND 100),
  energy            SMALLINT     NOT NULL DEFAULT 80 CHECK (energy      BETWEEN 0 AND 100),
  happiness         SMALLINT     NOT NULL DEFAULT 80 CHECK (happiness   BETWEEN 0 AND 100),
  playfulness       SMALLINT     NOT NULL DEFAULT 80 CHECK (playfulness BETWEEN 0 AND 100),
  current_state     VARCHAR(20),
  position_data     JSONB,
  last_simulated_at TIMESTAMPTZ,
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE sound_presets (
  id          UUID PRIMARY KEY,
  user_id     UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  preset_name VARCHAR(40)  NOT NULL,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX sound_presets_user_name_idx ON sound_presets (user_id, lower(preset_name));

CREATE TABLE sound_preset_items (
  id         UUID PRIMARY KEY,
  preset_id  UUID        NOT NULL REFERENCES sound_presets (id) ON DELETE CASCADE,
  sound_type VARCHAR(20) NOT NULL CHECK (sound_type IN ('rain','snow','wind','thunderstorm','purring','boiling','fireplace','ocean')),
  volume     REAL        NOT NULL CHECK (volume BETWEEN 0 AND 1),
  enabled    BOOLEAN     NOT NULL,
  intensity  INTEGER     NOT NULL DEFAULT 0 CHECK (intensity BETWEEN 0 AND 5),
  UNIQUE (preset_id, sound_type)
);
