import type { ProductInput } from "@/db/products";

type ProductInputResult =
  | { success: true; value: ProductInput }
  | { success: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function parseProductInput(
  input: unknown,
  slugRequired: boolean,
  storeId: string,
): ProductInputResult {
  if (!isRecord(input)) {
    return { success: false, error: "Los datos enviados no son válidos." };
  }

  const name = text(input.name);
  const slug = text(input.slug);
  const description = text(input.description);
  const price = text(input.price);
  const stock = input.stock;
  const active = input.active;
  const imageKey =
    input.imageKey === null || input.imageKey === ""
      ? null
      : text(input.imageKey);

  if (name.length < 1 || name.length > 160) {
    return { success: false, error: "El nombre debe tener entre 1 y 160 caracteres." };
  }
  if (description.length > 3000) {
    return { success: false, error: "La descripción no puede superar los 3000 caracteres." };
  }
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(price) || Number(price) <= 0) {
    return { success: false, error: "Ingresá un precio válido en pesos." };
  }
  if (
    typeof stock !== "number" ||
    !Number.isInteger(stock) ||
    stock < 0 ||
    stock > 1_000_000
  ) {
    return { success: false, error: "El stock debe ser un número entero entre 0 y 1.000.000." };
  }
  if (typeof active !== "boolean") {
    return { success: false, error: "El estado del producto no es válido." };
  }
  if (slugRequired && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return { success: false, error: "El enlace debe usar letras minúsculas, números y guiones." };
  }
  if (slugRequired && slug.length > 120) {
    return { success: false, error: "El enlace no puede superar los 120 caracteres." };
  }
  if (
    imageKey !== null &&
    !new RegExp(`^stores/${storeId}/products/[a-f0-9-]{36}\\.(jpg|png|webp)$`).test(imageKey)
  ) {
    return { success: false, error: "La imagen seleccionada no pertenece a esta tienda." };
  }

  return {
    success: true,
    value: {
      name,
      slug,
      description,
      price,
      stock,
      imageKey,
      active,
    },
  };
}
