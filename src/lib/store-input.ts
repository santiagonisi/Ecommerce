import type { StoreSettings } from "@/db/stores";

export type StoreSubmission = {
  name: string;
  slug: string;
  settings: StoreSettings;
};

export type StoreInputResult =
  | { success: true; value: StoreSubmission }
  | { success: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 63)
    .replace(/-+$/g, "");
}

export const slugifyStoreName = slugify;

export function parseStoreInput(input: unknown, slugRequired: boolean): StoreInputResult {
  if (!isRecord(input)) {
    return { success: false, error: "Los datos enviados no son válidos." };
  }

  const name = text(input.name);
  const slug = text(input.slug);
  const description = text(input.description);
  const contactEmail = text(input.contactEmail).toLowerCase();
  const contactPhone = text(input.contactPhone);
  const pickupInstructions = text(input.pickupInstructions);
  const shippingInstructions = text(input.shippingInstructions);
  const pickupEnabled = input.pickupEnabled;
  const shippingEnabled = input.shippingEnabled;
  const isPublished = input.isPublished;
  const shippingCost = text(input.shippingCost) || "0";

  if (name.length < 1 || name.length > 120) {
    return { success: false, error: "El nombre debe tener entre 1 y 120 caracteres." };
  }
  if (description.length > 500) {
    return { success: false, error: "La descripción no puede superar los 500 caracteres." };
  }
  if (contactEmail && (contactEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail))) {
    return { success: false, error: "Ingresá un correo de contacto válido." };
  }
  if (contactPhone.length > 32) {
    return { success: false, error: "El teléfono no puede superar los 32 caracteres." };
  }
  if (pickupInstructions.length > 500 || shippingInstructions.length > 500) {
    return { success: false, error: "Las instrucciones no pueden superar los 500 caracteres." };
  }
  if (typeof pickupEnabled !== "boolean" || typeof shippingEnabled !== "boolean") {
    return { success: false, error: "Elegí al menos una opción de entrega." };
  }
  if (typeof isPublished !== "boolean") {
    return { success: false, error: "El estado de publicación no es válido." };
  }
  if (!pickupEnabled && !shippingEnabled) {
    return { success: false, error: "Elegí retiro, envío o ambas opciones." };
  }
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(shippingCost)) {
    return { success: false, error: "El costo de envío debe ser un importe válido en pesos." };
  }
  if (slugRequired && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return { success: false, error: "El enlace debe usar letras minúsculas, números y guiones." };
  }
  if (slugRequired && slug.length > 63) {
    return { success: false, error: "El enlace no puede superar los 63 caracteres." };
  }

  return {
    success: true,
    value: {
      name,
      slug,
      settings: {
        description,
        contactEmail: contactEmail || null,
        contactPhone: contactPhone || null,
        pickupEnabled,
        shippingEnabled,
        shippingCost: shippingEnabled ? shippingCost : "0",
        pickupInstructions,
        shippingInstructions,
        isPublished,
      },
    },
  };
}
