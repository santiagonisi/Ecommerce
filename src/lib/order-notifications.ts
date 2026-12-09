import "server-only";
import {
  claimOrderNotifications,
  markOrderNotificationFailed,
  markOrderNotificationSent,
} from "@/db/operations";
import { pool } from "@/db/pool";
import { sendActionEmail } from "@/lib/email";

type NotificationCopy = {
  subject: string;
  message: string;
};

const fulfillmentCopy: Record<string, string> = {
  preparing: "Tu pedido se está preparando.",
  ready_for_pickup: "Tu pedido está listo para retirar.",
  shipped: "Tu pedido fue despachado.",
  completed: "Tu pedido fue marcado como completado.",
};

function getNotificationCopy(eventKey: string): NotificationCopy {
  switch (eventKey) {
    case "paid":
      return {
        subject: "Pago confirmado",
        message: "Confirmamos el pago de tu pedido.",
      };
    case "rejected":
      return {
        subject: "No se pudo aprobar el pago",
        message: "Mercado Pago no aprobó el pago de tu pedido.",
      };
    case "expired":
      return {
        subject: "Venció el plazo de pago",
        message: "El pedido venció y la reserva de productos fue liberada.",
      };
    case "cancelled":
      return {
        subject: "Pedido cancelado",
        message: "Tu pedido fue cancelado.",
      };
    case "refunded":
      return {
        subject: "Pago reembolsado",
        message: "El pago de tu pedido fue reembolsado.",
      };
    case "manual_review":
      return {
        subject: "Estamos revisando tu pago",
        message: "Necesitamos revisar el pago de tu pedido antes de confirmarlo.",
      };
    default: {
      const fulfillmentStatus = eventKey.startsWith("fulfillment:")
        ? eventKey.slice("fulfillment:".length)
        : "";
      const message = fulfillmentCopy[fulfillmentStatus];
      if (!message) throw new Error("Evento de notificación de pedido desconocido");
      return { subject: "Actualización de tu pedido", message };
    }
  }
}

function formatPrice(value: string): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
  }).format(Number(value));
}

export async function processOrderNotifications(): Promise<{
  sent: number;
  failed: number;
}> {
  const baseUrl = process.env.BETTER_AUTH_URL;
  if (!baseUrl) throw new Error("BETTER_AUTH_URL debe estar configurado");

  const notifications = await claimOrderNotifications(pool, 20);
  let sent = 0;
  let failed = 0;

  for (const notification of notifications) {
    try {
      const copy = getNotificationCopy(notification.eventKey);
      const orderUrl = new URL(
        `/s/${encodeURIComponent(notification.storeSlug)}/orders/${encodeURIComponent(notification.orderId)}`,
        baseUrl,
      ).toString();
      await sendActionEmail({
        to: notification.customerEmail,
        subject: `${copy.subject} · ${notification.storeName}`,
        text:
          `Hola ${notification.customerName}.\n\n${copy.message}\n` +
          `Pedido: ${notification.orderId}\n` +
          `Comercio: ${notification.storeName}\n` +
          `Total: ${formatPrice(notification.total)}`,
        actionUrl: orderUrl,
        actionLabel: "Ver pedido",
      });
      await markOrderNotificationSent(pool, notification.id);
      sent += 1;
    } catch (error) {
      await markOrderNotificationFailed(
        pool,
        notification.id,
        error instanceof Error ? error.name : "UnknownError",
      );
      failed += 1;
      console.error(
        "No se pudo enviar una notificación de pedido.",
        error instanceof Error ? error.name : "Error desconocido",
      );
    }
  }

  return { sent, failed };
}
