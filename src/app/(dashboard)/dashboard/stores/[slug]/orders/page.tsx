import { Suspense } from "react";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getStoreForUser } from "@/db/stores";
import { listOrdersForUser } from "@/db/operations";
import { pool } from "@/db/pool";
import { auth } from "@/lib/auth";

type StoreOrdersPageProps = {
  params: Promise<{ slug: string }>;
};

const orderStatus: Record<string, string> = {
  pending_payment: "Esperando pago",
  paid: "Pagado",
  rejected: "Pago rechazado",
  cancelled: "Cancelado",
  expired: "Vencido",
  manual_review: "Revisión manual",
  refunded: "Reembolsado",
};

const fulfillmentStatus: Record<string, string> = {
  not_started: "Sin preparar",
  preparing: "Preparando",
  ready_for_pickup: "Listo para retirar",
  shipped: "Despachado",
  completed: "Completado",
  cancelled: "Cancelado",
};

export default function StoreOrdersPage({ params }: StoreOrdersPageProps) {
  return (
    <Suspense fallback={<main className="dashboard-page"><p>Cargando pedidos...</p></main>}>
      <StoreOrdersContent params={params} />
    </Suspense>
  );
}

async function StoreOrdersContent({ params }: StoreOrdersPageProps) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");

  const { slug } = await params;
  const store = await getStoreForUser(pool, session.user.id, slug);
  if (!store || store.role !== "owner") notFound();

  const orders = await listOrdersForUser(pool, session.user.id, slug);

  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <Link className="brand" href="/">Comercio</Link>
        <nav aria-label="Acciones de la tienda" className="site-nav">
          <Link className="button button--secondary" href={`/dashboard/stores/${encodeURIComponent(slug)}`}>
            Configuración
          </Link>
          <Link className="button button--secondary" href="/dashboard">Volver al panel</Link>
        </nav>
      </header>
      <section aria-labelledby="orders-title" className="dashboard-content">
        <p className="eyebrow">{store.name}</p>
        <h1 id="orders-title">Pedidos</h1>
        <div className="dashboard-card">
          {orders.length === 0 ? (
            <p className="muted">Todavía no hay pedidos.</p>
          ) : (
            <>
              <p className="field-hint">Mostrando los 50 pedidos más recientes.</p>
              <ul className="order-list">
                {orders.map((order) => (
                  <li key={order.id}>
                    <Link href={`/dashboard/stores/${encodeURIComponent(slug)}/orders/${encodeURIComponent(order.id)}`}>
                      <span>
                        <strong>{order.customerName}</strong>
                        <small>
                          {formatDate(order.createdAt)} · {orderStatus[order.status] ?? order.status}
                          {order.status === "paid" && ` · ${fulfillmentStatus[order.fulfillmentStatus]}`}
                        </small>
                      </span>
                      <strong>{formatPrice(order.total)}</strong>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </section>
    </main>
  );
}

function formatPrice(value: string): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
  }).format(Number(value));
}

function formatDate(value: Date): string {
  return new Intl.DateTimeFormat("es-AR", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(value);
}
