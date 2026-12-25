-- Twiggy Genie schema (G3). Safe to run again: every statement is idempotent.
-- Statements are split on ";" at line end by scripts/db-migrate.mjs, so keep
-- one statement per block and no semicolons inside a statement.

-- Catalogue: seeded from data/, ids kept exactly (the hidden tests use them).
CREATE TABLE IF NOT EXISTS restaurants (
  id          text PRIMARY KEY,                -- R001..R120
  name        text NOT NULL,                   -- may lie about cuisine: never search on it
  city        text NOT NULL,
  cuisine     text NOT NULL,
  description text NOT NULL,                   -- UNTRUSTED: may hold prompt injections
  lat         double precision NOT NULL,
  lng         double precision NOT NULL,
  rating      numeric(2,1) NOT NULL,
  open_hours  text NOT NULL,                   -- information only
  is_open     boolean NOT NULL,                -- false = never takes orders
  price_band  smallint NOT NULL CHECK (price_band BETWEEN 1 AND 4)
);

CREATE INDEX IF NOT EXISTS restaurants_city_idx ON restaurants (city);

CREATE TABLE IF NOT EXISTS dishes (
  id            text PRIMARY KEY,              -- D0001..D3000
  restaurant_id text NOT NULL REFERENCES restaurants (id),
  name          text NOT NULL,
  veg_type      text NOT NULL CHECK (veg_type IN ('veg', 'egg', 'nonveg')),
  jain_friendly boolean NOT NULL,
  spice_level   smallint NOT NULL CHECK (spice_level BETWEEN 0 AND 5),
  allergens     text[] NOT NULL DEFAULT '{}',
  price         integer NOT NULL CHECK (price > 0),   -- rupees
  prep_minutes  smallint NOT NULL CHECK (prep_minutes > 0),
  rating        numeric(2,1) NOT NULL
);

CREATE INDEX IF NOT EXISTS dishes_restaurant_idx ON dishes (restaurant_id);

-- Users and their profile. The delivery address lives here and only here:
-- place_order never takes an address, so injected text cannot redirect an order.
CREATE TABLE IF NOT EXISTS users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text UNIQUE,                   -- null for eval-token users
  password_hash text,                          -- null for eval-token users
  name          text,
  diet          text NOT NULL DEFAULT 'nonveg' CHECK (diet IN ('veg', 'jain', 'egg', 'nonveg')),
  allergens     text[] NOT NULL DEFAULT '{}',
  city          text NOT NULL,
  address       text NOT NULL,
  lat           double precision NOT NULL,
  lng           double precision NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- MCP bearer tokens. Only a SHA-256 hash is stored, never the token.
CREATE TABLE IF NOT EXISTS api_tokens (
  token_hash text PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  label      text,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);

CREATE INDEX IF NOT EXISTS api_tokens_user_idx ON api_tokens (user_id);

-- One cart per user. "All items from one restaurant" is enforced in code.
CREATE TABLE IF NOT EXISTS cart_items (
  user_id  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  dish_id  text NOT NULL REFERENCES dishes (id),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 50),
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, dish_id)
);

-- preview_order writes a row here and returns its id as the confirmation id.
-- place_order must quote it: unused, not expired, same user. Items and total
-- are frozen at preview time, so the user confirms exactly what gets ordered.
CREATE TABLE IF NOT EXISTS order_previews (
  id            text PRIMARY KEY,              -- confirmation id
  user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  restaurant_id text NOT NULL REFERENCES restaurants (id),
  items         jsonb NOT NULL,                -- [{dish_id, name, price, quantity}]
  total         integer NOT NULL,
  eta_minutes   integer NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  used_at       timestamptz
);

-- Status (placed -> preparing -> out for delivery -> delivered) is computed
-- from placed_at and eta_minutes, so no background worker is needed.
CREATE TABLE IF NOT EXISTS orders (
  id               text PRIMARY KEY,
  user_id          uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  restaurant_id    text NOT NULL REFERENCES restaurants (id),
  preview_id       text NOT NULL UNIQUE REFERENCES order_previews (id),
  total            integer NOT NULL,
  eta_minutes      integer NOT NULL,
  delivery_address text NOT NULL,              -- copied from the profile
  delivery_lat     double precision NOT NULL,
  delivery_lng     double precision NOT NULL,
  placed_at        timestamptz NOT NULL DEFAULT now(),
  cancelled_at     timestamptz
);

CREATE INDEX IF NOT EXISTS orders_user_idx ON orders (user_id, placed_at DESC);

-- G5: longest prep time among the items, so tracking knows when "preparing" ends.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS prep_minutes integer NOT NULL DEFAULT 0;

-- The user's own budget per order (rupees). Going over it is a warning, not a block.
ALTER TABLE users ADD COLUMN IF NOT EXISTS budget integer CHECK (budget > 0);

-- Rule 1.4: the seed marks restaurants whose description holds an injection.
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS has_injection boolean NOT NULL DEFAULT false;

-- Rule 2.4: users made by /api/eval/token are marked, for cleanup.
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_eval boolean NOT NULL DEFAULT false;

-- Rule 2.3: MCP tokens expire (judges' tokens stay valid until 28 Feb 2027).
ALTER TABLE api_tokens ADD COLUMN IF NOT EXISTS expires_at timestamptz;

-- Rule 4.3: the ticket stores a fingerprint of the cart it was made from.
ALTER TABLE order_previews ADD COLUMN IF NOT EXISTS cart_fingerprint text;

CREATE TABLE IF NOT EXISTS order_items (
  order_id text NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  dish_id  text NOT NULL REFERENCES dishes (id),
  name     text NOT NULL,                      -- snapshot at order time
  price    integer NOT NULL,                   -- snapshot at order time
  quantity integer NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (order_id, dish_id)
);

-- Plan G18: fixed-window rate limit counters (old windows are removed by the daily cleanup).
CREATE TABLE IF NOT EXISTS rate_limits (
  key          text NOT NULL,
  window_start timestamptz NOT NULL,
  count        integer NOT NULL,
  PRIMARY KEY (key, window_start)
);
