import { headers } from "next/headers";
import { updateOrderFulfillmentForUser, type FulfillmentStatus } from "@/db/operations";
import { pool } from "@/db/pool";
import { auth } from "@/lib/auth";

type FulfillmentContext = {
  params: Promise<{ slug: string; id: string }>;
};

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const allowedStatuses = new Set<FulfillmentStatus>([
  "ready_for_pickup",
  "shipped",
  "completed",
]);

export async function POST(request: Request, { params }: FulfillmentContext) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return Response.json({ error: "Iniciá sesión para actualizar el pedido." }, { status: 401 });
  }

  const { slug, id } = await params;
  if (!uuidPattern.test(id)) {
    return Response.json({ error: "El pedido no existe." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "El cuerpo de la solicitud no es JSON válido." }, { status: 400 });
  }
  if (
    typeof body !== "object" ||
    body === null ||
    !("status" in body) ||
    typeof body.status !== "string" ||
    !allowedStatuses.has(body.status as FulfillmentStatus)
  ) {
    return Response.json({ error: "El estado de entrega no es válido." }, { status: 400 });
  }

  const result = await updateOrderFulfillmentForUser(
    pool,
    session.user.id,
    slug,
    id,
    body.status as FulfillmentStatus,
  );
  if (result === "not_found") {
    return Response.json({ error: "No encontramos el pedido o no tenés permiso." }, { status: 404 });
  }
  if (result === "invalid_transition") {
    return Response.json({ error: "Ese cambio de estado no está permitido." }, { status: 409 });
  }
  return Response.json({ updated: true });
}
