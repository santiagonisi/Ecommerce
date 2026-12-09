import "server-only";
import {
  createHash,
  randomBytes,
} from "node:crypto";
import type { Pool } from "pg";
import { decryptPaymentToken, encryptPaymentToken } from "@/lib/mercadopago-crypto";
import { saveMercadoPagoAccount } from "@/db/mercadopago";

type MercadoPagoTokens = {
  accessToken: string;
  refreshToken: string;
  providerUserId: string;
  expiresIn: number;
  publicKey: string | null;
};

type PreferenceItem = {
  id: string;
  title: string;
  quantity: number;
  unitPrice: string;
};

type PreferenceOrder = {
  id: string;
  storeSlug: string;
  customerName: string;
  customerEmail: string;
  expiresAt: Date;
  shippingCost: string;
};

export class MercadoPagoError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

function requiredEnvironment(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} debe estar configurado para Mercado Pago`);
  }
  return value;
}

function getClientCredentials() {
  const clientId = requiredEnvironment("MERCADOPAGO_CLIENT_ID");
  const clientSecret = requiredEnvironment("MERCADOPAGO_CLIENT_SECRET");
  const redirectUri = new URL(requiredEnvironment("MERCADOPAGO_REDIRECT_URI"));
  if (process.env.NODE_ENV === "production" && redirectUri.protocol !== "https:") {
    throw new Error("MERCADOPAGO_REDIRECT_URI debe usar HTTPS en producción");
  }
  return { clientId, clientSecret, redirectUri: redirectUri.toString() };
}

function getAppBaseUrl(): URL {
  const baseUrl = new URL(requiredEnvironment("BETTER_AUTH_URL"));
  if (process.env.NODE_ENV === "production" && baseUrl.protocol !== "https:") {
    throw new Error("BETTER_AUTH_URL debe usar HTTPS en producción");
  }
  return baseUrl;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseTokenResponse(value: unknown): MercadoPagoTokens {
  if (
    !isRecord(value) ||
    typeof value.access_token !== "string" ||
    typeof value.refresh_token !== "string" ||
    (typeof value.user_id !== "number" && typeof value.user_id !== "string") ||
    typeof value.expires_in !== "number" ||
    !Number.isFinite(value.expires_in) ||
    value.expires_in <= 0
  ) {
    throw new Error("Mercado Pago devolvió una respuesta de autorización inválida");
  }

  return {
    accessToken: value.access_token,
    refreshToken: value.refresh_token,
    providerUserId: String(value.user_id),
    expiresIn: value.expires_in,
    publicKey: typeof value.public_key === "string" ? value.public_key : null,
  };
}

async function postMercadoPago(
  path: string,
  body: Record<string, unknown>,
  idempotencyKey?: string,
): Promise<unknown> {
  const response = await fetch(`https://api.mercadopago.com${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(idempotencyKey ? { "X-Idempotency-Key": idempotencyKey } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new MercadoPagoError("Mercado Pago devolvió una respuesta inválida", response.status);
  }
  if (!response.ok) {
    throw new MercadoPagoError(
      `Mercado Pago rechazó la solicitud (HTTP ${response.status})`,
      response.status,
    );
  }
  return payload;
}

export function createOAuthState(): { state: string; stateHash: string; codeVerifier: string } {
  const state = randomBytes(32).toString("base64url");
  const codeVerifier = randomBytes(32).toString("base64url");
  return {
    state,
    stateHash: createHash("sha256").update(state).digest("hex"),
    codeVerifier,
  };
}

