import { Suspense } from "react";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ProductForm } from "../product-form";
import { auth } from "@/lib/auth";
import { pool } from "@/db/pool";
import { getProductForUser } from "@/db/products";
import { getStoreForUser } from "@/db/stores";
import { getProductImageUrl } from "@/lib/object-storage";

type EditProductPageProps = {
  params: Promise<{ slug: string; productSlug: string }>;
};

export default function EditProductPage({ params }: EditProductPageProps) {
  return (
    <Suspense fallback={<main className="dashboard-page"><p>Preparando el producto...</p></main>}>
      <EditProductContent params={params} />
    </Suspense>
  );
}

async function EditProductContent({ params }: EditProductPageProps) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");

  const { slug, productSlug } = await params;
  const store = await getStoreForUser(pool, session.user.id, slug);
  if (!store) notFound();

  const product = await getProductForUser(pool, session.user.id, slug, productSlug);
  if (!product) notFound();

  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <Link className="brand" href="/dashboard">Comercio</Link>
        <Link className="button button--secondary" href={`/dashboard/stores/${encodeURIComponent(slug)}/products`}>
          Volver a productos
        </Link>
      </header>
      <section aria-labelledby="product-title" className="dashboard-content">
        <p className="eyebrow">{store.name}</p>
        <h1 id="product-title">Editar producto</h1>
        <div className="dashboard-card">
          <ProductForm
            initialImageUrl={getProductImageUrl(product.imageKey)}
            product={product}
            storeSlug={slug}
          />
        </div>
      </section>
    </main>
  );
}
