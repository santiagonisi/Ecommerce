import type { Pool } from "pg";

export type Store = {
  id: string;
  name: string;
  slug: string;
};

export type StoreSettings = {
  description: string;
  contactEmail: string | null;
  contactPhone: string | null;
  pickupEnabled: boolean;
  shippingEnabled: boolean;
  shippingCost: string;
  pickupInstructions: string;
  shippingInstructions: string;
  isPublished: boolean;
};

export type StoreDetails = Store & StoreSettings & {
  role: "owner" | "staff";
};

export type PublicStore = Store & Omit<StoreSettings, "isPublished">;

const defaultStoreSettings: StoreSettings = {
  description: "",
  contactEmail: null,
  contactPhone: null,
  pickupEnabled: true,
  shippingEnabled: false,
  shippingCost: "0",
  pickupInstructions: "",
  shippingInstructions: "",
  isPublished: false,
};

export async function createStoreForUser(
  pool: Pool,
  userId: string,
  name: string,
  slug: string,
  settings: StoreSettings = defaultStoreSettings,
): Promise<Store> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query<Store>(
      `INSERT INTO stores (
         name, slug, description, contact_email, contact_phone, pickup_enabled,
         shipping_enabled, shipping_cost, pickup_instructions, shipping_instructions,
         is_published
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING id, name, slug`,
      [
        name,
        slug,
        settings.description,
        settings.contactEmail,
        settings.contactPhone,
        settings.pickupEnabled,
        settings.shippingEnabled,
        settings.shippingCost,
        settings.pickupInstructions,
        settings.shippingInstructions,
        settings.isPublished,
      ],
    );
    const store = result.rows[0];
    await client.query(
      "INSERT INTO store_members (store_id, user_id, role) VALUES ($1, $2, 'owner')",
      [store.id, userId],
    );
    await client.query("COMMIT");
    return store;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getStoreForUser(
  pool: Pool,
  userId: string,
  slug: string,
): Promise<StoreDetails | null> {
  const result = await pool.query<StoreDetails>(
    `SELECT stores.id, stores.name, stores.slug, stores.description,
            stores.contact_email AS "contactEmail",
            stores.contact_phone AS "contactPhone",
            stores.pickup_enabled AS "pickupEnabled",
            stores.shipping_enabled AS "shippingEnabled",
            stores.shipping_cost::text AS "shippingCost",
            stores.pickup_instructions AS "pickupInstructions",
            stores.shipping_instructions AS "shippingInstructions",
            stores.is_published AS "isPublished",
            store_members.role
     FROM stores
     INNER JOIN store_members ON store_members.store_id = stores.id
     WHERE stores.slug = $1 AND store_members.user_id = $2`,
    [slug, userId],
  );
  return result.rows[0] ?? null;
}

export async function updateStoreSettingsForUser(
  pool: Pool,
  userId: string,
  slug: string,
  name: string,
  settings: StoreSettings,
): Promise<Store | null> {
  const result = await pool.query<Store>(
    `UPDATE stores
     SET name = $3, description = $4, contact_email = $5, contact_phone = $6,
         pickup_enabled = $7, shipping_enabled = $8, shipping_cost = $9,
         pickup_instructions = $10, shipping_instructions = $11,
         is_published = $12
     WHERE slug = $1 AND EXISTS (
       SELECT 1 FROM store_members
       WHERE store_members.store_id = stores.id
         AND store_members.user_id = $2
         AND store_members.role = 'owner'
     )
     RETURNING id, name, slug`,
    [
      slug,
      userId,
      name,
      settings.description,
      settings.contactEmail,
      settings.contactPhone,
      settings.pickupEnabled,
      settings.shippingEnabled,
      settings.shippingCost,
      settings.pickupInstructions,
      settings.shippingInstructions,
      settings.isPublished,
    ],
  );
  return result.rows[0] ?? null;
}

export async function listStoresForUser(pool: Pool, userId: string): Promise<Store[]> {
  const result = await pool.query<Store>(
    `SELECT stores.id, stores.name, stores.slug
     FROM stores
     INNER JOIN store_members ON store_members.store_id = stores.id
     WHERE store_members.user_id = $1
     ORDER BY stores.created_at, stores.id`,
    [userId],
  );
  return result.rows;
}

export async function getPublishedStoreBySlug(
  pool: Pool,
  slug: string,
): Promise<PublicStore | null> {
  const result = await pool.query<PublicStore>(
    `SELECT id, name, slug, description,
            contact_email AS "contactEmail",
            contact_phone AS "contactPhone",
            pickup_enabled AS "pickupEnabled",
            shipping_enabled AS "shippingEnabled",
            shipping_cost::text AS "shippingCost",
            pickup_instructions AS "pickupInstructions",
            shipping_instructions AS "shippingInstructions"
     FROM stores
     WHERE slug = $1 AND is_published = true`,
    [slug],
  );
  return result.rows[0] ?? null;
}
