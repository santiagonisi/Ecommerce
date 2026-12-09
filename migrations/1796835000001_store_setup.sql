-- Up Migration
ALTER TABLE stores
  ADD COLUMN description text NOT NULL DEFAULT '',
  ADD COLUMN contact_email text,
  ADD COLUMN contact_phone text,
  ADD COLUMN pickup_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN shipping_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN shipping_cost numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN pickup_instructions text NOT NULL DEFAULT '',
  ADD COLUMN shipping_instructions text NOT NULL DEFAULT '',
  ADD CONSTRAINT stores_description_length CHECK (length(description) <= 500),
  ADD CONSTRAINT stores_contact_email_nonempty CHECK (contact_email IS NULL OR trim(contact_email) <> ''),
  ADD CONSTRAINT stores_contact_phone_length CHECK (contact_phone IS NULL OR length(contact_phone) <= 32),
  ADD CONSTRAINT stores_shipping_cost_nonnegative CHECK (shipping_cost >= 0),
  ADD CONSTRAINT stores_fulfillment_enabled CHECK (pickup_enabled OR shipping_enabled);

-- Down Migration
ALTER TABLE stores
  DROP CONSTRAINT stores_fulfillment_enabled,
  DROP CONSTRAINT stores_shipping_cost_nonnegative,
  DROP CONSTRAINT stores_contact_phone_length,
  DROP CONSTRAINT stores_contact_email_nonempty,
  DROP CONSTRAINT stores_description_length,
  DROP COLUMN shipping_instructions,
  DROP COLUMN pickup_instructions,
  DROP COLUMN shipping_cost,
  DROP COLUMN shipping_enabled,
  DROP COLUMN pickup_enabled,
  DROP COLUMN contact_phone,
  DROP COLUMN contact_email,
  DROP COLUMN description;
