import { Suspense } from "react";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { StoreForm } from "../store-form";
import { auth } from "@/lib/auth";
import { pool } from "@/db/pool";
import { getStoreForUser } from "@/db/stores";
import { MercadoPagoConnection } from "./mercadopago-connection";
import { getPaymentConnectionForUser } from "@/db/mercadopago";

type StoreSettingsPageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ mercadopago?: string }>;
};

export default function StoreSettingsPage({ params, searchParams }: StoreSettingsPageProps) {
  return (
    <Suspense fallback={<main className="dashboard-page"><p>Preparando la configuración...</p></main>}>
      <StoreSettingsContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function StoreSettingsContent({ params, searchParams }: StoreSettingsPageProps) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");

  const { slug } = await params;
  const { mercadopago } = await searchParams;
  const store = await getStoreForUser(pool, session.user.id, slug);
  if (!store || store.role !== "owner") notFound();
  const paymentConnection = await getPaymentConnectionForUser(pool, session.user.id, slug);

  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <Link className="brand" href="/dashboard">Comercio</Link>
        <nav className="site-nav" aria-label="Acciones de la tienda">
          <Link className="button button--secondary" href={`/dashboard/stores/${encodeURIComponent(slug)}/orders`}>
            Ver pedidos
          </Link>
          <Link className="button button--secondary" href={`/dashboard/stores/${encodeURIComponent(slug)}/products`}>
            Administrar productos
          </Link>
          {store.isPublished && (
            <Link
              className="button button--primary"
              href={`/s/${encodeURIComponent(slug)}`}
              rel="noopener noreferrer"
              target="_blank"
            >
              Ver tienda
            </Link>
          )}
          <Link className="button button--secondary" href="/dashboard">Volver al panel</Link>
        </nav>
      </header>
      <section aria-labelledby="store-title" className="dashboard-content">
        <p className="eyebrow">Configuración de la tienda</p>
        <h1 id="store-title">{store.name}</h1>
        <div className="dashboard-card">
          <StoreForm store={store} />
        </div>
        <div className="dashboard-card">
          <h2>Pagos</h2>
          <MercadoPagoConnection
            connection={paymentConnection}
            storeSlug={slug}
            status={mercadopago}
          />
        </div>
      </section>
    </main>
  );
}
