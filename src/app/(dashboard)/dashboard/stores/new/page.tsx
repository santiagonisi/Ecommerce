import { Suspense } from "react";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { StoreForm } from "../store-form";
import { auth } from "@/lib/auth";

export default function NewStorePage() {
  return (
    <Suspense fallback={<main className="dashboard-page"><p>Preparando el formulario...</p></main>}>
      <NewStoreContent />
    </Suspense>
  );
}

async function NewStoreContent() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");

  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <Link className="brand" href="/dashboard">Comercio</Link>
      </header>
      <section aria-labelledby="store-title" className="dashboard-content">
        <p className="eyebrow">Configuración inicial</p>
        <h1 id="store-title">Creá tu tienda</h1>
        <p className="muted">Completá la información que tus clientes verán y elegí cómo entregar los pedidos.</p>
        <div className="dashboard-card">
          <StoreForm />
        </div>
      </section>
    </main>
  );
}
