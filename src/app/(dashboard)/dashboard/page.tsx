import { Suspense } from "react";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SignOutButton } from "./sign-out-button";
import { auth } from "@/lib/auth";
import { pool } from "@/db/pool";
import { listStoresForUser } from "@/db/stores";

export default async function DashboardPage() {
  return (
    <Suspense fallback={<main className="dashboard-page"><p>Preparando tu panel...</p></main>}>
      <DashboardContent />
    </Suspense>
  );
}

async function DashboardContent() {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session) {
    redirect("/sign-in");
  }

  const stores = await listStoresForUser(pool, session.user.id);

  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <Link className="brand" href="/">Comercio</Link>
        <div className="account-menu">
          <span>{session.user.name}</span>
          <SignOutButton />
        </div>
      </header>
      <section aria-labelledby="dashboard-title" className="dashboard-content">
        <p className="eyebrow">Panel de administración</p>
        <h1 id="dashboard-title">Hola, {session.user.name}</h1>
        <p className="muted">Desde acá vas a administrar tus tiendas y ventas.</p>
        <div className="dashboard-card">
          <div className="dashboard-card-heading">
            <h2>Tus tiendas</h2>
            <Link className="button button--primary" href="/dashboard/stores/new">
              Crear tienda
            </Link>
          </div>
          {stores.length > 0 ? (
            <ul className="store-list">
              {stores.map((store) => (
                <li key={store.id}>
                  <Link href={`/dashboard/stores/${encodeURIComponent(store.slug)}`}>
                    <strong>{store.name}</strong>
                    <span>/{store.slug}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Todavía no tenés tiendas asociadas. Creá una para empezar.</p>
          )}
        </div>
      </section>
    </main>
  );
}
