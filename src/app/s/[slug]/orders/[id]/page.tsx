import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublicOrder } from "@/db/orders";
import { pool } from "@/db/pool";

type OrderPageProps = {
  params: Promise<{ slug: string; id: string }>;
};

const orderStatus: Record<string, string> = {
  pending_payment: "Esperando el pago",
  paid: "Pago confirmado",
  rejected: "Pago rechazado",
  cancelled: "Pedido cancelado",
  expired: "El tiempo para pagar venció",
  manual_review: "Estamos revisando el pago",
  refunded: "Pago reembolsado",
};

export default function OrderPage({ params }: OrderPageProps) {
  return (
    <Suspense fallback={<main className="storefront-page"><p>Consultando el pedido...</p></main>}>
      <OrderContent params={params} />
    </Suspense>
  );
}

async function OrderContent({ params }: OrderPageProps) {
  const { slug, id } = await params;
  const order = await getPublicOrder(pool, slug, id);
  if (!order) notFound();

  return (
    <main className="storefront-page">
      <header className="storefront-header">
        <Link className="brand" href="/">Comercio</Link>
        <Link className="storefront-store-name" href={`/s/${encodeURIComponent(slug)}`}>
          {order.storeName}
        </Link>
      </header>
      <section aria-labelledby="order-title" className="order-status-page">
        <p className="eyebrow">Pedido recibido</p>
        <h1 id="order-title">{orderStatus[order.status] ?? "Estado del pedido"}</h1>
        <p className="muted">Número de pedido: {order.id}</p>
        {order.status === "pending_payment" && order.paymentUrl && (
          <a
            className="button button--primary"
            href={order.paymentUrl}
            rel="noopener noreferrer"
            target="_blank"
          >
            Continuar con el pago
          </a>
        )}
        <div className="checkout-summary">
          <h2>Detalle</h2>
          <ul className="checkout-items">
            {order.items.map((item, index) => (
              <li key={`${item.name}-${index}`}>
                <span><strong>{item.name}</strong><small>Cantidad: {item.quantity}</small></span>
                <strong>{formatPrice(item.lineTotal)}</strong>
              </li>
            ))}
          </ul>
          <p className="checkout-total">
            <span>Total</span>
            <strong>{formatPrice(order.total)}</strong>
          </p>
        </div>
        <Link className="button button--secondary" href={`/s/${encodeURIComponent(slug)}`}>
          Volver a la tienda
        </Link>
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
