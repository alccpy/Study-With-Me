-- Phase 10d: cat items (food, water, toys). They are sold in the same shop as furniture, one of each, never used up.
-- kind: 'furniture' can be placed in rooms; 'food', 'water' and 'toy' are equipped on the cat.
-- effect: happiness points a refill gives (food, water) or playfulness points per second while playing (toy); 0 for furniture.
ALTER TABLE furniture_items ADD COLUMN kind VARCHAR(10) NOT NULL DEFAULT 'furniture' CHECK (kind IN ('furniture', 'food', 'water', 'toy'));
ALTER TABLE furniture_items ADD COLUMN effect INTEGER NOT NULL DEFAULT 0 CHECK (effect >= 0);

-- What is equipped on a cat: at most one food, one water and one toy. No row means the plain kibble and tap water the cat always has.
CREATE TABLE cat_items (
  id           UUID PRIMARY KEY,
  cat_id       UUID        NOT NULL REFERENCES cats (id) ON DELETE CASCADE,
  item_type    VARCHAR(10) NOT NULL CHECK (item_type IN ('food', 'water', 'toy')),
  furniture_id UUID        NOT NULL REFERENCES furniture_items (id),
  quantity     INTEGER     NOT NULL DEFAULT 1 CHECK (quantity = 1),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (cat_id, item_type)
);

-- width/depth are required by the table but unused for cat items.
INSERT INTO furniture_items (id, name, category, description, price, asset_path, width, depth, walkable, kind, effect) VALUES
  (gen_random_uuid(), 'Tasty Pate',        'cat food',  'Soft pate. A refill cheers your cat up a little.',     40, 'food-pate',     0.5, 0.5, FALSE, 'food',   5),
  (gen_random_uuid(), 'Salmon Feast',      'cat food',  'A fancy salmon dinner. A refill cheers your cat up.',  90, 'food-salmon',   0.5, 0.5, FALSE, 'food',  10),
  (gen_random_uuid(), 'Spring Water',      'cat water', 'Cool spring water in the bowl.',                       30, 'water-spring',  0.5, 0.5, FALSE, 'water',  3),
  (gen_random_uuid(), 'Mineral Water',     'cat water', 'Crisp mineral water. A refill cheers your cat up.',    60, 'water-mineral', 0.5, 0.5, FALSE, 'water',  6),
  (gen_random_uuid(), 'Yarn Ball',         'cat toy',   'A ball of yarn to bat around.',                        35, 'toy-yarn',      0.5, 0.5, FALSE, 'toy',    4),
  (gen_random_uuid(), 'Squeaky Mouse',     'cat toy',   'A little mouse that is fun to chase.',                 50, 'toy-mouse',     0.5, 0.5, FALSE, 'toy',    6),
  (gen_random_uuid(), 'Jingle Ball',       'cat toy',   'A bell ball your cat cannot resist.',                  60, 'toy-bell',      0.5, 0.5, FALSE, 'toy',    8);
