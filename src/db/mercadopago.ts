import type { Pool } from "pg";

export type OAuthState = {
  storeId: string;
  storeSlug: string;
  userId: string;
  codeVerifier: string;
};

export type PaymentConnection = {
  providerUserId: string;
  connectedAt: Date;
};

export async function createMercadoPagoOAuthState(
  pool: Pool,
  userId: string,
  storeSlug: string,
  stateHash: string,
  codeVerifier: string,
): Promise<string | null> {
  const client = await pool.connect();
  try {
    await client.query("DELETE FROM mercadopago_oauth_states WHERE expires_at <= now()");
    const result = await client.query<{ store_id: string }>(
      `INSERT INTO mercadopago_oauth_states (state_hash, store_id, user_id, code_verifier, expires_at)
       SELECT $3, stores.id, $1, $4, now() + interval '10 minutes'
       FROM stores
       INNER JOIN store_members ON store_members.store_id = stores.id
       WHERE stores.slug = $2 AND store_members.user_id = $1 AND store_members.role = 'owner'
       RETURNING store_id`,
      [userId, storeSlug, stateHash, codeVerifier],
    );
    return result.rows[0]?.store_id ?? null;
  } finally {
    client.release();
  }
}

export async function consumeMercadoPagoOAuthState(
  pool: Pool,
  stateHash: string,
): Promise<OAuthState | null> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query<{
      store_id: string;
      store_slug: string;
      user_id: string;
      code_verifier: string;
    }>(
      `SELECT mercadopago_oauth_states.store_id, stores.slug AS store_slug,
              mercadopago_oauth_states.user_id, mercadopago_oauth_states.code_verifier
       FROM mercadopago_oauth_states
       INNER JOIN stores ON stores.id = mercadopago_oauth_states.store_id
       WHERE mercadopago_oauth_states.state_hash = $1
         AND mercadopago_oauth_states.expires_at > now()
       FOR UPDATE`,
      [stateHash],
    );
    const state = result.rows[0];
    if (!state) {
      await client.query("COMMIT");
      return null;
    }

    await client.query(
      "DELETE FROM mercadopago_oauth_states WHERE state_hash = $1",
      [stateHash],
    );
    await client.query("COMMIT");
    return {
      storeId: state.store_id,
      storeSlug: state.store_slug,
      userId: state.user_id,
      codeVerifier: state.code_verifier,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function saveMercadoPagoAccount(
  pool: Pool,
  input: {
    storeId: string;
    providerUserId: string;
    accessTokenCiphertext: string;
    refreshTokenCiphertext: string;
    accessTokenExpiresAt: Date;
    publicKey: string | null;
  },
): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM stores WHERE id = $1 FOR UPDATE", [input.storeId]);
    const current = await client.query<{ provider_user_id: string }>(
      `SELECT provider_user_id
       FROM mercadopago_accounts
       WHERE store_id = $1
       FOR UPDATE`,
      [input.storeId],
    );
    if (
      current.rows[0] &&
      current.rows[0].provider_user_id !== input.providerUserId
    ) {
      const existingOrders = await client.query(
        `SELECT 1 FROM orders
         WHERE store_id = $1
         LIMIT 1`,
        [input.storeId],
      );
      if (existingOrders.rowCount) {
        await client.query("ROLLBACK");
        return false;
      }
    }

    await client.query(
      `INSERT INTO mercadopago_accounts (
         store_id, provider_user_id, access_token_ciphertext,
         refresh_token_ciphertext, access_token_expires_at, public_key
       ) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (store_id) DO UPDATE SET
         provider_user_id = EXCLUDED.provider_user_id,
         access_token_ciphertext = EXCLUDED.access_token_ciphertext,
         refresh_token_ciphertext = EXCLUDED.refresh_token_ciphertext,
         access_token_expires_at = EXCLUDED.access_token_expires_at,
         public_key = EXCLUDED.public_key,
         is_connected = true,
         connected_at = now(),
         updated_at = now()`,
      [
        input.storeId,
        input.providerUserId,
        input.accessTokenCiphertext,
        input.refreshTokenCiphertext,
        input.accessTokenExpiresAt,
        input.publicKey,
      ],
    );
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getPaymentConnectionForUser(
  pool: Pool,
  userId: string,
  storeSlug: string,
): Promise<PaymentConnection | null> {
  const result = await pool.query<PaymentConnection>(
    `SELECT mercadopago_accounts.provider_user_id AS "providerUserId",
            mercadopago_accounts.connected_at AS "connectedAt"
     FROM mercadopago_accounts
     INNER JOIN stores ON stores.id = mercadopago_accounts.store_id
     INNER JOIN store_members ON store_members.store_id = stores.id
     WHERE stores.slug = $1 AND store_members.user_id = $2
       AND store_members.role = 'owner'
       AND mercadopago_accounts.is_connected = true`,
    [storeSlug, userId],
  );
  return result.rows[0] ?? null;
}

export async function isStorePaymentConnected(
  pool: Pool,
  storeId: string,
): Promise<boolean> {
  const result = await pool.query(
    "SELECT 1 FROM mercadopago_accounts WHERE store_id = $1 AND is_connected = true",
    [storeId],
  );
  return result.rowCount === 1;
}

export async function disconnectMercadoPagoForUser(
  pool: Pool,
  userId: string,
  storeSlug: string,
): Promise<"disconnected" | "not_found"> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const account = await client.query<{ store_id: string }>(
      `SELECT mercadopago_accounts.store_id
       FROM mercadopago_accounts
       INNER JOIN stores ON stores.id = mercadopago_accounts.store_id
       INNER JOIN store_members ON store_members.store_id = stores.id
       WHERE stores.slug = $1 AND store_members.user_id = $2
         AND store_members.role = 'owner'
       FOR UPDATE OF mercadopago_accounts`,
      [storeSlug, userId],
    );
    if (!account.rows[0]) {
      await client.query("ROLLBACK");
      return "not_found";
    }

    // Keep encrypted tokens available so delayed payment notifications can still be verified.
    await client.query(
      "UPDATE mercadopago_accounts SET is_connected = false, updated_at = now() WHERE store_id = $1",
      [account.rows[0].store_id],
    );
    await client.query("COMMIT");
    return "disconnected";
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
