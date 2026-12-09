import { Suspense } from "react";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getOrderForUser } from "@/db/operations";
import { getStoreForUser } from "@/db/stores";
import { pool } from "@/db/pool";
import { auth } from "@/lib/auth";
import { FulfillmentActions } from "./fulfillment-actions";

type StoreOrderPageProps = {
  params: Promise<{ slug: string; id: string }>;
};

const statusLabels: Record<string, string> = {
  pending_payment: "Esperando el pago",
  paid: "Pago confirmado",
  rejected: "Pago rechazado",
  cancelled: "Cancelado",
  expired: "Vencido",
  manual_review: "Revisión manual",
  refunded: "Reembolsado",
};

const fulfillmentLabels: Record<string, string> = {
  not_started: "Sin preparar",
  preparing: "Preparando",
  ready_for_pickup: "Listo para retirar",
  shipped: "Despachado",
  completed: "Completado",
  cancelled: "Cancelado",
};

export default function StoreOrderPage({ params }: StoreOrderPageProps) {
  return (
    <Suspense fallback={<main className="dashboard-page"><p>Cargando pedido...</p></main>}>
      <StoreOrderContent params={params} />
    </Suspense>
  );
}

async function StoreOrderContent({ params }: StoreOrderPageProps) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");

  const { slug, id } = await params;
  const store = await getStoreForUser(pool, session.user.id, slug);
  if (!store || store.role !== "owner") notFound();

  const order = await getOrderForUser(pool, session.user.id, slug, id);
  if (!order) notFound();

  const actions =
    order.status !== "paid"
      ? []
      : order.fulfillmentStatus === "preparing"
        ? [{
            status: order.fulfillmentMethod === "pickup" ? "ready_for_pickup" : "shipped",
            label: order.fulfillmentMethod === "pickup" ? "Listo para retirar" : "Marcar despachado",
          }]
        : ["ready_for_pickup", "shipped"].includes(order.fulfillmentStatus)
          ? [{ status: "completed", label: "Completar pedido" }]
          : [];

  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <Link className="brand" href="/">Comercio</Link>
        <nav aria-label="Acciones del pedido" className="site-nav">
          <Link className="button button--secondary" href={`/dashboard/stores/${encodeURIComponent(slug)}/orders`}>
            Todos los pedidos
          </Link>
          <Link className="button button--secondary" href={`/dashboard/stores/${encodeURIComponent(slug)}`}>
            Configuración
          </Link>
        </nav>
      </header>
      <section aria-labelledby="order-title" className="dashboard-content">
        <p className="eyebrow">{store.name} · Pedido {order.id}</p>
        <h1 id="order-title">{statusLabels[order.status] ?? order.status}</h1>
        <div className="order-detail-grid">
          <div className="dashboard-card">
            <h2>Cliente</h2>
            <p><strong>{order.customerName}</strong></p>
            <p><a href={`mailto:${order.customerEmail}`}>{order.customerEmail}</a></p>
            <p><a href={`tel:${order.customerPhone}`}>{order.customerPhone}</a></p>
            <h2>Entrega</h2>
            <p>{order.fulfillmentMethod === "pickup" ? "Retiro en el local" : "Envío"}</p>
            {order.shippingAddress && (
              <address className="order-address">
                {order.shippingAddress.address}<br />
                {order.shippingAddress.city}, {order.shippingAddress.province}<br />
                {order.shippingAddress.postalCode}
              </address>
            )}
            <p>Estado: {fulfillmentLabels[order.fulfillmentStatus]}</p>
            {order.paymentStatus && <p>Mercado Pago: {order.paymentStatus}</p>}
            <FulfillmentActions actions={actions} orderId={id} storeSlug={slug} />
          </div>
          <div className="dashboard-card">
            <h2>Productos</h2>
            <ul className="checkout-items">
              {order.items.map((item, index) => (
                <li key={`${item.name}-${index}`}>
                  <span><strong>{item.name}</strong><small>{item.quantity} × {formatPrice(item.unitPrice)}</small></span>
                  <strong>{formatPrice(item.lineTotal)}</strong>
                </li>
              ))}
            </ul>
            <p className="checkout-total">
              <span>Total</span>
              <strong>{formatPrice(order.total)}</strong>
            </p>
          </div>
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
