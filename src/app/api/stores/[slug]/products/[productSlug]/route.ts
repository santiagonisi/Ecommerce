import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { pool } from "@/db/pool";
import { updateProductForUser } from "@/db/products";
import { getStoreForUser } from "@/db/stores";
import { parseProductInput } from "@/lib/product-input";

type ProductRouteContext = {
  params: Promise<{ slug: string; productSlug: string }>;
};

export async function PUT(request: Request, { params }: ProductRouteContext) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return Response.json({ error: "Iniciá sesión para administrar productos." }, { status: 401 });
  }

  const { slug, productSlug } = await params;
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

  const parsed = parseProductInput(body, false, store.id);
  if (!parsed.success) {
    return Response.json({ error: parsed.error }, { status: 422 });
  }

  const product = await updateProductForUser(
    pool,
    session.user.id,
    slug,
    productSlug,
    parsed.value,
  );
  if (!product) {
    return Response.json(
      { error: "No encontramos el producto o no tenés permiso." },
      { status: 404 },
    );
  }
  return Response.json({ product });
}
