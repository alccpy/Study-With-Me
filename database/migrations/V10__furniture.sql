-- Phase 10c: furniture shop, inventory and room layouts.
-- Purchases are recorded in the same ledger as rewards (type 'purchase', currency 'coins', amount = price).

ALTER TABLE reward_transactions DROP CONSTRAINT reward_transactions_transaction_type_check;
ALTER TABLE reward_transactions ADD CONSTRAINT reward_transactions_transaction_type_check CHECK (transaction_type IN ('focus', 'task', 'typing', 'quest', 'achievement', 'purchase'));

-- width/depth (metres, the floor footprint at rotation 0) and walkable are additions to the documented columns:
-- the server needs them to keep items inside the room and stop solid items overlapping each other.
CREATE TABLE furniture_items (
  id          UUID PRIMARY KEY,
  name        VARCHAR(60)  NOT NULL UNIQUE,
  category    VARCHAR(30)  NOT NULL,
  description VARCHAR(200) NOT NULL,
  price       BIGINT       NOT NULL CHECK (price > 0),
  asset_path  VARCHAR(60)  NOT NULL UNIQUE,   -- key of the model the client builds in code
  available   BOOLEAN      NOT NULL DEFAULT TRUE,
  width       NUMERIC(4,2) NOT NULL CHECK (width > 0),
  depth       NUMERIC(4,2) NOT NULL CHECK (depth > 0),
  walkable    BOOLEAN      NOT NULL DEFAULT FALSE
);

-- own one of each, no selling
CREATE TABLE user_inventory (
  id           UUID PRIMARY KEY,
  user_id      UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  furniture_id UUID        NOT NULL REFERENCES furniture_items (id),
  quantity     INTEGER     NOT NULL DEFAULT 1 CHECK (quantity = 1),
  purchased_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, furniture_id)
);

-- room_id NULL = the owner's personal room. An inventory item is placed in at most one spot.
CREATE TABLE room_furniture (
  id           UUID PRIMARY KEY,
  room_id      UUID REFERENCES study_rooms (id) ON DELETE CASCADE,
  owner_id     UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  inventory_id UUID        NOT NULL UNIQUE REFERENCES user_inventory (id) ON DELETE CASCADE,
  position_x   DOUBLE PRECISION NOT NULL,
  position_y   DOUBLE PRECISION NOT NULL DEFAULT 0,
  position_z   DOUBLE PRECISION NOT NULL,
  rotation_y   DOUBLE PRECISION NOT NULL DEFAULT 0,
  scale_data   JSONB,
  placed_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX room_furniture_room_idx ON room_furniture (room_id);
CREATE INDEX room_furniture_owner_idx ON room_furniture (owner_id) WHERE room_id IS NULL;

INSERT INTO furniture_items (id, name, category, description, price, asset_path, width, depth, walkable) VALUES
  (gen_random_uuid(), 'Cozy Armchair',  'furniture', 'A soft armchair for reading breaks.',      120, 'armchair',    1.00, 1.00, FALSE),
  (gen_random_uuid(), 'Beanbag',        'seating',   'Squishy and low, good for a nap.',          80, 'beanbag',     0.90, 0.90, FALSE),
  (gen_random_uuid(), 'Floor Cushion',  'seating',   'A round cushion for sitting on the floor.', 30, 'cushion',     0.60, 0.60, FALSE),
  (gen_random_uuid(), 'Side Table',     'tables',    'A little wooden table for a cup of tea.',   60, 'side-table',  0.60, 0.60, FALSE),
  (gen_random_uuid(), 'Low Bookshelf',  'storage',   'A low shelf full of books.',               150, 'bookshelf',   1.40, 0.50, FALSE),
  (gen_random_uuid(), 'Floor Lamp',     'lighting',  'A warm standing lamp.',                     70, 'floor-lamp',  0.40, 0.40, FALSE),
  (gen_random_uuid(), 'Potted Fern',    'plants',    'A leafy fern in a clay pot.',               40, 'fern',        0.50, 0.50, FALSE),
  (gen_random_uuid(), 'Tall Plant',     'plants',    'A tall plant that reaches for the light.',  65, 'tall-plant',  0.60, 0.60, FALSE),
  (gen_random_uuid(), 'Round Rug',      'rugs',      'A round woven rug.',                        90, 'round-rug',   2.00, 2.00, TRUE),
  (gen_random_uuid(), 'Striped Rug',    'rugs',      'A long striped rug.',                       90, 'striped-rug', 2.40, 1.60, TRUE),
  (gen_random_uuid(), 'Cat Bed',        'pet',       'A snug bed for your cat.',                  55, 'cat-bed',     0.70, 0.70, TRUE),
  (gen_random_uuid(), 'Storage Crate',  'storage',   'A wooden crate for odds and ends.',         35, 'crate',       0.60, 0.60, FALSE);
