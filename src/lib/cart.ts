export type CartItem = {
  productId: string;
  name: string;
  slug: string;
  price: string;
  quantity: number;
};

export function readCart(value: string | null): CartItem[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CartItem =>
        typeof item === "object" &&
        item !== null &&
        typeof item.productId === "string" &&
        typeof item.name === "string" &&
        typeof item.slug === "string" &&
        typeof item.price === "string" &&
        Number.isInteger(item.quantity) &&
        item.quantity > 0 &&
        item.quantity <= 99,
    );
  } catch {
    return [];
  }
}

export function addCartItem(
  cart: CartItem[],
  item: Omit<CartItem, "quantity">,
): CartItem[] {
  const existing = cart.find((entry) => entry.productId === item.productId);
  if (!existing) return [...cart, { ...item, quantity: 1 }];
  return cart.map((entry) =>
    entry.productId === item.productId
      ? { ...entry, quantity: Math.min(entry.quantity + 1, 99) }
      : entry,
  );
}
