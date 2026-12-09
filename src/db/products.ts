import type { Pool } from "pg";

export type Product = {
  id: string;
  storeId: string;
  name: string;
  slug: string;
  description: string;
  price: string;
  stock: number;
  imageKey: string | null;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type ProductInput = {
  name: string;
  slug: string;
  description: string;
  price: string;
  stock: number;
  imageKey: string | null;
  active: boolean;
};

const productColumns = `
  products.id, products.store_id AS "storeId", products.name, products.slug,
  products.description, products.price::text AS price, products.stock,
  products.image_key AS "imageKey", products.active,
  products.created_at AS "createdAt", products.updated_at AS "updatedAt"`;

export async function createProductForUser(
  pool: Pool,
  userId: string,
  storeSlug: string,
  product: ProductInput,
): Promise<Product | null> {
  const result = await pool.query<Product>(
    `INSERT INTO products (
       store_id, name, slug, description, price, stock, image_key, active
     )
     SELECT stores.id, $3, $4, $5, $6, $7, $8, $9
     FROM stores
     INNER JOIN store_members ON store_members.store_id = stores.id
     WHERE stores.slug = $1 AND store_members.user_id = $2
       AND ($8::text IS NULL OR $8 LIKE 'stores/' || stores.id::text || '/products/%')
     RETURNING ${productColumns}`,
    [
      storeSlug,
      userId,
      product.name,
      product.slug,
      product.description,
      product.price,
      product.stock,
      product.imageKey,
      product.active,
    ],
  );
  return result.rows[0] ?? null;
}

export async function listProductsForUser(
  pool: Pool,
  userId: string,
  storeSlug: string,
): Promise<Product[]> {
  const result = await pool.query<Product>(
    `SELECT ${productColumns}
     FROM products
     INNER JOIN stores ON stores.id = products.store_id
     INNER JOIN store_members ON store_members.store_id = stores.id
     WHERE stores.slug = $1 AND store_members.user_id = $2
     ORDER BY products.created_at DESC, products.id`,
    [storeSlug, userId],
  );
  return result.rows;
}

export async function getProductForUser(
  pool: Pool,
  userId: string,
  storeSlug: string,
  productSlug: string,
): Promise<Product | null> {
  const result = await pool.query<Product>(
    `SELECT ${productColumns}
     FROM products
     INNER JOIN stores ON stores.id = products.store_id
     INNER JOIN store_members ON store_members.store_id = stores.id
     WHERE stores.slug = $1 AND store_members.user_id = $2
       AND products.slug = $3`,
    [storeSlug, userId, productSlug],
  );
  return result.rows[0] ?? null;
}

export async function updateProductForUser(
  pool: Pool,
  userId: string,
  storeSlug: string,
  productSlug: string,
  product: ProductInput,
): Promise<Product | null> {
  const result = await pool.query<Product>(
    `UPDATE products
     SET name = $4, description = $5, price = $6, stock = $7,
         image_key = $8, active = $9, updated_at = now()
     FROM stores
     INNER JOIN store_members ON store_members.store_id = stores.id
     WHERE stores.slug = $1 AND store_members.user_id = $2
       AND products.store_id = stores.id
       AND products.slug = $3
       AND ($8::text IS NULL OR $8 LIKE 'stores/' || stores.id::text || '/products/%')
     RETURNING ${productColumns}`,
    [
      storeSlug,
      userId,
      productSlug,
      product.name,
      product.description,
      product.price,
      product.stock,
      product.imageKey,
      product.active,
    ],
  );
  return result.rows[0] ?? null;
}

export async function listPublicProducts(
  pool: Pool,
  storeId: string,
): Promise<Product[]> {
  const result = await pool.query<Product>(
    `SELECT ${productColumns}
     FROM products
     WHERE store_id = $1 AND active = true
     ORDER BY created_at DESC, id`,
    [storeId],
  );
  return result.rows;
}

export async function getPublishedProduct(
  pool: Pool,
  storeSlug: string,
  productSlug: string,
): Promise<Product | null> {
  const result = await pool.query<Product>(
    `SELECT ${productColumns}
     FROM products
     INNER JOIN stores ON stores.id = products.store_id
     WHERE stores.slug = $1 AND stores.is_published = true
       AND products.slug = $2 AND products.active = true`,
    [storeSlug, productSlug],
  );
  return result.rows[0] ?? null;
}
