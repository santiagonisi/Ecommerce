import type { CheckoutInput } from "@/db/orders";

type CheckoutInputResult =
  | { success: true; value: Omit<CheckoutInput, "storeSlug"> }
  | { success: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function parseCheckoutInput(input: unknown): CheckoutInputResult {
  if (!isRecord(input)) {
    return { success: false, error: "Los datos enviados no son válidos." };
  }

  const customerName = text(input.customerName);
  const customerEmail = text(input.customerEmail).toLowerCase();
  const customerPhone = text(input.customerPhone);
  const fulfillmentMethod = input.fulfillmentMethod;
  const checkoutKey = typeof input.checkoutKey === "string" ? input.checkoutKey : "";
  const rawItems = input.items;

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    checkoutKey,
  )) {
    return { success: false, error: "La sesión de compra no es válida. Recargá la página." };
  }
  if (customerName.length < 1 || customerName.length > 120) {
    return { success: false, error: "El nombre debe tener entre 1 y 120 caracteres." };
  }
  if (
    customerEmail.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)
  ) {
    return { success: false, error: "Ingresá un correo electrónico válido." };
  }
  if (customerPhone.length < 1 || customerPhone.length > 32) {
    return { success: false, error: "Ingresá un teléfono de hasta 32 caracteres." };
  }
  if (fulfillmentMethod !== "pickup" && fulfillmentMethod !== "shipping") {
    return { success: false, error: "Elegí una forma de entrega válida." };
  }
  if (!Array.isArray(rawItems) || rawItems.length < 1 || rawItems.length > 30) {
    return { success: false, error: "El carrito debe tener entre 1 y 30 productos." };
  }

  const items: CheckoutInput["items"] = [];
  const seenProductIds = new Set<string>();
  for (const rawItem of rawItems) {
    if (!isRecord(rawItem)) {
      return { success: false, error: "El carrito contiene un producto no válido." };
    }
    const productId = text(rawItem.productId);
    const quantity = rawItem.quantity;
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(productId) ||
      typeof quantity !== "number" ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 99 ||
      seenProductIds.has(productId)
    ) {
      return { success: false, error: "El carrito contiene cantidades o productos no válidos." };
    }
    seenProductIds.add(productId);
    items.push({ productId, quantity });
  }

  let shippingAddress: CheckoutInput["shippingAddress"] = null;
  if (fulfillmentMethod === "shipping") {
    if (!isRecord(input.shippingAddress)) {
      return { success: false, error: "Completá la dirección de envío." };
    }
    const address = text(input.shippingAddress.address);
    const city = text(input.shippingAddress.city);
    const province = text(input.shippingAddress.province);
    const postalCode = text(input.shippingAddress.postalCode);
    if (
      address.length < 3 || address.length > 180 ||
      city.length < 2 || city.length > 100 ||
      province.length < 2 || province.length > 100 ||
      postalCode.length < 2 || postalCode.length > 20
    ) {
      return { success: false, error: "Revisá los datos de la dirección de envío." };
    }
    shippingAddress = { address, city, province, postalCode };
  } else if (input.shippingAddress !== null) {
    return { success: false, error: "La dirección no corresponde a la forma de entrega elegida." };
  }

  return {
    success: true,
    value: {
      checkoutKey,
      customerName,
      customerEmail,
      customerPhone,
      fulfillmentMethod,
      shippingAddress,
      items,
    },
  };
}
