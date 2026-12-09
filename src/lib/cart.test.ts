import assert from "node:assert/strict";
import test from "node:test";
import { addCartItem, readCart } from "@/lib/cart";

test("adding an existing item increments its quantity without exceeding 99", () => {
  const item = {
    productId: "product-id",
    name: "Mate",
    slug: "mate",
    price: "100.00",
  };
  const cart = addCartItem(
    [{ ...item, quantity: 99 }],
    item,
  );
  assert.equal(cart.length, 1);
  assert.equal(cart[0]?.quantity, 99);
});

test("ignores malformed persisted cart entries", () => {
  assert.deepEqual(readCart("{invalid"), []);
  assert.deepEqual(readCart(JSON.stringify([{ productId: "x", quantity: 0 }])), []);
});
