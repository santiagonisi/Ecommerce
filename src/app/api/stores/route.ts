import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { pool } from "@/db/pool";
import { createStoreForUser } from "@/db/stores";
import { parseStoreInput } from "@/lib/store-input";

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return Response.json({ error: "Iniciá sesión para crear una tienda." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "El contenido enviado no es JSON válido." }, { status: 400 });
  }

  const parsed = parseStoreInput(body, true);
  if (!parsed.success) {
    return Response.json({ error: parsed.error }, { status: 422 });
  }

  try {
    const store = await createStoreForUser(
      pool,
      session.user.id,
      parsed.value.name,
      parsed.value.slug,
      parsed.value.settings,
    );
    return Response.json({ store }, { status: 201 });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return Response.json(
        { error: "Ese enlace ya está en uso. Elegí otro." },
        { status: 409 },
      );
    }
    throw error;
  }
}
