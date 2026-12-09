import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { Pool } from "pg";
import {
  disconnectMercadoPagoForUser,
  isStorePaymentConnected,
  saveMercadoPagoAccount,
} from "./mercadopago";
import {
  claimOrderNotifications,
  getOrderForUser,
  listOrdersForUser,
  markOrderNotificationFailed,
  markOrderNotificationSent,
  updateOrderFulfillmentForUser,
} from "./operations";
import { createProductForUser } from "./products";
import {
  cancelOrderAndReleaseInventory,
  createPendingOrder,
  applyMercadoPagoPayment,
  expirePendingOrders,
  getOrderPaymentContext,
  saveOrderPreference,
  type CheckoutInput,
} from "./orders";
import { createStoreForUser } from "./stores";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL es obligatorio para las pruebas de base de datos");
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const userIds: string[] = [];
const storeIds: string[] = [];

after(async () => {
  try {
    await pool.query(
      `DELETE FROM order_items
       WHERE order_id IN (SELECT id FROM orders WHERE store_id = ANY($1::uuid[]))`,
      [storeIds],
    );
    await pool.query("DELETE FROM orders WHERE store_id = ANY($1::uuid[])", [storeIds]);
    await pool.query(
      "DELETE FROM mercadopago_accounts WHERE store_id = ANY($1::uuid[])",
      [storeIds],
    );
    await pool.query("DELETE FROM stores WHERE id = ANY($1::uuid[])", [storeIds]);
    await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [userIds]);
  } finally {
    await pool.end();
  }
});

async function createPayableStore(stock: number) {
  const user = await pool.query<{ id: string }>(
    "INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id",
    [`orders-${randomUUID()}@example.test`, "test-hash"],
  );
  const userId = user.rows[0].id;
  userIds.push(userId);
  const store = await createStoreForUser(
    pool,
    userId,
    "Orders test store",
    `orders-${randomUUID()}`,
    {
      description: "",
      contactEmail: null,
      contactPhone: null,
      pickupEnabled: true,
      shippingEnabled: false,
      shippingCost: "0",
      pickupInstructions: "",
      shippingInstructions: "",
      isPublished: true,
    },
  );
  storeIds.push(store.id);
  await pool.query(
    `INSERT INTO mercadopago_accounts (
       store_id, provider_user_id, access_token_ciphertext,
       refresh_token_ciphertext, access_token_expires_at
     ) VALUES ($1, 'provider-test', 'encrypted-access', 'encrypted-refresh', now() + interval '1 hour')`,
    [store.id],
  );
  const product = await createProductForUser(pool, userId, store.slug, {
    name: "Test product",
    slug: "test-product",
    description: "",
    price: "2500.00",
    stock,
    imageKey: null,
    active: true,
  });
  assert.ok(product);
  return { store, product, userId };
}

function checkoutInput(
  storeSlug: string,
  checkoutKey: string,
  productId: string,
  quantity: number,
): CheckoutInput {
  return {
    storeSlug,
    checkoutKey,
    customerName: "Customer",
    customerEmail: "customer@example.test",
    customerPhone: "1122334455",
    fulfillmentMethod: "pickup",
    shippingAddress: null,
    items: [{ productId, quantity }],
  };
}

test("reserves stock, reuses the checkout URL idempotently, and releases once", async () => {
  const { store, product, userId } = await createPayableStore(3);
  const key = randomUUID();
  const first = await createPendingOrder(pool, checkoutInput(store.slug, key, product.id, 2));
  assert.equal(first.kind, "created");
  if (first.kind !== "created") return;
  assert.equal(first.order.total, "5000.00");

  const retryBeforePreference = await createPendingOrder(
    pool,
    checkoutInput(store.slug, key, product.id, 2),
  );
  assert.equal(retryBeforePreference.kind, "needs_preference");

  assert.equal(
    await saveOrderPreference(pool, first.order.id, "preference-test", "https://checkout.test"),
    true,
  );
  const retry = await createPendingOrder(pool, checkoutInput(store.slug, key, product.id, 2));
  assert.equal(retry.kind, "existing");
  if (retry.kind === "existing") {
    assert.equal(retry.order.paymentUrl, "https://checkout.test");
  }
  assert.equal(await disconnectMercadoPagoForUser(pool, userId, store.slug), "disconnected");
  assert.equal(await isStorePaymentConnected(pool, store.id), false);
  assert.equal((await getOrderPaymentContext(pool, first.order.id))?.providerUserId, "provider-test");
  assert.equal(
    await saveMercadoPagoAccount(pool, {
      storeId: store.id,
      providerUserId: "different-provider",
      accessTokenCiphertext: "new-access",
      refreshTokenCiphertext: "new-refresh",
      accessTokenExpiresAt: new Date(Date.now() + 60_000),
      publicKey: null,
    }),
    false,
  );
  const retryAfterDisconnect = await createPendingOrder(
    pool,
    checkoutInput(store.slug, key, product.id, 2),
  );
  assert.equal(retryAfterDisconnect.kind, "existing");

  await cancelOrderAndReleaseInventory(pool, first.order.id);
  await cancelOrderAndReleaseInventory(pool, first.order.id);
  const stock = await pool.query<{ stock: number }>(
    "SELECT stock FROM products WHERE id = $1",
    [product.id],
  );
  assert.equal(stock.rows[0].stock, 3);
});

