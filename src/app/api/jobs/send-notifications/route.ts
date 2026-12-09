import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import { processOrderNotifications } from "@/lib/order-notifications";

export async function POST(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return Response.json({ error: "No autorizado." }, { status: 401 });
  }

  try {
    const result = await processOrderNotifications();
    return Response.json(result);
  } catch (error) {
    console.error(
      "No se pudieron procesar las notificaciones de pedidos.",
      error instanceof Error ? error.message : "Error desconocido",
    );
    return Response.json({ error: "No se pudieron procesar las notificaciones." }, { status: 500 });
  }
}
