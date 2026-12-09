import { expirePendingOrders } from "@/db/orders";
import { pool } from "@/db/pool";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";

export async function POST(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return Response.json({ error: "No autorizado." }, { status: 401 });
  }

  try {
    const expired = await expirePendingOrders(pool);
    return Response.json({ expired });
  } catch (error) {
    console.error(
      "No se pudieron liberar las reservas de pedidos vencidos.",
      error instanceof Error ? error.message : "Error desconocido",
    );
    return Response.json({ error: "No se pudieron procesar los pedidos." }, { status: 500 });
  }
}