export function createMercadoPagoAuthorizationUrl(
  state: string,
  codeVerifier: string,
): string {
  const { clientId, redirectUri } = getClientCredentials();
  const codeChallenge = createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");
  const url = new URL("https://auth.mercadopago.com/authorization");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("platform_id", "mp");
  url.searchParams.set("state", state);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

export async function exchangeMercadoPagoCode(
  code: string,
  codeVerifier: string,
): Promise<MercadoPagoTokens> {
  const { clientId, clientSecret, redirectUri } = getClientCredentials();
  const response = await postMercadoPago("/oauth/token", {
    grant_type: "authorization_code",
    client_id: clientId,
    client_secret: clientSecret,
    code,
    redirect_uri: redirectUri,
    code_verifier: codeVerifier,
  });
  return parseTokenResponse(response);
}

async function refreshMercadoPagoToken(refreshToken: string): Promise<MercadoPagoTokens> {
  const { clientId, clientSecret } = getClientCredentials();
  const response = await postMercadoPago("/oauth/token", {
    grant_type: "refresh_token",
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
  });
  return parseTokenResponse(response);
}

export async function getMercadoPagoAccessToken(
  pool: Pool,
  storeId: string,
): Promise<string | null> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query<{
      access_token_ciphertext: string;
      refresh_token_ciphertext: string;
      access_token_expires_at: Date;
    }>(
      `SELECT access_token_ciphertext, refresh_token_ciphertext, access_token_expires_at
       FROM mercadopago_accounts
       WHERE store_id = $1
       FOR UPDATE`,
      [storeId],
    );
    const account = result.rows[0];
    if (!account) {
      await client.query("ROLLBACK");
      return null;
    }

    if (account.access_token_expires_at.getTime() > Date.now() + 120_000) {
      const accessToken = decryptPaymentToken(account.access_token_ciphertext);
      await client.query("COMMIT");
      return accessToken;
    }

    const refreshed = await refreshMercadoPagoToken(
      decryptPaymentToken(account.refresh_token_ciphertext),
    );
    await client.query(
      `UPDATE mercadopago_accounts
       SET access_token_ciphertext = $2, refresh_token_ciphertext = $3,
           access_token_expires_at = now() + ($4 * interval '1 second'),
           updated_at = now()
       WHERE store_id = $1`,
      [
        storeId,
        encryptPaymentToken(refreshed.accessToken),
        encryptPaymentToken(refreshed.refreshToken),
        refreshed.expiresIn,
      ],
    );
    await client.query("COMMIT");
    return refreshed.accessToken;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function saveMercadoPagoTokens(
  pool: Pool,
  storeId: string,
  tokens: MercadoPagoTokens,
): Promise<boolean> {
  return saveMercadoPagoAccount(pool, {
    storeId,
    providerUserId: tokens.providerUserId,
    accessTokenCiphertext: encryptPaymentToken(tokens.accessToken),
    refreshTokenCiphertext: encryptPaymentToken(tokens.refreshToken),
    accessTokenExpiresAt: new Date(Date.now() + tokens.expiresIn * 1000),
    publicKey: tokens.publicKey,
  });
}

export async function createMercadoPagoPreference(
  accessToken: string,
  order: PreferenceOrder,
  products: PreferenceItem[],
): Promise<{ id: string; checkoutUrl: string }> {
  const baseUrl = getAppBaseUrl();
  const sandboxSetting = requiredEnvironment("MERCADOPAGO_SANDBOX");
  if (sandboxSetting !== "true" && sandboxSetting !== "false") {
    throw new Error("MERCADOPAGO_SANDBOX debe ser true o false");
  }
  const items = products.map((product) => ({
    id: product.id,
    title: product.title,
    quantity: product.quantity,
    currency_id: "ARS",
    unit_price: Number(product.unitPrice),
  }));
  if (Number(order.shippingCost) > 0) {
    items.push({
      id: `${order.id}-shipping`,
      title: "Envío",
      quantity: 1,
      currency_id: "ARS",
      unit_price: Number(order.shippingCost),
    });
  }

  const orderUrl = new URL(
    `/s/${encodeURIComponent(order.storeSlug)}/orders/${encodeURIComponent(order.id)}`,
    baseUrl,
  ).toString();
  const notificationUrl = new URL("/api/mercado-pago/webhook", baseUrl);
  notificationUrl.searchParams.set("order_id", order.id);
  const response = await fetch("https://api.mercadopago.com/checkout/preferences", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      "X-Idempotency-Key": order.id,
    },
    body: JSON.stringify({
      items,
      payer: {
        name: order.customerName,
        email: order.customerEmail,
      },
      external_reference: order.id,
      back_urls: {
        success: orderUrl,
        pending: orderUrl,
        failure: orderUrl,
      },
      auto_return: "approved",
      notification_url: notificationUrl.toString(),
      expires: true,
      expiration_date_from: new Date().toISOString(),
      expiration_date_to: order.expiresAt.toISOString(),
      marketplace_fee: 0,
    }),
    signal: AbortSignal.timeout(10_000),
  });

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new MercadoPagoError("Mercado Pago devolvió una respuesta inválida", response.status);
  }
  if (!response.ok || !isRecord(payload) || typeof payload.id !== "string") {
    throw new MercadoPagoError(
      `Mercado Pago no pudo crear el checkout (HTTP ${response.status})`,
      response.status,
    );
  }

  const useSandbox = process.env.MERCADOPAGO_SANDBOX === "true";
  const checkoutUrl = useSandbox ? payload.sandbox_init_point : payload.init_point;
  if (typeof checkoutUrl !== "string") {
    throw new MercadoPagoError("Mercado Pago no devolvió el enlace de pago", response.status);
  }
  const checkout = new URL(checkoutUrl);
  if (
    checkout.protocol !== "https:" ||
    !(
      checkout.hostname === "mercadopago.com" ||
      checkout.hostname.endsWith(".mercadopago.com") ||
      checkout.hostname === "mercadopago.com.ar" ||
      checkout.hostname.endsWith(".mercadopago.com.ar")
    )
  ) {
    throw new MercadoPagoError("Mercado Pago devolvió un enlace de pago no confiable", response.status);
  }
  return { id: payload.id, checkoutUrl };
}

export async function fetchMercadoPagoPayment(
  accessToken: string,
  paymentId: string,
): Promise<unknown> {
  const response = await fetch(
    `https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (!response.ok) {
    throw new MercadoPagoError(
      `Mercado Pago no pudo confirmar el pago (HTTP ${response.status})`,
      response.status,
    );
  }
  return response.json();
}

export function getMercadoPagoWebhookSecret(): string {
  return requiredEnvironment("MERCADOPAGO_WEBHOOK_SECRET");
}
