import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pool } from "@/db/pool";
import { isStorePaymentConnected } from "@/db/mercadopago";
import { getPublishedStoreBySlug } from "@/db/stores";
import { CheckoutForm } from "./checkout-form";

type CheckoutPageProps = {
  params: Promise<{ slug: string }>;
};

export default function CheckoutPage({ params }: CheckoutPageProps) {
  return (
    <Suspense fallback={<main className="storefront-page"><p>Preparando el carrito...</p></main>}>
      <CheckoutContent params={params} />
    </Suspense>
  );
}

async function CheckoutContent({ params }: CheckoutPageProps) {
  const { slug } = await params;
  const store = await getPublishedStoreBySlug(pool, slug);
  if (!store) notFound();

  const paymentConnected = await isStorePaymentConnected(pool, store.id);
  return (
    <main className="storefront-page">
      <header className="storefront-header">
        <Link className="brand" href="/">Comercio</Link>
        <Link className="storefront-store-name" href={`/s/${encodeURIComponent(slug)}`}>{store.name}</Link>
      </header>
      <section aria-labelledby="checkout-title" className="checkout-content">
        <p className="eyebrow">{store.name}</p>
        <h1 id="checkout-title">Finalizar compra</h1>
        {!store.pickupEnabled && !store.shippingEnabled ? (
          <p className="form-message form-message--error" role="alert">
            Esta tienda no tiene opciones de entrega activas.
          </p>
        ) : !paymentConnected ? (
          <p className="form-message form-message--error" role="alert">
            Esta tienda todavía no está habilitada para recibir pagos.
          </p>
        ) : (
          <CheckoutForm
            pickupEnabled={store.pickupEnabled}
            pickupInstructions={store.pickupInstructions}
            shippingCost={store.shippingCost}
            shippingEnabled={store.shippingEnabled}
            shippingInstructions={store.shippingInstructions}
            storeName={store.name}
            storeSlug={slug}
          />
        )}
      </section>
    </main>
  );
}
