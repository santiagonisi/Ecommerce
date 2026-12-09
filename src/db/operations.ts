import type { Pool } from "pg";

export type FulfillmentStatus =
  | "not_started"
  | "preparing"
  | "ready_for_pickup"
  | "shipped"
  | "completed"
  | "cancelled";

export type StoreOrderSummary = {
  id: string;
  customerName: string;
  total: string;
  status: string;
  fulfillmentStatus: FulfillmentStatus;
  fulfillmentMethod: "pickup" | "shipping";
  createdAt: Date;
};

export type StoreOrderDetails = StoreOrderSummary & {
  customerEmail: string;
  customerPhone: string;
  shippingAddress: {
    address: string;
    city: string;
    province: string;
    postalCode: string;
  } | null;
  paymentStatus: string | null;
  items: Array<{
    name: string;
    quantity: number;
    unitPrice: string;
    lineTotal: string;
  }>;
};

const orderSummaryColumns = `
  orders.id,
  orders.customer_name AS "customerName",
  orders.total::text AS total,
  orders.status,
  orders.fulfillment_status AS "fulfillmentStatus",
  orders.fulfillment_method AS "fulfillmentMethod",
  orders.created_at AS "createdAt"`;

export async function listOrdersForUser(
  pool: Pool,
  userId: string,
  storeSlug: string,
): Promise<StoreOrderSummary[]> {
  const result = await pool.query<StoreOrderSummary>(
    `SELECT ${orderSummaryColumns}
     FROM orders
     INNER JOIN stores ON stores.id = orders.store_id
     INNER JOIN store_members ON store_members.store_id = stores.id
     WHERE stores.slug = $1 AND store_members.user_id = $2
       AND store_members.role = 'owner'
     ORDER BY orders.created_at DESC, orders.id DESC
     LIMIT 50`,
    [storeSlug, userId],
  );
  return result.rows;
}

export async function getOrderForUser(
  pool: Pool,
  userId: string,
  storeSlug: string,
  orderId: string,
): Promise<StoreOrderDetails | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(orderId)) {
    return null;
  }
  const result = await pool.query<StoreOrderDetails>(
    `SELECT ${orderSummaryColumns},
            orders.customer_email AS "customerEmail",
            orders.customer_phone AS "customerPhone",
            orders.shipping_address AS "shippingAddress",
            orders.payment_status AS "paymentStatus"
     FROM orders
     INNER JOIN stores ON stores.id = orders.store_id
     INNER JOIN store_members ON store_members.store_id = stores.id
     WHERE stores.slug = $1 AND orders.id = $2
       AND store_members.user_id = $3 AND store_members.role = 'owner'`,
    [storeSlug, orderId, userId],
  );
  const order = result.rows[0];
  if (!order) return null;

  const items = await pool.query<StoreOrderDetails["items"][number]>(
    `SELECT product_name AS name, quantity, unit_price::text AS "unitPrice",
            line_total::text AS "lineTotal"
     FROM order_items
     WHERE order_id = $1
     ORDER BY id`,
    [orderId],
  );
  return { ...order, items: items.rows };
}

