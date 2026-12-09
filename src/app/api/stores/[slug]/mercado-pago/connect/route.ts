import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { pool } from "@/db/pool";
import { createMercadoPagoOAuthState } from "@/db/mercadopago";
import { createMercadoPagoAuthorizationUrl, createOAuthState } from "@/lib/mercadopago";
import { getStoreForUser } from "@/db/stores";

type MercadoPagoConnectContext = {
  params: Promise<{ slug: string }>;
};

export async function POST(_request: Request, { params }: MercadoPagoConnectContext) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return Response.json({ error: "Iniciá sesión para conectar Mercado Pago." }, { status: 401 });
  }

  const { slug } = await params;
  const store = await getStoreForUser(pool, session.user.id, slug);
  if (!store || store.role !== "owner") {
    return Response.json(
      { error: "No encontramos la tienda o no tenés permiso." },
      { status: 404 },
    );
  }

  const { state, stateHash, codeVerifier } = createOAuthState();
  const stateCreated = await createMercadoPagoOAuthState(
    pool,
    session.user.id,
    slug,
    stateHash,
    codeVerifier,
  );
  if (!stateCreated) {
    return Response.json(
      { error: "No encontramos la tienda o no tenés permiso." },
      { status: 404 },
    );
  }

  try {
    const authorizationUrl = createMercadoPagoAuthorizationUrl(state, codeVerifier);
    return Response.json({ authorizationUrl });
  } catch (error) {
    await pool.query(
      "DELETE FROM mercadopago_oauth_states WHERE state_hash = $1",
      [stateHash],
    );
    console.error(
      "No se pudo iniciar OAuth de Mercado Pago.",
      error instanceof Error ? error.message : "Error desconocido",
    );
    return Response.json(
      { error: "La conexión de pagos todavía no está configurada." },
      { status: 503 },
    );
  }
}