test("serializes concurrent reservations so stock cannot be oversold", async () => {
  const { store, product } = await createPayableStore(3);
  const attempts = await Promise.all([
    createPendingOrder(pool, checkoutInput(store.slug, randomUUID(), product.id, 2)),
    createPendingOrder(pool, checkoutInput(store.slug, randomUUID(), product.id, 2)),
  ]);
  assert.equal(attempts.filter((attempt) => attempt.kind === "created").length, 1);
  assert.equal(attempts.filter((attempt) => attempt.kind === "unavailable").length, 1);

  const stock = await pool.query<{ stock: number }>(
    "SELECT stock FROM products WHERE id = $1",
    [product.id],
  );
  assert.equal(stock.rows[0].stock, 1);
});

test("confirms payments, advances fulfillment, queues emails, and expires reservations", async () => {
  const { store, product, userId } = await createPayableStore(2);
  const paidAttempt = await createPendingOrder(
    pool,
    checkoutInput(store.slug, randomUUID(), product.id, 1),
  );
  assert.equal(paidAttempt.kind, "created");
  if (paidAttempt.kind !== "created") return;

  const payment = {
    id: `payment-${randomUUID()}`,
    status: "approved",
    transactionAmount: "2500.00",
    currencyId: "ARS",
    collectorId: "provider-test",
  };
  await applyMercadoPagoPayment(pool, paidAttempt.order.id, payment, "provider-test");
  await applyMercadoPagoPayment(pool, paidAttempt.order.id, payment, "provider-test");
  const paidOrder = await pool.query<{ status: string }>(
    "SELECT status FROM orders WHERE id = $1",
    [paidAttempt.order.id],
  );
  assert.equal(paidOrder.rows[0].status, "paid");
  await applyMercadoPagoPayment(
    pool,
    paidAttempt.order.id,
    { ...payment, status: "pending" },
    "provider-test",
  );
  const stillPaid = await pool.query<{ status: string; fulfillment_status: string }>(
    "SELECT status, fulfillment_status FROM orders WHERE id = $1",
    [paidAttempt.order.id],
  );
  assert.equal(stillPaid.rows[0].status, "paid");
  assert.equal(stillPaid.rows[0].fulfillment_status, "preparing");
  assert.equal((await getOrderForUser(pool, userId, store.slug, paidAttempt.order.id))?.customerEmail, "customer@example.test");
  assert.equal(await getOrderForUser(pool, randomUUID(), store.slug, paidAttempt.order.id), null);
  assert.equal((await listOrdersForUser(pool, userId, store.slug)).length, 1);
  assert.equal(
    await updateOrderFulfillmentForUser(
      pool,
      userId,
      store.slug,
      paidAttempt.order.id,
      "ready_for_pickup",
    ),
    "updated",
  );
  assert.equal(
    await updateOrderFulfillmentForUser(
      pool,
      userId,
      store.slug,
      paidAttempt.order.id,
      "shipped",
    ),
    "invalid_transition",
  );
  assert.equal(
    await updateOrderFulfillmentForUser(
      pool,
      userId,
      store.slug,
      paidAttempt.order.id,
      "completed",
    ),
    "updated",
  );
  const notifications = await claimOrderNotifications(pool, 20);
  assert.ok(notifications.some((notification) => notification.eventKey === "paid"));
  assert.ok(
    notifications.some((notification) => notification.eventKey === "fulfillment:ready_for_pickup"),
  );
  const [failedNotification, ...sentNotifications] = notifications;
  assert.ok(failedNotification);
  await markOrderNotificationFailed(pool, failedNotification.id, "SMTPConnectionError");
  const failedState = await pool.query<{ status: string; attempts: number }>(
    "SELECT status, attempts FROM order_notification_outbox WHERE id = $1",
    [failedNotification.id],
  );
  assert.equal(failedState.rows[0].status, "pending");
  assert.equal(failedState.rows[0].attempts, 1);
  for (const notification of sentNotifications) {
    await markOrderNotificationSent(pool, notification.id);
  }
  await applyMercadoPagoPayment(
    pool,
    paidAttempt.order.id,
    { ...payment, status: "refunded" },
    "provider-test",
  );
  const refunded = await pool.query<{ status: string }>(
    "SELECT status FROM orders WHERE id = $1",
    [paidAttempt.order.id],
  );
  assert.equal(refunded.rows[0].status, "refunded");

  const expiringAttempt = await createPendingOrder(
    pool,
    checkoutInput(store.slug, randomUUID(), product.id, 1),
  );
  assert.equal(expiringAttempt.kind, "created");
  if (expiringAttempt.kind !== "created") return;
  await pool.query("UPDATE orders SET expires_at = now() - interval '1 minute' WHERE id = $1", [
    expiringAttempt.order.id,
  ]);
  await expirePendingOrders(pool);

  const expiredOrder = await pool.query<{ status: string }>(
    "SELECT status FROM orders WHERE id = $1",
    [expiringAttempt.order.id],
  );
  const stock = await pool.query<{ stock: number }>(
    "SELECT stock FROM products WHERE id = $1",
    [product.id],
  );
  assert.equal(expiredOrder.rows[0].status, "expired");
  assert.equal(stock.rows[0].stock, 1);
});