export async function updateOrderFulfillmentForUser(
  pool: Pool,
  userId: string,
  storeSlug: string,
  orderId: string,
  nextStatus: FulfillmentStatus,
): Promise<"updated" | "not_found" | "invalid_transition"> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query<{
      status: string;
      fulfillment_status: FulfillmentStatus;
      fulfillment_method: "pickup" | "shipping";
    }>(
      `SELECT orders.status, orders.fulfillment_status, orders.fulfillment_method
       FROM orders
       INNER JOIN stores ON stores.id = orders.store_id
       INNER JOIN store_members ON store_members.store_id = stores.id
       WHERE stores.slug = $1 AND orders.id = $2
         AND store_members.user_id = $3 AND store_members.role = 'owner'
       FOR UPDATE OF orders`,
      [storeSlug, orderId, userId],
    );
    const order = result.rows[0];
    if (!order) {
      await client.query("ROLLBACK");
      return "not_found";
    }

    const allowed =
      order.status === "paid" &&
      ((order.fulfillment_status === "preparing" &&
        ((order.fulfillment_method === "pickup" && nextStatus === "ready_for_pickup") ||
          (order.fulfillment_method === "shipping" && nextStatus === "shipped"))) ||
        ((order.fulfillment_status === "ready_for_pickup" ||
          order.fulfillment_status === "shipped") &&
          nextStatus === "completed"));
    if (!allowed) {
      await client.query("ROLLBACK");
      return "invalid_transition";
    }

    await client.query(
      `UPDATE orders
       SET fulfillment_status = $2, updated_at = now()
       WHERE id = $1`,
      [orderId, nextStatus],
    );
    await client.query(
      `INSERT INTO order_notification_outbox (order_id, event_key)
       VALUES ($1, $2)
       ON CONFLICT (order_id, event_key) DO NOTHING`,
      [orderId, `fulfillment:${nextStatus}`],
    );
    await client.query("COMMIT");
    return "updated";
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export type OrderNotification = {
  id: string;
  orderId: string;
  eventKey: string;
  attempts: number;
  customerName: string;
  customerEmail: string;
  storeName: string;
  storeSlug: string;
  total: string;
  fulfillmentStatus: FulfillmentStatus;
};

export async function claimOrderNotifications(
  pool: Pool,
  limit: number,
): Promise<OrderNotification[]> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query<OrderNotification>(
      `WITH candidates AS (
         SELECT id
         FROM order_notification_outbox
         WHERE (status = 'pending' AND available_at <= now())
            OR (status = 'sending' AND locked_at < now() - interval '10 minutes')
         ORDER BY created_at, id
         LIMIT $1
         FOR UPDATE SKIP LOCKED
       ), claimed AS (
         UPDATE order_notification_outbox AS notifications
         SET status = 'sending', attempts = notifications.attempts + 1,
             locked_at = now()
         FROM candidates
         WHERE notifications.id = candidates.id
         RETURNING notifications.id, notifications.order_id,
                   notifications.event_key, notifications.attempts
       )
       SELECT claimed.id, claimed.order_id AS "orderId",
                 claimed.event_key AS "eventKey",
                 claimed.attempts,
                 orders.customer_name AS "customerName",
                 orders.customer_email AS "customerEmail",
                 stores.name AS "storeName", stores.slug AS "storeSlug",
                 orders.total::text AS total,
                 orders.fulfillment_status AS "fulfillmentStatus"
       FROM claimed
       INNER JOIN orders ON orders.id = claimed.order_id
       INNER JOIN stores ON stores.id = orders.store_id`,
      [limit],
    );
    await client.query("COMMIT");
    return result.rows;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function markOrderNotificationSent(pool: Pool, id: string): Promise<void> {
  const result = await pool.query(
    `UPDATE order_notification_outbox
     SET status = 'sent', sent_at = now(), locked_at = NULL, last_error = NULL
     WHERE id = $1 AND status = 'sending'`,
    [id],
  );
  if (result.rowCount !== 1) {
    throw new Error("La notificación dejó de estar en estado de envío");
  }
}

export async function markOrderNotificationFailed(
  pool: Pool,
  id: string,
  errorType: string,
): Promise<void> {
  const result = await pool.query(
    `UPDATE order_notification_outbox
     SET status = CASE WHEN attempts >= 8 THEN 'failed' ELSE 'pending' END,
         available_at = now() + make_interval(
           secs => LEAST(3600, (30 * power(2, attempts))::integer)
         ),
         locked_at = NULL, last_error = $2
     WHERE id = $1 AND status = 'sending'`,
    [id, errorType.slice(0, 120)],
  );
  if (result.rowCount !== 1) {
    throw new Error("No se pudo registrar el fallo de la notificación");
  }
}
