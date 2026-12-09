import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { pool } from "@/db/pool";
import { createProductForUser } from "@/db/products";
import { getStoreForUser } from "@/db/stores";
import { parseProductInput } from "@/lib/product-input";

type StoreProductsRouteContext = {
  params: Promise<{ slug: string }>;
};

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

export async function POST(request: Request, { params }: StoreProductsRouteContext) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return Response.json({ error: "Iniciá sesión para administrar productos." }, { status: 401 });
  }

  const { slug } = await params;
  const store = await getStoreForUser(pool, session.user.id, slug);
  if (!store) {
    return Response.json({ error: "No encontramos la tienda." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "El contenido enviado no es JSON válido." }, { status: 400 });
  }

  const parsed = parseProductInput(body, true, store.id);
  if (!parsed.success) {
    return Response.json({ error: parsed.error }, { status: 422 });
  }

  try {
    const product = await createProductForUser(
      pool,
      session.user.id,
      slug,
      parsed.value,
    );
    if (!product) {
      return Response.json({ error: "No encontramos la tienda o no tenés permiso." }, { status: 404 });
    }
    return Response.json({ product }, { status: 201 });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return Response.json({ error: "Ese enlace ya está usado por otro producto." }, { status: 409 });
    }
    throw error;
  }
}
