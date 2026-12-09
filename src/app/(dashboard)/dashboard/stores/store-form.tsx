"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import type { StoreDetails } from "@/db/stores";
import { slugifyStoreName } from "@/lib/store-input";

type StoreFormProps = {
  store?: StoreDetails;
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

function responseSlug(data: unknown): string | undefined {
  if (
    typeof data === "object" &&
    data !== null &&
    "store" in data &&
    typeof data.store === "object" &&
    data.store !== null &&
    "slug" in data.store &&
    typeof data.store.slug === "string"
  ) {
    return data.store.slug;
  }
}

export function StoreForm({ store }: StoreFormProps) {
  const router = useRouter();
  const [name, setName] = useState(store?.name ?? "");
  const [slug, setSlug] = useState(store?.slug ?? "");
  const [slugEdited, setSlugEdited] = useState(Boolean(store));
  const [description, setDescription] = useState(store?.description ?? "");
  const [contactEmail, setContactEmail] = useState(store?.contactEmail ?? "");
  const [contactPhone, setContactPhone] = useState(store?.contactPhone ?? "");
  const [pickupEnabled, setPickupEnabled] = useState(store?.pickupEnabled ?? true);
  const [shippingEnabled, setShippingEnabled] = useState(store?.shippingEnabled ?? false);
  const [isPublished, setIsPublished] = useState(store?.isPublished ?? false);
  const [shippingCost, setShippingCost] = useState(store?.shippingCost ?? "0");
  const [pickupInstructions, setPickupInstructions] = useState(store?.pickupInstructions ?? "");
  const [shippingInstructions, setShippingInstructions] = useState(store?.shippingInstructions ?? "");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setPending(true);

    try {
      const response = await fetch(
        store ? `/api/stores/${encodeURIComponent(store.slug)}` : "/api/stores",
        {
          method: store ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            slug,
            description,
            contactEmail,
            contactPhone,
            pickupEnabled,
            shippingEnabled,
            shippingCost: shippingEnabled ? shippingCost : "0",
            pickupInstructions,
            shippingInstructions,
            isPublished,
          }),
        },
      );
      const data: unknown = await response.json();

      if (!response.ok) {
        setError(responseError(data) ?? "No se pudo guardar la tienda.");
        return;
      }

      if (store) {
        setMessage("Los cambios se guardaron.");
        router.refresh();
      } else {
        const savedSlug = responseSlug(data);
        if (!savedSlug) {
          setError("La tienda se guardó, pero no pudimos abrir su configuración.");
          return;
        }
        router.push(`/dashboard/stores/${encodeURIComponent(savedSlug)}`);
        router.refresh();
      }
    } catch {
      setError("No pudimos conectar con el servidor. Intentá nuevamente.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="form store-form" onSubmit={handleSubmit}>
      <label>
        Nombre de la tienda
        <input
          autoComplete="organization"
          maxLength={120}
          name="name"
          onChange={(event) => {
            const value = event.currentTarget.value;
            setName(value);
            if (!slugEdited) setSlug(slugifyStoreName(value));
          }}
          required
          value={name}
        />
      </label>
      {store ? (
        <p className="field-hint">Enlace: /s/{store.slug} · El enlace público no se puede cambiar.</p>
      ) : (
        <label>
          Enlace de la tienda
          <div className="slug-input">
            <span>/s/</span>
            <input
              autoCapitalize="none"
              autoComplete="off"
              maxLength={63}
              name="slug"
              onChange={(event) => {
                setSlugEdited(true);
                setSlug(event.currentTarget.value.toLowerCase());
              }}
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              required
              value={slug}
            />
          </div>
        </label>
      )}
      <label>
        Descripción
        <textarea
          maxLength={500}
          name="description"
          onChange={(event) => setDescription(event.currentTarget.value)}
          rows={4}
          value={description}
        />
      </label>
      <div className="form-row">
        <label>
          Correo de contacto
          <input
            autoComplete="email"
            maxLength={254}
            name="contactEmail"
            onChange={(event) => setContactEmail(event.currentTarget.value)}
            type="email"
            value={contactEmail}
          />
        </label>
        <label>
          Teléfono de contacto
          <input
            autoComplete="tel"
            maxLength={32}
            name="contactPhone"
            onChange={(event) => setContactPhone(event.currentTarget.value)}
            type="tel"
            value={contactPhone}
          />
        </label>
      </div>
      <fieldset className="delivery-options">
        <legend>Entrega</legend>
        <label className="checkbox-label">
          <input
            checked={pickupEnabled}
            onChange={(event) => setPickupEnabled(event.currentTarget.checked)}
            type="checkbox"
          />
          Permitir retiro en el local
        </label>
        {pickupEnabled && (
          <label>
            Instrucciones para el retiro
            <textarea
              maxLength={500}
              onChange={(event) => setPickupInstructions(event.currentTarget.value)}
              rows={3}
              value={pickupInstructions}
            />
          </label>
        )}
        <label className="checkbox-label">
          <input
            checked={shippingEnabled}
            onChange={(event) => setShippingEnabled(event.currentTarget.checked)}
            type="checkbox"
          />
          Ofrecer envío
        </label>
        {shippingEnabled && (
          <>
            <label>
              Costo de envío (ARS)
              <input
                inputMode="decimal"
                max="9999999999.99"
                min="0"
                onChange={(event) => setShippingCost(event.currentTarget.value)}
                step="0.01"
                type="number"
                value={shippingCost}
              />
            </label>
            <label>
              Instrucciones para el envío
              <textarea
                maxLength={500}
                onChange={(event) => setShippingInstructions(event.currentTarget.value)}
                rows={3}
                value={shippingInstructions}
              />
            </label>
          </>
        )}
      </fieldset>
      <label className="checkbox-label">
        <input
          checked={isPublished}
          onChange={(event) => setIsPublished(event.currentTarget.checked)}
          type="checkbox"
        />
        Publicar la tienda
      </label>
      <p className="field-hint">
        Al publicar, la vidriera y los productos activos quedan visibles para cualquier persona.
      </p>
      {error && <p className="form-message form-message--error" role="alert">{error}</p>}
      {message && <p className="form-message" role="status">{message}</p>}
      <button className="button button--primary" disabled={pending} type="submit">
        {pending ? "Guardando..." : store ? "Guardar cambios" : "Crear tienda"}
      </button>
    </form>
  );
}
