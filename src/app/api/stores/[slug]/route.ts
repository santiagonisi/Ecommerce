import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { pool } from "@/db/pool";
import { updateStoreSettingsForUser } from "@/db/stores";
import { parseStoreInput } from "@/lib/store-input";

type StoreRouteContext = {
  params: Promise<{ slug: string }>;
};

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

export async function PUT(request: Request, { params }: StoreRouteContext) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return Response.json({ error: "Iniciá sesión para cambiar la tienda." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "El contenido enviado no es JSON válido." }, { status: 400 });
  }

  const parsed = parseStoreInput(body, false);
  if (!parsed.success) {
    return Response.json({ error: parsed.error }, { status: 422 });
  }

  const { slug } = await params;
  try {
    const store = await updateStoreSettingsForUser(
      pool,
      session.user.id,
      slug,
      parsed.value.name,
      parsed.value.settings,
    );
    if (!store) {
      return Response.json(
        { error: "No encontramos la tienda o no tenés permiso para modificarla." },
        { status: 404 },
      );
    }
    return Response.json({ store });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return Response.json(
        { error: "No se pudo guardar la configuración por un conflicto de datos." },
        { status: 409 },
      );
    }
    throw error;
  }
}
