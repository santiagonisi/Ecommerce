import { timingSafeEqual } from "node:crypto";
import { expirePendingOrders } from "@/db/orders";
import { pool } from "@/db/pool";

function isAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization");
  if (!secret || !authorization?.startsWith("Bearer ")) return false;
  const provided = Buffer.from(authorization.slice(7));
  const expected = Buffer.from(secret);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

export async function POST(request: Request) {
  if (!isAuthorized(request)) {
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
