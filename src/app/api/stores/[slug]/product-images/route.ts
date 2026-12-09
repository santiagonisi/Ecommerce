import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { pool } from "@/db/pool";
import { getStoreForUser } from "@/db/stores";
import {
  ImageSizeError,
  ImageValidationError,
  maxImageSize,
  uploadProductImage,
} from "@/lib/object-storage";

type StoreImageRouteContext = {
  params: Promise<{ slug: string }>;
};

export async function POST(request: Request, { params }: StoreImageRouteContext) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return Response.json({ error: "Iniciá sesión para cargar imágenes." }, { status: 401 });
  }

  const { slug } = await params;
  const store = await getStoreForUser(pool, session.user.id, slug);
  if (!store) {
    return Response.json({ error: "No encontramos la tienda." }, { status: 404 });
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > maxImageSize + 64_000) {
    return Response.json({ error: "La imagen debe pesar como máximo 4 MB." }, { status: 413 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return Response.json({ error: "El archivo enviado no es válido." }, { status: 400 });
  }

  const file = formData.get("image");
  if (!(file instanceof File)) {
    return Response.json({ error: "Seleccioná una imagen para cargar." }, { status: 400 });
  }

  try {
    const uploaded = await uploadProductImage(store.id, file);
    return Response.json(
      { imageKey: uploaded.key, url: uploaded.url },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof ImageSizeError) {
      return Response.json({ error: error.message }, { status: 413 });
    }
    if (error instanceof ImageValidationError) {
      return Response.json({ error: error.message }, { status: 422 });
    }

    console.error(
      "No se pudo guardar una imagen de producto.",
      error instanceof Error ? error.message : "Error desconocido",
    );
    return Response.json(
      { error: "No pudimos guardar la imagen. Revisá la configuración de almacenamiento." },
      { status: 503 },
    );
  }
}
