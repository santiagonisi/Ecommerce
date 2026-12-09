"use client";

import { useCallback, useMemo, useState, useSyncExternalStore, type FormEvent } from "react";
import Link from "next/link";
import { readCart } from "@/lib/cart";

type CheckoutFormProps = {
  storeSlug: string;
  storeName: string;
  pickupEnabled: boolean;
  shippingEnabled: boolean;
  shippingCost: string;
  shippingInstructions: string;
  pickupInstructions: string;
};

function formatPrice(value: number): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
  }).format(value);
}

function validCheckoutUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      (url.hostname === "mercadopago.com" ||
        url.hostname.endsWith(".mercadopago.com") ||
        url.hostname === "mercadopago.com.ar" ||
        url.hostname.endsWith(".mercadopago.com.ar"))
    );
  } catch {
    return false;
  }
}

export function CheckoutForm(props: CheckoutFormProps) {
  const storageKey = `commerce-cart:${props.storeSlug}`;
  const subscribe = useCallback((callback: () => void) => {
    window.addEventListener("storage", callback);
    window.addEventListener("commerce-cart-change", callback);
    return () => {
      window.removeEventListener("storage", callback);
      window.removeEventListener("commerce-cart-change", callback);
    };
  }, []);
  const getSnapshot = useCallback(
    () => window.localStorage.getItem(storageKey) ?? "",
    [storageKey],
  );
  const cartValue = useSyncExternalStore(subscribe, getSnapshot, () => "");
  const cart = useMemo(() => readCart(cartValue), [cartValue]);
  const [method, setMethod] = useState<"pickup" | "shipping">(
    props.pickupEnabled ? "pickup" : "shipping",
  );
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  function setQuantity(productId: string, quantity: number) {
    const updated = cart
      .map((item) => item.productId === productId ? { ...item, quantity } : item)
      .filter((item) => item.quantity > 0);
    window.localStorage.setItem(
      storageKey,
      JSON.stringify(updated),
    );
    window.dispatchEvent(new Event("commerce-cart-change"));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setPending(true);
    const formData = new FormData(event.currentTarget);
    const snapshot = JSON.stringify(cart.map(({ productId, quantity }) => ({ productId, quantity })));
    const keyName = `commerce-checkout:${props.storeSlug}`;
    let checkoutKey: string;
    try {
      const saved = window.sessionStorage.getItem(keyName);
      const parsed = saved ? JSON.parse(saved) as { snapshot?: unknown; key?: unknown } : null;
      if (
        parsed?.snapshot === snapshot &&
        typeof parsed.key === "string" &&
        /^[0-9a-f-]{36}$/i.test(parsed.key)
      ) {
        checkoutKey = parsed.key;
      } else {
        checkoutKey = crypto.randomUUID();
        window.sessionStorage.setItem(keyName, JSON.stringify({ snapshot, key: checkoutKey }));
      }

      const response = await fetch(
        `/api/stores/${encodeURIComponent(props.storeSlug)}/checkout`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            checkoutKey,
            customerName: formData.get("customerName"),
            customerEmail: formData.get("customerEmail"),
            customerPhone: formData.get("customerPhone"),
            fulfillmentMethod: method,
            shippingAddress: method === "shipping" ? {
              address: formData.get("address"),
              city: formData.get("city"),
              province: formData.get("province"),
              postalCode: formData.get("postalCode"),
            } : null,
            items: cart.map(({ productId, quantity }) => ({ productId, quantity })),
          }),
        },
      );
      const data: unknown = await response.json();
      if (!response.ok) {
        setError(
          typeof data === "object" && data !== null && "error" in data && typeof data.error === "string"
            ? data.error
            : "No pudimos iniciar el pago. Intentá nuevamente.",
        );
        return;
      }
      if (
        typeof data !== "object" ||
        data === null ||
        !("checkoutUrl" in data) ||
        !validCheckoutUrl(data.checkoutUrl)
      ) {
        setError("El servidor devolvió un enlace de pago no válido.");
        return;
      }
      window.location.assign(data.checkoutUrl);
    } catch {
      setError("No pudimos conectar con el servidor. Revisá tu conexión e intentá nuevamente.");
    } finally {
      setPending(false);
    }
  }

  const subtotal = cart.reduce(
    (total, item) => total + Number(item.price) * item.quantity,
    0,
  );
  const total = subtotal + (method === "shipping" ? Number(props.shippingCost) : 0);

  if (cart.length === 0) {
    return (
      <div>
        <p className="muted">Tu carrito está vacío.</p>
        <Link className="button button--secondary" href={`/s/${encodeURIComponent(props.storeSlug)}`}>
          Volver a la tienda
        </Link>
      </div>
    );
  }

  return (
    <div className="checkout-layout">
      <section aria-label="Productos del carrito" className="checkout-summary">
        <h2>Tu pedido</h2>
        <ul className="checkout-items">
          {cart.map((item) => (
            <li key={item.productId}>
              <span>
                <strong>{item.name}</strong>
                <small>{formatPrice(Number(item.price))} c/u</small>
              </span>
              <span className="quantity-control">
                <button
                  aria-label={`Quitar una unidad de ${item.name}`}
                  onClick={() => setQuantity(item.productId, item.quantity - 1)}
                  type="button"
                >−</button>
                <span>{item.quantity}</span>
                <button
                  aria-label={`Agregar una unidad de ${item.name}`}
                  onClick={() => setQuantity(item.productId, Math.min(item.quantity + 1, 99))}
                  type="button"
                >+</button>
              </span>
            </li>
          ))}
        </ul>
        <p className="checkout-total">
          <span>Total estimado</span>
          <strong>{formatPrice(total)}</strong>
        </p>
        <p className="field-hint">El total definitivo se confirma al validar stock y precios.</p>
      </section>

      <form className="form checkout-form" onSubmit={submit}>
        <h2>Datos de contacto</h2>
        <label>
          Nombre y apellido
          <input autoComplete="name" maxLength={120} name="customerName" required />
        </label>
        <label>
          Correo electrónico
          <input autoComplete="email" maxLength={254} name="customerEmail" required type="email" />
        </label>
        <label>
          Teléfono
          <input autoComplete="tel" maxLength={32} name="customerPhone" required type="tel" />
        </label>

        <fieldset className="delivery-options">
          <legend>Forma de entrega</legend>
          {props.pickupEnabled && (
            <label>
              <input
                checked={method === "pickup"}
                name="fulfillmentMethod"
                onChange={() => setMethod("pickup")}
                type="radio"
                value="pickup"
              />
              Retiro en el local
            </label>
          )}
          {props.shippingEnabled && (
            <label>
              <input
                checked={method === "shipping"}
                name="fulfillmentMethod"
                onChange={() => setMethod("shipping")}
                type="radio"
                value="shipping"
              />
              Envío · {formatPrice(Number(props.shippingCost))}
            </label>
          )}
        </fieldset>
        {method === "pickup" && props.pickupInstructions && (
          <p className="field-hint">{props.pickupInstructions}</p>
        )}
        {method === "shipping" && (
          <>
            {props.shippingInstructions && <p className="field-hint">{props.shippingInstructions}</p>}
            <label>Dirección<input autoComplete="street-address" maxLength={180} name="address" required /></label>
            <label>Localidad<input autoComplete="address-level2" maxLength={100} name="city" required /></label>
            <label>Provincia<input autoComplete="address-level1" maxLength={100} name="province" required /></label>
            <label>Código postal<input autoComplete="postal-code" maxLength={20} name="postalCode" required /></label>
          </>
        )}
        {error && <p className="form-message form-message--error" role="alert">{error}</p>}
        <button className="button button--primary button--full" disabled={pending} type="submit">
          {pending ? "Preparando el pago..." : "Continuar a Mercado Pago"}
        </button>
        <p className="field-hint">Pago seguro procesado por Mercado Pago para {props.storeName}.</p>
      </form>
    </div>
  );
}
