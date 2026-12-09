import Image from "next/image";
import { Suspense } from "react";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { pool } from "@/db/pool";
import { listProductsForUser } from "@/db/products";
import { getStoreForUser } from "@/db/stores";
import { getProductImageUrl } from "@/lib/object-storage";

type StoreProductsPageProps = {
  params: Promise<{ slug: string }>;
};

export default function StoreProductsPage({ params }: StoreProductsPageProps) {
  return (
    <Suspense fallback={<main className="dashboard-page"><p>Cargando productos...</p></main>}>
      <StoreProductsContent params={params} />
    </Suspense>
  );
}

async function StoreProductsContent({ params }: StoreProductsPageProps) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");

  const { slug } = await params;
  const store = await getStoreForUser(pool, session.user.id, slug);
  if (!store) notFound();

  const products = await listProductsForUser(pool, session.user.id, slug);

  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <Link className="brand" href="/dashboard">Comercio</Link>
        <nav className="site-nav" aria-label="Navegación de tienda">
          <Link href={`/dashboard/stores/${encodeURIComponent(slug)}`}>Configuración</Link>
          <Link className="button button--secondary" href="/dashboard">Volver al panel</Link>
        </nav>
      </header>
      <section aria-labelledby="products-title" className="dashboard-content">
        <p className="eyebrow">{store.name}</p>
        <div className="dashboard-card-heading">
          <h1 id="products-title">Productos</h1>
          <Link className="button button--primary" href={`/dashboard/stores/${encodeURIComponent(slug)}/products/new`}>
            Agregar producto
          </Link>
        </div>
        {products.length === 0 ? (
          <div className="dashboard-card">
            <p className="muted">Todavía no cargaste productos. Agregá el primero para completar tu vidriera.</p>
          </div>
        ) : (
          <ul className="product-admin-list">
            {products.map((product) => (
              <li key={product.id}>
                <Link href={`/dashboard/stores/${encodeURIComponent(slug)}/products/${encodeURIComponent(product.slug)}`}>
                  {getProductImageUrl(product.imageKey) ? (
                    <Image
                      alt=""
                      height={96}
                      src={getProductImageUrl(product.imageKey) ?? ""}
                      unoptimized
                      width={96}
                    />
                  ) : (
                    <span className="product-image-placeholder" aria-hidden="true">Sin foto</span>
                  )}
                  <span className="product-admin-info">
                    <strong>{product.name}</strong>
                    <span>{formatPrice(product.price)} · {product.stock} disponibles</span>
                  </span>
                  <span className={product.active ? "product-status" : "product-status product-status--inactive"}>
                    {product.active ? "Visible" : "Oculto"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

function formatPrice(price: string): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
  }).format(Number(price));
}
