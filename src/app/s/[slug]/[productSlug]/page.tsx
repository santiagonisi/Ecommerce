import Image from "next/image";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { pool } from "@/db/pool";
import { getPublishedProduct } from "@/db/products";
import { getPublishedStoreBySlug } from "@/db/stores";
import { getProductImageUrl } from "@/lib/object-storage";
import { AddToCartButton } from "./add-to-cart-button";

type PublicProductPageProps = {
  params: Promise<{ slug: string; productSlug: string }>;
};

export async function generateMetadata({ params }: PublicProductPageProps): Promise<Metadata> {
  const { slug, productSlug } = await params;
  const product = await getPublishedProduct(pool, slug, productSlug);
  return product
    ? {
        title: product.name,
        description: product.description || `Comprá ${product.name} en nuestra tienda.`,
      }
    : { title: "Producto no encontrado" };
}

export default function PublicProductPage({ params }: PublicProductPageProps) {
  return (
    <Suspense fallback={<main className="storefront-page"><p>Cargando producto...</p></main>}>
      <PublicProductContent params={params} />
    </Suspense>
  );
}

async function PublicProductContent({ params }: PublicProductPageProps) {
  const { slug, productSlug } = await params;
  const store = await getPublishedStoreBySlug(pool, slug);
  if (!store) notFound();

  const product = await getPublishedProduct(pool, slug, productSlug);
  if (!product) notFound();

  const imageUrl = getProductImageUrl(product.imageKey);

  return (
    <main className="storefront-page">
      <header className="storefront-header">
        <Link className="brand" href="/">Comercio</Link>
        <Link className="storefront-store-name" href={`/s/${encodeURIComponent(slug)}`}>{store.name}</Link>
      </header>
      <nav aria-label="Ruta de navegación" className="breadcrumbs">
        <Link href={`/s/${encodeURIComponent(slug)}`}>Volver a la tienda</Link>
        <span aria-hidden="true">/</span>
        <span>{product.name}</span>
      </nav>
      <article className="public-product">
        {imageUrl ? (
          <Image
            alt={product.name}
            className="public-product-image"
            height={640}
            src={imageUrl}
            unoptimized
            width={800}
          />
        ) : (
          <div className="product-card-placeholder public-product-image">Sin foto</div>
        )}
        <div className="public-product-details">
          <p className="eyebrow">{store.name}</p>
          <h1>{product.name}</h1>
          <p className="public-product-price">{formatPrice(product.price)}</p>
          <p className="muted">{product.description}</p>
          <p className={product.stock > 0 ? "stock-status" : "stock-status stock-status--empty"}>
            {product.stock > 0 ? `${product.stock} disponibles` : "Sin stock"}
          </p>
          <AddToCartButton
            product={{
              id: product.id,
              name: product.name,
              slug: product.slug,
              price: product.price,
              stock: product.stock,
            }}
            storeSlug={slug}
          />
        </div>
      </article>
    </main>
  );
}

function formatPrice(price: string): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
  }).format(Number(price));
}
