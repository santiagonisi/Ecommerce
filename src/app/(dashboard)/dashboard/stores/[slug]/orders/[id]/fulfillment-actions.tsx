"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type FulfillmentActionsProps = {
  storeSlug: string;
  orderId: string;
  actions: Array<{ status: string; label: string }>;
};

export function FulfillmentActions({
  storeSlug,
  orderId,
  actions,
}: FulfillmentActionsProps) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function update(status: string) {
    setPending(true);
    setError("");
    try {
      const response = await fetch(
        `/api/stores/${encodeURIComponent(storeSlug)}/orders/${encodeURIComponent(orderId)}/fulfillment`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
        },
      );
      const data: unknown = await response.json();
      if (!response.ok) {
        setError(
          typeof data === "object" && data !== null && "error" in data && typeof data.error === "string"
            ? data.error
            : "No pudimos actualizar el pedido.",
        );
        return;
      }
      router.refresh();
    } catch {
      setError("No pudimos conectar con el servidor. Intentá nuevamente.");
    } finally {
      setPending(false);
    }
  }

  if (actions.length === 0) return null;
  return (
    <div className="fulfillment-actions">
      {actions.map((action) => (
        <button
          className="button button--primary"
          disabled={pending}
          key={action.status}
          onClick={() => update(action.status)}
          type="button"
        >
          {pending ? "Actualizando..." : action.label}
        </button>
      ))}
      {error && <p className="form-message form-message--error" role="alert">{error}</p>}
    </div>
  );
}
