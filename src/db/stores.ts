import type { Pool } from "pg";

export type Store = {
  id: string;
  name: string;
  slug: string;
};

export async function createStoreForUser(
  pool: Pool,
  userId: string,
  name: string,
  slug: string,
): Promise<Store> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query<Store>(
      "INSERT INTO stores (name, slug) VALUES ($1, $2) RETURNING id, name, slug",
      [name, slug],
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
