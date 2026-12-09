import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { Pool } from "pg";
import {
  createStoreForUser,
  getStoreForUser,
  listStoresForUser,
  updateStoreSettingsForUser,
} from "./stores";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL es obligatorio para las pruebas de base de datos");
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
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

test("cada usuario solo obtiene las tiendas de las que es miembro", async () => {
  const users = await pool.query<{ id: string }>(
    `INSERT INTO users (email, password_hash) VALUES ($1, $3), ($2, $3) RETURNING id`,
    [`a-${runId}@example.test`, `b-${runId}@example.test`, "test-hash"],
  );
  userIds.push(...users.rows.map((user) => user.id));
  const first = await createStoreForUser(pool, userIds[0], "Tienda A", `a-${runId}`);
  storeIds.push(first.id);
  const second = await createStoreForUser(pool, userIds[1], "Tienda B", `b-${runId}`);
  storeIds.push(second.id);

  assert.deepEqual(await listStoresForUser(pool, userIds[0]), [first]);
  assert.deepEqual(await listStoresForUser(pool, userIds[1]), [second]);
  assert.deepEqual(await listStoresForUser(pool, randomUUID()), []);
});

test("no deja tiendas huérfanas si no se puede asociar al dueño", async () => {
  const slug = `orphan-${runId}`;
  await assert.rejects(createStoreForUser(pool, randomUUID(), "Tienda", slug));
  const result = await pool.query("SELECT id FROM stores WHERE slug = $1", [slug]);
  assert.equal(result.rowCount, 0);
});

test("rechaza identificadores duplicados o inválidos", async () => {
  await assert.rejects(createStoreForUser(pool, userIds[0], "Duplicada", `a-${runId}`));
  await assert.rejects(createStoreForUser(pool, userIds[0], "Inválida", "Mayúsculas y espacios"));
});

test("solo el dueño puede cambiar la configuración de entrega de una tienda", async () => {
  const slug = `settings-${runId}`;
  const store = await createStoreForUser(pool, userIds[0], "Tienda configurable", slug, {
    description: "Productos hechos localmente.",
    contactEmail: "ventas@example.test",
    contactPhone: null,
    pickupEnabled: false,
    shippingEnabled: true,
    shippingCost: "1250.50",
    pickupInstructions: "",
    shippingInstructions: "Despachamos en 24 horas.",
    isPublished: false,
  });
  storeIds.push(store.id);

  const unauthorized = await updateStoreSettingsForUser(
    pool,
    userIds[1],
    slug,
    "Nombre cambiado",
    {
      description: "",
      contactEmail: null,
      contactPhone: null,
      pickupEnabled: true,
      shippingEnabled: false,
      shippingCost: "0",
      pickupInstructions: "",
      shippingInstructions: "",
      isPublished: false,
    },
  );
  assert.equal(unauthorized, null);

  const updated = await updateStoreSettingsForUser(
    pool,
    userIds[0],
    slug,
    "Tienda actualizada",
    {
      description: "Productos hechos localmente.",
      contactEmail: "ventas@example.test",
      contactPhone: null,
      pickupEnabled: false,
      shippingEnabled: true,
      shippingCost: "1250.50",
      pickupInstructions: "",
      shippingInstructions: "Despachamos en 24 horas.",
      isPublished: false,
    },
  );
  assert.equal(updated?.name, "Tienda actualizada");

  const details = await getStoreForUser(pool, userIds[0], slug);
  assert.equal(details?.shippingEnabled, true);
  assert.equal(details?.shippingCost, "1250.50");
  assert.equal(details?.shippingInstructions, "Despachamos en 24 horas.");
  assert.equal(await getStoreForUser(pool, userIds[1], slug), null);
});
