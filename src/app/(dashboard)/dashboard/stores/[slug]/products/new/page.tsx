import { Suspense } from "react";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ProductForm } from "../product-form";
import { auth } from "@/lib/auth";
import { pool } from "@/db/pool";
import { getStoreForUser } from "@/db/stores";

type NewProductPageProps = {
  params: Promise<{ slug: string }>;
};

export default function NewProductPage({ params }: NewProductPageProps) {
  return (
    <Suspense fallback={<main className="dashboard-page"><p>Preparando el formulario...</p></main>}>
      <NewProductContent params={params} />
    </Suspense>
  );
}

async function NewProductContent({ params }: NewProductPageProps) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");

  const { slug } = await params;
  const store = await getStoreForUser(pool, session.user.id, slug);
  if (!store) notFound();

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
        <h1 id="product-title">Nuevo producto</h1>
        <div className="dashboard-card">
          <ProductForm storeSlug={slug} />
        </div>
      </section>
    </main>
  );
}
