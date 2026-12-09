import { getOrderPaymentContext, applyMercadoPagoPayment } from "@/db/orders";
import { pool } from "@/db/pool";
import {
  fetchMercadoPagoPayment,
  getMercadoPagoAccessToken,
  getMercadoPagoWebhookSecret,
} from "@/lib/mercadopago";
import { isValidMercadoPagoSignature } from "@/lib/mercadopago-signature";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function paymentValue(value: unknown): string | null {
  if (typeof value === "string" || typeof value === "number") return String(value);
  return null;
}

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const url = new URL(request.url);
  const eventType = url.searchParams.get("type") ?? url.searchParams.get("topic");
  if (eventType !== "payment") return Response.json({ received: true });

  const orderId = url.searchParams.get("order_id");
  const paymentId = url.searchParams.get("data.id") ?? url.searchParams.get("id");
  if (!orderId || !uuidPattern.test(orderId) || !paymentId || paymentId.length > 64) {
    return Response.json({ received: true });
  }

  let secret: string;
  try {
    secret = getMercadoPagoWebhookSecret();
  } catch {
    console.error("Falta configurar la firma de webhooks de Mercado Pago.");
    return Response.json({ error: "Webhook no configurado." }, { status: 503 });
  }

  if (
    !isValidMercadoPagoSignature(
      request.headers.get("x-signature"),
      request.headers.get("x-request-id"),
      paymentId,
      secret,
    )
  ) {
    return Response.json({ error: "Firma inválida." }, { status: 401 });
  }

  try {
    const context = await getOrderPaymentContext(pool, orderId);
    if (!context) return Response.json({ received: true });
    const accessToken = await getMercadoPagoAccessToken(pool, context.storeId);
    if (!accessToken) {
      return Response.json({ error: "Cuenta de pago no disponible." }, { status: 503 });
    }

    const response = await fetchMercadoPagoPayment(accessToken, paymentId);
    if (!isRecord(response)) {
      return Response.json({ error: "Respuesta de pago inválida." }, { status: 502 });
    }

    const verifiedId = paymentValue(response.id);
    const externalReference = paymentValue(response.external_reference);
    if (verifiedId !== paymentId || externalReference !== orderId) {
      console.warn("El pago notificado no coincide con la referencia del pedido.", orderId);
      return Response.json({ received: true });
    }

    const status = paymentValue(response.status);
    const transactionAmount = paymentValue(response.transaction_amount);
    const currencyId = paymentValue(response.currency_id);
    const collectorId = paymentValue(response.collector_id);
    if (!status || !transactionAmount || !currencyId || !collectorId) {
      return Response.json({ error: "Respuesta de pago incompleta." }, { status: 502 });
    }

    await applyMercadoPagoPayment(
      pool,
      orderId,
      { id: paymentId, status, transactionAmount, currencyId, collectorId },
      context.providerUserId,
    );
    return Response.json({ received: true });
  } catch (error) {
    console.error(
      "No se pudo procesar la notificación de Mercado Pago.",
      error instanceof Error ? error.message : "Error desconocido",
    );
    return Response.json({ error: "No se pudo procesar el pago." }, { status: 500 });
  }
}
