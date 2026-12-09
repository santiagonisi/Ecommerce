import { getPublishedStoreBySlug } from "@/db/stores";
import {
  createPendingOrder,
  getOrderByCheckoutKey,
  saveOrderPreference,
} from "@/db/orders";
import { pool } from "@/db/pool";
import {
  createMercadoPagoPreference,
  getMercadoPagoAccessToken,
} from "@/lib/mercadopago";
import { parseCheckoutInput } from "@/lib/checkout-input";

type CheckoutContext = {
  params: Promise<{ slug: string }>;
};

export async function POST(request: Request, { params }: CheckoutContext) {
  const { slug } = await params;
  let body: unknown;
  try {
    const contentLength = request.headers.get("content-length");
    if (contentLength && Number(contentLength) > 16_384) {
      return Response.json({ error: "El carrito supera el tamaño permitido." }, { status: 413 });
    }
    body = await request.json();
  } catch {
    return Response.json({ error: "El cuerpo de la solicitud no es JSON válido." }, { status: 400 });
  }

  const parsed = parseCheckoutInput(body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error }, { status: 400 });
  }

  const existing = await getOrderByCheckoutKey(pool, slug, parsed.value.checkoutKey);
  if (existing?.status === "pending_payment" && existing.paymentUrl) {
    return Response.json({ checkoutUrl: existing.paymentUrl });
  }

  const store = await getPublishedStoreBySlug(pool, slug);
  if (!store) {
    return Response.json({ error: "La tienda no está disponible." }, { status: 404 });
  }

  let accessToken: string | null;
  try {
    accessToken = await getMercadoPagoAccessToken(pool, store.id);
  } catch (error) {
    console.error(
      "No se pudo obtener el token de pago de la tienda.",
      error instanceof Error ? error.message : "Error desconocido",
    );
    return Response.json(
      { error: "No pudimos verificar la cuenta de pagos. Intentá nuevamente." },
      { status: 502 },
    );
  }
  if (!accessToken) {
    return Response.json(
      { error: "Esta tienda no puede recibir pagos en este momento." },
      { status: 409 },
    );
  }

  try {
    const result = await createPendingOrder(pool, { ...parsed.value, storeSlug: slug });
    if (result.kind === "unavailable") {
      return Response.json({ error: result.reason }, { status: 409 });
    }
    if (result.kind === "existing") {
      return Response.json({ checkoutUrl: result.order.paymentUrl });
    }

    try {
      const preference = await createMercadoPagoPreference(
        accessToken,
        {
          id: result.order.id,
          storeSlug: result.order.storeSlug,
          customerName: result.order.customerName,
          customerEmail: result.order.customerEmail,
          expiresAt: result.order.expiresAt,
          shippingCost: result.order.shippingCost,
        },
        result.items.map((item) => ({
          id: item.productId,
          title: item.name,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
        })),
      );
      const saved = await saveOrderPreference(
        pool,
        result.order.id,
        preference.id,
        preference.checkoutUrl,
      );
      if (!saved) {
        const existing = await getOrderByCheckoutKey(pool, slug, parsed.value.checkoutKey);
        if (existing?.status === "pending_payment" && existing.paymentUrl) {
          return Response.json({ checkoutUrl: existing.paymentUrl });
        }
        return Response.json(
          { error: "No pudimos guardar el enlace de pago. Intentá nuevamente con el mismo carrito." },
          { status: 409 },
        );
      }
      return Response.json({ checkoutUrl: preference.checkoutUrl });
    } catch (error) {
      console.error(
        "No se pudo crear el checkout de Mercado Pago.",
        error instanceof Error ? error.message : "Error desconocido",
      );
      return Response.json(
        {
          error: "No pudimos iniciar el pago. No se realizó ningún cobro; intentá nuevamente.",
          retryable: true,
        },
        { status: 502 },
      );
    }
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505"
    ) {
      const existing = await getOrderByCheckoutKey(pool, slug, parsed.value.checkoutKey);
      if (existing?.status === "pending_payment" && existing.paymentUrl) {
        return Response.json({ checkoutUrl: existing.paymentUrl });
      }
      return Response.json(
        { error: "Este intento de compra ya fue procesado. Recargá la página para continuar." },
        { status: 409 },
      );
    }
    console.error(
      "No se pudo crear el pedido.",
      error instanceof Error ? error.message : "Error desconocido",
    );
    return Response.json({ error: "No pudimos procesar el pedido." }, { status: 500 });
  }
}
