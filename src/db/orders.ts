import type { Pool, PoolClient } from "pg";

export type OrderLineRequest = {
  productId: string;
  quantity: number;
};

export type CheckoutInput = {
  storeSlug: string;
  checkoutKey: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  fulfillmentMethod: "pickup" | "shipping";
  shippingAddress: {
    address: string;
    city: string;
    province: string;
    postalCode: string;
  } | null;
  items: OrderLineRequest[];
};

export type OrderForPayment = {
  id: string;
  storeId: string;
  storeSlug: string;
  checkoutKey: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  fulfillmentMethod: "pickup" | "shipping";
  subtotal: string;
  shippingCost: string;
  total: string;
  status: string;
  paymentUrl: string | null;
  expiresAt: Date;
};

export type OrderItemForPayment = {
  productId: string;
  name: string;
  slug: string;
  unitPrice: string;
  quantity: number;
};

export type CreateOrderResult =
  | {
      kind: "created" | "needs_preference" | "existing";
      order: OrderForPayment;
      items: OrderItemForPayment[];
    }
  | { kind: "unavailable"; reason: string };

function cents(value: string): bigint {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0"));
}

function money(value: bigint): string {
  const whole = value / BigInt(100);
  const fraction = String(value % BigInt(100)).padStart(2, "0");
  return `${whole}.${fraction}`;
}

async function getOrderItems(
  client: PoolClient,
  orderId: string,
): Promise<OrderItemForPayment[]> {
  const result = await client.query<OrderItemForPayment>(
    `SELECT product_id AS "productId", product_name AS name,
            product_slug AS slug, unit_price::text AS "unitPrice", quantity
     FROM order_items
     WHERE order_id = $1
     ORDER BY id`,
    [orderId],
  );
  return result.rows;
}

async function restoreOrderInventory(
  client: PoolClient,
  orderId: string,
): Promise<void> {
  const items = await client.query<{ product_id: string; quantity: number }>(
    `SELECT product_id, sum(quantity)::integer AS quantity
     FROM order_items
     WHERE order_id = $1
     GROUP BY product_id`,
    [orderId],
  );
  for (const item of items.rows) {
    await client.query(
      "UPDATE products SET stock = stock + $2, updated_at = now() WHERE id = $1",
      [item.product_id, item.quantity],
    );
  }
}

async function enqueueOrderNotification(
  client: PoolClient,
  orderId: string,
  eventKey: string,
): Promise<void> {
  await client.query(
    `INSERT INTO order_notification_outbox (order_id, event_key)
     VALUES ($1, $2)
     ON CONFLICT (order_id, event_key) DO NOTHING`,
    [orderId, eventKey],
  );
}

