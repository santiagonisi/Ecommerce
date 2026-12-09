"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { PaymentConnection } from "@/db/mercadopago";

type MercadoPagoConnectionProps = {
  storeSlug: string;
  connection: PaymentConnection | null;
  status?: string;
};

function responseError(data: unknown): string | undefined {
  if (
    typeof data === "object" &&
    data !== null &&
    "error" in data &&
    typeof data.error === "string"
  ) {
    return data.error;
  }
}

export function MercadoPagoConnection({
  storeSlug,
  connection,
  status,
}: MercadoPagoConnectionProps) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function connect() {
    setError("");
    setPending(true);
    try {
      const response = await fetch(
        `/api/stores/${encodeURIComponent(storeSlug)}/mercado-pago/connect`,
        { method: "POST" },
      );
      const data: unknown = await response.json();
      if (!response.ok) {
        setError(responseError(data) ?? "No pudimos iniciar la conexión.");
        return;
      }

      if (
        typeof data !== "object" ||
        data === null ||
        !("authorizationUrl" in data) ||
        typeof data.authorizationUrl !== "string"
      ) {
        setError("El servidor no devolvió el enlace de autorización.");
        return;
      }

      const authorizationUrl = new URL(data.authorizationUrl);
      if (authorizationUrl.origin !== "https://auth.mercadopago.com") {
        setError("El enlace de autorización no es válido.");
        return;
      }
      window.location.assign(authorizationUrl);
    } catch {
      setError("No pudimos conectar con Mercado Pago. Intentá nuevamente.");
    } finally {
      setPending(false);
    }
  }

  async function disconnect() {
    setError("");
    setPending(true);
    try {
      const response = await fetch(
        `/api/stores/${encodeURIComponent(storeSlug)}/mercado-pago/disconnect`,
        { method: "POST" },
      );
      const data: unknown = await response.json();
      if (!response.ok) {
        setError(responseError(data) ?? "No pudimos desconectar la cuenta.");
        return;
      }
      router.refresh();
    } catch {
      setError("No pudimos conectar con el servidor. Intentá nuevamente.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="payment-connection">
      {status === "connected" && <p className="form-message" role="status">Mercado Pago quedó conectado.</p>}
      {status === "cancelled" && <p className="form-message" role="status">Se canceló la conexión de Mercado Pago.</p>}
      {status === "account-locked" && (
        <p className="form-message form-message--error" role="alert">
          No se puede cambiar a otra cuenta de Mercado Pago después de registrar pedidos en esta tienda.
          Reconectá la cuenta anterior o usá una tienda nueva.
        </p>
      )}
      {status === "error" && (
        <p className="form-message form-message--error" role="alert">
          No pudimos completar la conexión con Mercado Pago.
        </p>
      )}
      {connection ? (
        <>
          <p className="form-message">Cuenta conectada a Mercado Pago.</p>
          <p className="muted">
            Al desconectarla no se aceptarán nuevos pedidos; la credencial cifrada se conservará para verificar pagos pendientes.
          </p>
          <button
            className="button button--secondary"
            disabled={pending}
            onClick={disconnect}
            type="button"
          >
            {pending ? "Procesando..." : "Desconectar cuenta"}
          </button>
        </>
      ) : (
        <>
          <p className="muted">
            Los pagos se acreditarán directamente en la cuenta de Mercado Pago del comercio.
          </p>
          <button
            className="button button--primary"
            disabled={pending}
            onClick={connect}
            type="button"
          >
            {pending ? "Conectando..." : "Conectar Mercado Pago"}
          </button>
        </>
      )}
      {error && <p className="form-message form-message--error" role="alert">{error}</p>}
    </div>
  );
}
