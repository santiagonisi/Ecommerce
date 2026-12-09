-- Up Migration
ALTER TABLE orders
  ADD COLUMN fulfillment_status text NOT NULL DEFAULT 'not_started'
    CHECK (fulfillment_status IN (
      'not_started', 'preparing', 'ready_for_pickup', 'shipped', 'completed', 'cancelled'
    ));

CREATE TABLE order_notification_outbox (
  id bigserial PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  event_key text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sending', 'sent', 'failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  available_at timestamptz NOT NULL DEFAULT now(),
  locked_at timestamptz,
  sent_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT order_notification_outbox_order_event_unique UNIQUE (order_id, event_key)
);

CREATE INDEX order_notification_outbox_queue_idx
  ON order_notification_outbox(status, available_at, id);

-- Down Migration
DROP TABLE order_notification_outbox;
ALTER TABLE orders DROP COLUMN fulfillment_status;