export async function createPendingOrder(
  pool: Pool,
  input: CheckoutInput,
): Promise<CreateOrderResult> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const storeResult = await client.query<{
      id: string;
      pickup_enabled: boolean;
      shipping_enabled: boolean;
      shipping_cost: string;
    }>(
      `SELECT id, pickup_enabled, shipping_enabled, shipping_cost::text
       FROM stores
       WHERE slug = $1 AND is_published = true
       FOR KEY SHARE`,
      [input.storeSlug],
    );
    const store = storeResult.rows[0];
    if (!store) {
      await client.query("ROLLBACK");
      return { kind: "unavailable", reason: "La tienda no está disponible." };
    }

    const existing = await client.query<OrderForPayment>(
      `SELECT id, store_id AS "storeId", $1::text AS "storeSlug",
              checkout_key AS "checkoutKey", customer_name AS "customerName",
              customer_email AS "customerEmail", customer_phone AS "customerPhone",
              fulfillment_method AS "fulfillmentMethod",
              subtotal::text AS subtotal, shipping_cost::text AS "shippingCost",
              total::text AS total, status, payment_url AS "paymentUrl",
              expires_at AS "expiresAt"
       FROM orders
       WHERE store_id = $2 AND checkout_key = $3
       FOR UPDATE`,
      [input.storeSlug, store.id, input.checkoutKey],
    );
    if (existing.rows[0]) {
      const order = existing.rows[0];
      if (order.status !== "pending_payment") {
        await client.query("ROLLBACK");
        return { kind: "unavailable", reason: "Este intento de pago ya no está disponible." };
      }
      if (!order.paymentUrl) {
        const accountResult = await client.query(
          `SELECT store_id FROM mercadopago_accounts
           WHERE store_id = $1 AND is_connected = true
           FOR KEY SHARE`,
          [store.id],
        );
        if (accountResult.rowCount !== 1) {
          await client.query("ROLLBACK");
          return {
            kind: "unavailable",
            reason: "Esta tienda no puede recibir pagos en este momento.",
          };
        }
      }
      const items = await getOrderItems(client, order.id);
      await client.query("COMMIT");
      return {
        kind: order.paymentUrl ? "existing" : "needs_preference",
        order,
        items,
      };
    }

    const accountResult = await client.query(
      `SELECT store_id FROM mercadopago_accounts
       WHERE store_id = $1 AND is_connected = true
       FOR KEY SHARE`,
      [store.id],
    );
    if (accountResult.rowCount !== 1) {
      await client.query("ROLLBACK");
      return { kind: "unavailable", reason: "Esta tienda no puede recibir pagos en este momento." };
    }

    if (input.fulfillmentMethod === "pickup" && !store.pickup_enabled) {
      await client.query("ROLLBACK");
      return { kind: "unavailable", reason: "Esta tienda no ofrece retiro." };
    }
    if (input.fulfillmentMethod === "shipping" && !store.shipping_enabled) {
      await client.query("ROLLBACK");
      return { kind: "unavailable", reason: "Esta tienda no ofrece envío." };
    }

    const productIds = input.items.map((item) => item.productId);
    const productsResult = await client.query<{
      id: string;
      name: string;
      slug: string;
      price: string;
      stock: number;
    }>(
      `SELECT id, name, slug, price::text AS price, stock
       FROM products
       WHERE store_id = $1 AND id = ANY($2::uuid[]) AND active = true
       ORDER BY id
       FOR UPDATE`,
      [store.id, productIds],
    );
    const retriedOrder = await client.query<OrderForPayment>(
      `SELECT id, store_id AS "storeId", $1::text AS "storeSlug",
              checkout_key AS "checkoutKey", customer_name AS "customerName",
              customer_email AS "customerEmail", customer_phone AS "customerPhone",
              fulfillment_method AS "fulfillmentMethod",
              subtotal::text AS subtotal, shipping_cost::text AS "shippingCost",
              total::text AS total, status, payment_url AS "paymentUrl",
              expires_at AS "expiresAt"
       FROM orders
       WHERE store_id = $2 AND checkout_key = $3
       FOR UPDATE`,
      [input.storeSlug, store.id, input.checkoutKey],
    );
    if (retriedOrder.rows[0]) {
      const order = retriedOrder.rows[0];
      if (order.status !== "pending_payment") {
        await client.query("ROLLBACK");
        return { kind: "unavailable", reason: "Este intento de pago ya no está disponible." };
      }
      const items = await getOrderItems(client, order.id);
      await client.query("COMMIT");
      return {
        kind: order.paymentUrl ? "existing" : "needs_preference",
        order,
        items,
      };
    }

    if (productsResult.rows.length !== input.items.length) {
      await client.query("ROLLBACK");
      return { kind: "unavailable", reason: "Uno o más productos ya no están disponibles." };
    }

    const orderIdByProduct = new Map(
      input.items.map((item) => [item.productId, item.quantity]),
    );
    let subtotalCents = BigInt(0);
    for (const product of productsResult.rows) {
      const quantity = orderIdByProduct.get(product.id);
      if (!quantity || product.stock < quantity) {
        await client.query("ROLLBACK");
        return { kind: "unavailable", reason: `${product.name} no tiene stock suficiente.` };
      }
      subtotalCents += cents(product.price) * BigInt(quantity);
    }

    const shippingCost =
      input.fulfillmentMethod === "shipping" ? store.shipping_cost : "0.00";
    const totalCents = subtotalCents + cents(shippingCost);
    if (totalCents > BigInt("99999999999999")) {
      await client.query("ROLLBACK");
      return { kind: "unavailable", reason: "El total del pedido supera el límite permitido." };
    }

    const orderResult = await client.query<Omit<OrderForPayment, "storeSlug">>(
      `INSERT INTO orders (
         store_id, checkout_key, customer_name, customer_email, customer_phone,
         fulfillment_method, shipping_address, subtotal, shipping_cost, total
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10)
       RETURNING id, store_id AS "storeId",
                 checkout_key AS "checkoutKey", customer_name AS "customerName",
                 customer_email AS "customerEmail", customer_phone AS "customerPhone",
                 fulfillment_method AS "fulfillmentMethod",
                 subtotal::text AS subtotal, shipping_cost::text AS "shippingCost",
                 total::text AS total, status, payment_url AS "paymentUrl",
                 expires_at AS "expiresAt"`,
      [
        store.id,
        input.checkoutKey,
        input.customerName,
        input.customerEmail,
        input.customerPhone,
        input.fulfillmentMethod,
        input.shippingAddress ? JSON.stringify(input.shippingAddress) : null,
        money(subtotalCents),
        shippingCost,
        money(totalCents),
      ],
    );
    const order: OrderForPayment = {
      ...orderResult.rows[0],
      storeSlug: input.storeSlug,
    };

    for (const product of productsResult.rows) {
      const quantity = orderIdByProduct.get(product.id);
      if (!quantity) continue;

      await client.query(
        "UPDATE products SET stock = stock - $2, updated_at = now() WHERE id = $1",
        [product.id, quantity],
      );
      await client.query(
        `INSERT INTO order_items (
           order_id, product_id, product_name, product_slug, unit_price, quantity, line_total
         ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          order.id,
          product.id,
          product.name,
          product.slug,
          product.price,
          quantity,
          money(cents(product.price) * BigInt(quantity)),
        ],
      );
    }

    await client.query("COMMIT");
    const items = productsResult.rows.map((product) => ({
      productId: product.id,
      name: product.name,
      slug: product.slug,
      unitPrice: product.price,
      quantity: orderIdByProduct.get(product.id) ?? 0,
    }));
    return { kind: "created", order, items };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getOrderByCheckoutKey(
  pool: Pool,
  storeSlug: string,
  checkoutKey: string,
): Promise<OrderForPayment | null> {
  const result = await pool.query<OrderForPayment>(
    `SELECT orders.id, orders.store_id AS "storeId", stores.slug AS "storeSlug",
            orders.checkout_key AS "checkoutKey",
            orders.customer_name AS "customerName",
            orders.customer_email AS "customerEmail",
            orders.customer_phone AS "customerPhone",
            orders.fulfillment_method AS "fulfillmentMethod",
            orders.subtotal::text AS subtotal,
            orders.shipping_cost::text AS "shippingCost",
            orders.total::text AS total, orders.status,
            orders.payment_url AS "paymentUrl", orders.expires_at AS "expiresAt"
     FROM orders
     INNER JOIN stores ON stores.id = orders.store_id
     WHERE stores.slug = $1 AND orders.checkout_key = $2`,
    [storeSlug, checkoutKey],
  );
  return result.rows[0] ?? null;
}

export async function saveOrderPreference(
  pool: Pool,
  orderId: string,
  preferenceId: string,
  paymentUrl: string,
): Promise<boolean> {
  const result = await pool.query(
    `UPDATE orders
     SET payment_preference_id = $2, payment_url = $3, updated_at = now()
     WHERE id = $1 AND status = 'pending_payment'
       AND (payment_url IS NULL OR (payment_preference_id = $2 AND payment_url = $3))`,
    [orderId, preferenceId, paymentUrl],
  );
  return result.rowCount === 1;
}

export async function cancelOrderAndReleaseInventory(
  pool: Pool,
  orderId: string,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const orderResult = await client.query<{ status: string; stock_released_at: Date | null }>(
      "SELECT status, stock_released_at FROM orders WHERE id = $1 FOR UPDATE",
      [orderId],
    );
    const order = orderResult.rows[0];
    if (!order || order.status !== "pending_payment" || order.stock_released_at) {
      await client.query("COMMIT");
      return;
    }

    await restoreOrderInventory(client, orderId);
    await client.query(
      `UPDATE orders
       SET status = 'cancelled', fulfillment_status = 'cancelled',
           stock_released_at = now(), updated_at = now()
       WHERE id = $1`,
      [orderId],
    );
    await enqueueOrderNotification(client, orderId, "cancelled");
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getOrderPaymentContext(
  pool: Pool,
  orderId: string,
): Promise<{ storeId: string; providerUserId: string } | null> {
  const result = await pool.query<{ storeId: string; providerUserId: string }>(
    `SELECT orders.store_id AS "storeId",
            mercadopago_accounts.provider_user_id AS "providerUserId"
     FROM orders
     INNER JOIN mercadopago_accounts ON mercadopago_accounts.store_id = orders.store_id
     WHERE orders.id = $1`,
    [orderId],
  );
  return result.rows[0] ?? null;
}

export async function applyMercadoPagoPayment(
  pool: Pool,
  orderId: string,
  payment: {
    id: string;
    status: string;
    transactionAmount: string;
    currencyId: string;
    collectorId: string;
  },
  expectedCollectorId: string,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query<{
      status: string;
      total: string;
      expires_at: Date;
      stock_released_at: Date | null;
      payment_id: string | null;
    }>(
      `SELECT status, total::text AS total, expires_at, stock_released_at, payment_id
       FROM orders
       WHERE id = $1
       FOR UPDATE`,
      [orderId],
    );
    const order = result.rows[0];
    if (!order) {
      await client.query("COMMIT");
      return;
    }

    if (
      order.payment_id === payment.id &&
      order.status === "paid" &&
      payment.status !== "refunded"
    ) {
      await client.query("COMMIT");
      return;
    }
    if (order.payment_id === payment.id && order.status === "refunded") {
      await client.query("COMMIT");
      return;
    }

    const paymentMatches =
      payment.currencyId === "ARS" &&
      cents(order.total) === cents(payment.transactionAmount) &&
      payment.collectorId === expectedCollectorId;

    if (!paymentMatches || (order.payment_id && order.payment_id !== payment.id)) {
      const updated = await client.query(
        `UPDATE orders
         SET status = 'manual_review', payment_status = $2, updated_at = now()
         WHERE id = $1 AND status <> 'refunded'`,
        [orderId, payment.status],
      );
      if (updated.rowCount === 1) {
        await enqueueOrderNotification(client, orderId, "manual_review");
      }
      await client.query("COMMIT");
      return;
    }

    if (payment.status === "approved") {
      if (
        order.status === "pending_payment" &&
        order.expires_at.getTime() > Date.now() &&
        !order.stock_released_at
      ) {
        await client.query(
          `UPDATE orders
           SET status = 'paid', payment_id = $2, payment_status = $3,
               paid_at = now(), fulfillment_status = 'preparing', updated_at = now()
           WHERE id = $1`,
          [orderId, payment.id, payment.status],
        );
        await enqueueOrderNotification(client, orderId, "paid");
      } else {
        if (order.status === "pending_payment" && !order.stock_released_at) {
          await restoreOrderInventory(client, orderId);
        }
        await client.query(
          `UPDATE orders
           SET status = 'manual_review', payment_id = $2, payment_status = $3,
               stock_released_at = COALESCE(stock_released_at, now()), updated_at = now()
           WHERE id = $1`,
          [orderId, payment.id, payment.status],
        );
        await enqueueOrderNotification(client, orderId, "manual_review");
      }
    } else if (payment.status === "rejected" || payment.status === "cancelled") {
      if (order.status === "pending_payment" && !order.stock_released_at) {
        await restoreOrderInventory(client, orderId);
      }
      const updated = await client.query(
        `UPDATE orders
         SET status = 'rejected', payment_id = $2, payment_status = $3,
             stock_released_at = COALESCE(stock_released_at, now()),
             fulfillment_status = 'cancelled', updated_at = now()
         WHERE id = $1 AND status = 'pending_payment'`,
        [orderId, payment.id, payment.status],
      );
      if (updated.rowCount === 1) {
        await enqueueOrderNotification(client, orderId, "rejected");
      }
    } else if (payment.status === "refunded" && order.status === "paid") {
      await client.query(
        `UPDATE orders
         SET status = 'refunded', payment_id = $2, payment_status = $3, updated_at = now()
         WHERE id = $1`,
        [orderId, payment.id, payment.status],
      );
      await enqueueOrderNotification(client, orderId, "refunded");
    } else if (
      ["pending", "in_process", "authorized"].includes(payment.status) &&
      order.status === "pending_payment" &&
      !order.stock_released_at
    ) {
      await client.query(
        `UPDATE orders
         SET payment_id = $2, payment_status = $3, updated_at = now()
         WHERE id = $1`,
        [orderId, payment.id, payment.status],
      );
    } else if (order.status !== "refunded") {
      const updated = await client.query(
        `UPDATE orders
         SET status = 'manual_review', payment_id = COALESCE(payment_id, $2),
             payment_status = $3, updated_at = now()
         WHERE id = $1`,
        [orderId, payment.id, payment.status],
      );
      if (updated.rowCount === 1) {
        await enqueueOrderNotification(client, orderId, "manual_review");
      }
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function expirePendingOrders(pool: Pool): Promise<number> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const expired = await client.query<{ id: string }>(
      `SELECT id
       FROM orders
       WHERE status = 'pending_payment' AND expires_at <= now()
       ORDER BY expires_at
       LIMIT 100
       FOR UPDATE SKIP LOCKED`,
    );
    for (const order of expired.rows) {
      await restoreOrderInventory(client, order.id);
      const updated = await client.query(
        `UPDATE orders
         SET status = 'expired', stock_released_at = now(),
             fulfillment_status = 'cancelled', updated_at = now()
         WHERE id = $1 AND status = 'pending_payment'`,
        [order.id],
      );
      if (updated.rowCount === 1) {
        await enqueueOrderNotification(client, order.id, "expired");
      }
    }
    await client.query("COMMIT");
    return expired.rows.length;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getPublicOrder(
  pool: Pool,
  storeSlug: string,
  orderId: string,
): Promise<{
  id: string;
  storeName: string;
  storeSlug: string;
  total: string;
  status: string;
  paymentUrl: string | null;
  createdAt: Date;
  items: Array<{ name: string; quantity: number; lineTotal: string }>;
} | null> {
  const result = await pool.query<{
    id: string;
    storeName: string;
    storeSlug: string;
    total: string;
    status: string;
    paymentUrl: string | null;
    createdAt: Date;
  }>(
    `SELECT orders.id, stores.name AS "storeName", stores.slug AS "storeSlug",
            orders.total::text AS total, orders.status,
            orders.payment_url AS "paymentUrl", orders.created_at AS "createdAt"
     FROM orders
     INNER JOIN stores ON stores.id = orders.store_id
     WHERE orders.id = $1 AND stores.slug = $2`,
    [orderId, storeSlug],
  );
  const order = result.rows[0];
  if (!order) return null;

  const items = await pool.query<{ name: string; quantity: number; lineTotal: string }>(
    `SELECT product_name AS name, quantity, line_total::text AS "lineTotal"
     FROM order_items
     WHERE order_id = $1
     ORDER BY id`,
    [orderId],
  );
  return { ...order, items: items.rows };
}
