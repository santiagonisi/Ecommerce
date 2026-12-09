import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import {
  createProductForUser,
  getPublishedProduct,
  listProductsForUser,
  listPublicProducts,
} from "./products";
import { pool } from "./pool";
import { createStoreForUser, getPublishedStoreBySlug } from "./stores";
import { parseProductInput } from "../lib/product-input";

const userIds: string[] = [];
const storeIds: string[] = [];
const runId = randomUUID();

after(async () => {
  try {
    await pool.query("DELETE FROM stores WHERE id = ANY($1::uuid[])", [storeIds]);
    await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [userIds]);
  } finally {
    await pool.end();
  }
});

test("products and public listings remain isolated to the member store", async () => {
  const users = await pool.query<{ id: string }>(
    `INSERT INTO users (email, password_hash) VALUES ($1, $3), ($2, $3) RETURNING id`,
    [`products-a-${runId}@example.test`, `products-b-${runId}@example.test`, "test-hash"],
  );
  userIds.push(...users.rows.map((user) => user.id));

  const visibleStore = await createStoreForUser(
    pool,
    userIds[0],
    "Visible store",
    `visible-${runId}`,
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
  storeIds.push(visibleStore.id);

  const product = await createProductForUser(pool, userIds[0], visibleStore.slug, {
    name: "Producto visible",
    slug: "producto-visible",
    description: "Disponible para clientes.",
    price: "2500.00",
    stock: 5,
    imageKey: null,
    active: true,
  });
  assert.ok(product);

  const hiddenProduct = await createProductForUser(pool, userIds[0], visibleStore.slug, {
    name: "Producto oculto",
    slug: "producto-oculto",
    description: "",
    price: "1000",
    stock: 0,
    imageKey: null,
    active: false,
  });
  assert.ok(hiddenProduct);

  assert.equal((await listProductsForUser(pool, userIds[0], visibleStore.slug)).length, 2);
  assert.deepEqual(await listProductsForUser(pool, userIds[1], visibleStore.slug), []);
  assert.equal(
    await createProductForUser(pool, userIds[1], visibleStore.slug, {
      name: "Acceso ajeno",
      slug: "acceso-ajeno",
      description: "",
      price: "1000",
      stock: 1,
      imageKey: null,
      active: true,
    }),
    null,
  );

  const publicProducts = await listPublicProducts(pool, visibleStore.id);
  assert.deepEqual(publicProducts.map(({ slug }) => slug), ["producto-visible"]);
  assert.equal((await getPublishedProduct(pool, visibleStore.slug, "producto-visible"))?.id, product.id);
  assert.equal(await getPublishedProduct(pool, visibleStore.slug, "producto-oculto"), null);
  assert.equal((await getPublishedStoreBySlug(pool, visibleStore.slug))?.id, visibleStore.id);
});

test("product validation rejects an image key belonging to another store", () => {
  const storeId = "11111111-1111-4111-8111-111111111111";
  const otherStoreId = "22222222-2222-4222-8222-222222222222";
  const productId = randomUUID();
  const result = parseProductInput(
    {
      name: "Producto",
      slug: "producto",
      description: "",
      price: "100.00",
      stock: 1,
      imageKey: `stores/${otherStoreId}/products/${productId}.jpg`,
      active: true,
    },
    true,
    storeId,
  );
  assert.equal(result.success, false);
});
