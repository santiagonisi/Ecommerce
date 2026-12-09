import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { pool } from "@/db/pool";
import { disconnectMercadoPagoForUser } from "@/db/mercadopago";

type MercadoPagoDisconnectContext = {
  params: Promise<{ slug: string }>;
};

export async function POST(
  request: Request,
  { params }: MercadoPagoDisconnectContext,
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return Response.json({ error: "Iniciá sesión para desconectar Mercado Pago." }, { status: 401 });
  }

  const { slug } = await params;
  const disconnected = await disconnectMercadoPagoForUser(pool, session.user.id, slug);
  if (disconnected === "not_found") {
    return Response.json(
      { error: "No encontramos una cuenta conectada o no tenés permiso." },
      { status: 404 },
    );
  }
  return Response.json({ disconnected: true });
}
