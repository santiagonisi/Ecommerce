-- Up Migration
CREATE TABLE mercadopago_accounts (
  store_id uuid PRIMARY KEY REFERENCES stores(id) ON DELETE CASCADE,
  provider_user_id text NOT NULL,
  access_token_ciphertext text NOT NULL,
  refresh_token_ciphertext text NOT NULL,
  access_token_expires_at timestamptz NOT NULL,
  public_key text,
  is_connected boolean NOT NULL DEFAULT true,
  connected_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE mercadopago_oauth_states (
  state_hash text PRIMARY KEY,
  store_id uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_verifier text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX mercadopago_oauth_states_expires_at_idx
  ON mercadopago_oauth_states(expires_at);

CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES stores(id) ON DELETE RESTRICT,
  checkout_key uuid NOT NULL,
  customer_name text NOT NULL CHECK (length(trim(customer_name)) BETWEEN 1 AND 120),
  customer_email text NOT NULL CHECK (length(customer_email) <= 254),
  customer_phone text NOT NULL CHECK (length(trim(customer_phone)) BETWEEN 1 AND 32),
  fulfillment_method text NOT NULL CHECK (fulfillment_method IN ('pickup', 'shipping')),
  shipping_address jsonb,
  subtotal numeric(15, 2) NOT NULL CHECK (subtotal > 0),
  shipping_cost numeric(15, 2) NOT NULL DEFAULT 0 CHECK (shipping_cost >= 0),
  total numeric(15, 2) NOT NULL CHECK (total = subtotal + shipping_cost),
  status text NOT NULL DEFAULT 'pending_payment' CHECK (
    status IN ('pending_payment', 'paid', 'rejected', 'cancelled', 'expired', 'manual_review', 'refunded')
  ),
  payment_preference_id text UNIQUE,
  payment_url text,
  payment_id text UNIQUE,
  payment_status text,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '2 hours'),
  stock_released_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT orders_fulfillment_address CHECK (
    (fulfillment_method = 'shipping' AND shipping_address IS NOT NULL)
    OR (fulfillment_method = 'pickup' AND shipping_address IS NULL AND shipping_cost = 0)
  ),
  CONSTRAINT orders_store_checkout_key_unique UNIQUE (store_id, checkout_key)
);

CREATE INDEX orders_store_created_at_idx ON orders(store_id, created_at DESC);
CREATE INDEX orders_pending_expiration_idx ON orders(expires_at) WHERE status = 'pending_payment';

CREATE TABLE order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  product_name text NOT NULL,
  product_slug text NOT NULL,
  unit_price numeric(12, 2) NOT NULL CHECK (unit_price > 0),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  line_total numeric(15, 2) NOT NULL CHECK (line_total = unit_price * quantity),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX order_items_order_id_idx ON order_items(order_id);

-- Down Migration
DROP TABLE order_items;
DROP TABLE orders;
DROP TABLE mercadopago_oauth_states;
DROP TABLE mercadopago_accounts;
