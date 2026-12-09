import assert from "node:assert/strict";
import test from "node:test";
import { parseCheckoutInput } from "@/lib/checkout-input";

const checkoutKey = "de305d54-75b4-431b-adb2-eb6b9e546014";
const productId = "1b671a64-40d5-491e-99b0-da01ff1f3341";

test("parses a pickup order with unique product quantities", () => {
  const result = parseCheckoutInput({
    checkoutKey,
    customerName: "  Ana Pérez ",
    customerEmail: "ANA@example.com",
    customerPhone: "  1122334455 ",
    fulfillmentMethod: "pickup",
    shippingAddress: null,
    items: [{ productId, quantity: 2 }],
  });

  assert.equal(result.success, true);
  if (!result.success) return;
  assert.equal(result.value.customerName, "Ana Pérez");
  assert.equal(result.value.customerEmail, "ana@example.com");
  assert.equal(result.value.items[0]?.quantity, 2);
});

test("rejects duplicated product IDs and invalid shipping addresses", () => {
  const duplicate = parseCheckoutInput({
    checkoutKey,
    customerName: "Ana",
    customerEmail: "ana@example.com",
    customerPhone: "1122334455",
    fulfillmentMethod: "pickup",
    shippingAddress: null,
    items: [
      { productId, quantity: 1 },
      { productId, quantity: 1 },
    ],
  });
  assert.equal(duplicate.success, false);

  const missingAddress = parseCheckoutInput({
    checkoutKey,
    customerName: "Ana",
    customerEmail: "ana@example.com",
    customerPhone: "1122334455",
    fulfillmentMethod: "shipping",
    shippingAddress: null,
    items: [{ productId, quantity: 1 }],
  });
  assert.equal(missingAddress.success, false);
});

test("rejects malformed checkout keys and excessive quantities", () => {
  const result = parseCheckoutInput({
    checkoutKey: "not-a-uuid",
    customerName: "Ana",
    customerEmail: "ana@example.com",
    customerPhone: "1122334455",
    fulfillmentMethod: "pickup",
    shippingAddress: null,
    items: [{ productId, quantity: 100 }],
  });
  assert.equal(result.success, false);
});
