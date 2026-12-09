import Image from "next/image";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { pool } from "@/db/pool";
import { listPublicProducts } from "@/db/products";
import { getPublishedStoreBySlug } from "@/db/stores";
import { getProductImageUrl } from "@/lib/object-storage";

type StorefrontPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: StorefrontPageProps): Promise<Metadata> {
  const { slug } = await params;
  const store = await getPublishedStoreBySlug(pool, slug);
  return store
    ? {
        title: store.name,
        description: store.description || `Conocé los productos de ${store.name}.`,
      }
    : { title: "Tienda no encontrada" };
}

export default function StorefrontPage({ params }: StorefrontPageProps) {
  return (
    <Suspense fallback={<main className="storefront-page"><p>Cargando tienda...</p></main>}>
      <StorefrontContent params={params} />
    </Suspense>
  );
}

async function StorefrontContent({ params }: StorefrontPageProps) {
  const { slug } = await params;
  const store = await getPublishedStoreBySlug(pool, slug);
  if (!store) notFound();

  const products = await listPublicProducts(pool, store.id);

  return (
    <main className="storefront-page">
      <header className="storefront-header">
        <Link className="brand" href="/">Comercio</Link>
        <Link className="storefront-store-name" href={`/s/${encodeURIComponent(slug)}`}>{store.name}</Link>
        <Link className="button button--secondary" href={`/s/${encodeURIComponent(slug)}/checkout`}>
          Carrito
        </Link>
      </header>
      <section aria-labelledby="store-title" className="storefront-intro">
        <p className="eyebrow">Tienda online</p>
        <h1 id="store-title">{store.name}</h1>
        {store.description && <p className="store-description">{store.description}</p>}
        <div className="delivery-badges">
          {store.pickupEnabled && <span>Retiro disponible</span>}
          {store.shippingEnabled && <span>Envíos disponibles</span>}
        </div>
      </section>
      <section aria-labelledby="catalog-title" className="storefront-catalog">
        <h2 id="catalog-title">Productos</h2>
        {products.length === 0 ? (
          <p className="muted">Esta tienda todavía no publicó productos.</p>
        ) : (
          <ul className="product-grid">
            {products.map((product) => {
              const imageUrl = getProductImageUrl(product.imageKey);
              return (
                <li className="product-card" key={product.id}>
                  <Link href={`/s/${encodeURIComponent(slug)}/${encodeURIComponent(product.slug)}`}>
                    {imageUrl ? (
                      <Image
                        alt={product.name}
                        height={360}
                        src={imageUrl}
                        unoptimized
                        width={480}
                      />
                    ) : (
                      <span className="product-card-placeholder">Sin foto</span>
                    )}
                    <span className="product-card-content">
                      <strong>{product.name}</strong>
                      <span>{formatPrice(product.price)}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <footer className="storefront-footer">
        {(store.contactEmail || store.contactPhone) && (
          <div>
            <strong>Contacto</strong>
            {store.contactEmail && <a href={`mailto:${store.contactEmail}`}>{store.contactEmail}</a>}
            {store.contactPhone && <a href={`tel:${store.contactPhone}`}>{store.contactPhone}</a>}
          </div>
        )}
        {store.shippingEnabled && (
          <p>Envío: {formatPrice(store.shippingCost)} · {store.shippingInstructions}</p>
        )}
        {store.pickupEnabled && store.pickupInstructions && <p>Retiro: {store.pickupInstructions}</p>}
      </footer>
    </main>
  );
}

function formatPrice(price: string): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
  }).format(Number(price));
}
