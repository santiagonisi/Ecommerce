-- Up Migration
ALTER TABLE stores
  ADD COLUMN is_published boolean NOT NULL DEFAULT false;

CREATE TABLE products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 160),
  slug text NOT NULL CHECK (
    slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 120
  ),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 3000),
  price numeric(12, 2) NOT NULL CHECK (price > 0),
  stock integer NOT NULL CHECK (stock BETWEEN 0 AND 1000000),
  image_key text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT products_store_slug_unique UNIQUE (store_id, slug),
  CONSTRAINT products_image_store_key CHECK (
    image_key IS NULL OR image_key LIKE 'stores/' || store_id::text || '/products/%'
  )
);

CREATE INDEX products_store_active_created_idx
  ON products(store_id, active, created_at DESC);

-- Down Migration
DROP TABLE products;

ALTER TABLE stores
  DROP COLUMN is_published;
