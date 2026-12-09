"use client";

import Image from "next/image";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Product } from "@/db/products";
import { slugify } from "@/lib/store-input";

type ProductFormProps = {
  storeSlug: string;
  product?: Product;
  initialImageUrl?: string | null;
};

function responseError(data: unknown): string | undefined {
  if (
    typeof data === "object" &&
    data !== null &&
    "error" in data &&
    typeof data.error === "string"
  ) {
    return data.error;
  }
}

function isRecord(data: unknown): data is Record<string, unknown> {
  return typeof data === "object" && data !== null && !Array.isArray(data);
}

function responseString(data: unknown, key: "imageKey" | "slug" | "url"): string | undefined {
  if (!isRecord(data)) return;
  const value = data[key];
  return typeof value === "string" ? value : undefined;
}

export function ProductForm({ storeSlug, product, initialImageUrl }: ProductFormProps) {
  const router = useRouter();
  const [name, setName] = useState(product?.name ?? "");
  const [slug, setSlug] = useState(product?.slug ?? "");
  const [slugEdited, setSlugEdited] = useState(Boolean(product));
  const [description, setDescription] = useState(product?.description ?? "");
  const [price, setPrice] = useState(product?.price ?? "");
  const [stock, setStock] = useState(String(product?.stock ?? 0));
  const [active, setActive] = useState(product?.active ?? true);
  const [imageKey, setImageKey] = useState<string | null>(product?.imageKey ?? null);
  const [imageUrl, setImageUrl] = useState<string | null>(initialImageUrl ?? null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!imageUrl?.startsWith("blob:")) return;
    return () => URL.revokeObjectURL(imageUrl);
  }, [imageUrl]);

  async function uploadImage(): Promise<{ key: string | null; url: string | null }> {
    if (!imageFile) return { key: imageKey, url: imageUrl };
    const formData = new FormData();
    formData.append("image", imageFile);
    const response = await fetch(
      `/api/stores/${encodeURIComponent(storeSlug)}/product-images`,
      { method: "POST", body: formData },
    );
    const data: unknown = await response.json();
    if (!response.ok) {
      throw new Error(responseError(data) ?? "No pudimos cargar la imagen.");
    }

    const uploadedKey = responseString(data, "imageKey");
    const uploadedUrl = responseString(data, "url");
    if (!uploadedKey || !uploadedUrl) {
      throw new Error("El servidor no devolvió los datos de la imagen.");
    }
    return { key: uploadedKey, url: uploadedUrl };
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setPending(true);

    try {
      const savedImage = await uploadImage();
      setImageKey(savedImage.key);
      setImageFile(null);
      setImageUrl(savedImage.url);
      const response = await fetch(
        product
          ? `/api/stores/${encodeURIComponent(storeSlug)}/products/${encodeURIComponent(product.slug)}`
          : `/api/stores/${encodeURIComponent(storeSlug)}/products`,
        {
          method: product ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            slug,
            description,
            price,
            stock: Number(stock),
            active,
            imageKey: savedImage.key,
          }),
        },
      );
      const data: unknown = await response.json();

      if (!response.ok) {
        setError(responseError(data) ?? "No se pudo guardar el producto.");
        return;
      }

      if (product) {
        setMessage("Los cambios se guardaron.");
        router.refresh();
      } else {
        const savedSlug = responseString(
          typeof data === "object" && data !== null && "product" in data
            ? data.product
            : null,
          "slug",
        );
        if (!savedSlug) {
          setError("El producto se guardó, pero no pudimos abrir su ficha.");
          return;
        }
        router.push(`/dashboard/stores/${encodeURIComponent(storeSlug)}/products/${encodeURIComponent(savedSlug)}`);
        router.refresh();
      }
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "No pudimos guardar el producto. Intentá nuevamente.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="form product-form" onSubmit={handleSubmit}>
      <label>
        Nombre del producto
        <input
          maxLength={160}
          onChange={(event) => {
            const value = event.currentTarget.value;
            setName(value);
            if (!slugEdited) setSlug(slugify(value));
          }}
          required
          value={name}
        />
      </label>
      {product ? (
        <p className="field-hint">Enlace: /s/{storeSlug}/{product.slug} · No se puede cambiar.</p>
      ) : (
        <label>
          Enlace del producto
          <input
            autoCapitalize="none"
            maxLength={120}
            onChange={(event) => {
              setSlugEdited(true);
              setSlug(event.currentTarget.value.toLowerCase());
            }}
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            required
            value={slug}
          />
        </label>
      )}
      <label>
        Descripción
        <textarea
          maxLength={3000}
          onChange={(event) => setDescription(event.currentTarget.value)}
          rows={5}
          value={description}
        />
      </label>
      <div className="form-row">
        <label>
          Precio (ARS)
          <input
            inputMode="decimal"
            max="9999999999.99"
            min="0.01"
            onChange={(event) => setPrice(event.currentTarget.value)}
            required
            step="0.01"
            type="number"
            value={price}
          />
        </label>
        <label>
          Unidades disponibles
          <input
            max="1000000"
            min="0"
            onChange={(event) => setStock(event.currentTarget.value)}
            required
            step="1"
            type="number"
            value={stock}
          />
        </label>
      </div>
      <label>
        Foto del producto (JPEG, PNG o WebP; máximo 4 MB)
        <input
          accept="image/jpeg,image/png,image/webp"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0] ?? null;
            setImageFile(file);
            setImageUrl(file ? URL.createObjectURL(file) : initialImageUrl ?? null);
          }}
          type="file"
        />
      </label>
      {imageUrl && (
        <div className="product-image-preview">
          <Image
            alt={name ? `Foto de ${name}` : "Vista previa del producto"}
            height={320}
            src={imageUrl}
            unoptimized
            width={480}
          />
          {imageKey && !imageFile && (
            <button
              className="text-button"
              onClick={() => {
                setImageKey(null);
                setImageUrl(null);
              }}
              type="button"
            >
              Quitar foto
            </button>
          )}
        </div>
      )}
      <label className="checkbox-label">
        <input
          checked={active}
          onChange={(event) => setActive(event.currentTarget.checked)}
          type="checkbox"
        />
        Mostrar en la tienda pública
      </label>
      {error && <p className="form-message form-message--error" role="alert">{error}</p>}
      {message && <p className="form-message" role="status">{message}</p>}
      <button className="button button--primary" disabled={pending} type="submit">
        {pending ? "Guardando..." : product ? "Guardar cambios" : "Crear producto"}
      </button>
    </form>
  );
}
