"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { authClient } from "@/lib/auth-client";

export function ResetPasswordForm() {
  const [error, setError] = useState("");
  const [complete, setComplete] = useState(false);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setPending(true);

    const formData = new FormData(event.currentTarget);
    const password = String(formData.get("password") ?? "");
    const confirmation = String(formData.get("confirmation") ?? "");
    const token = new URLSearchParams(window.location.search).get("token");

    if (!token) {
      setError("El enlace no es válido o venció. Solicitá uno nuevo.");
      setPending(false);
      return;
    }

    if (password !== confirmation) {
      setError("Las contraseñas no coinciden.");
      setPending(false);
      return;
    }

    try {
      const result = await authClient.resetPassword({ newPassword: password, token });
      if (result.error) {
        setError("El enlace no es válido o venció. Solicitá uno nuevo.");
      } else {
        setComplete(true);
      }
    } catch {
      setError("No pudimos cambiar la contraseña. Solicitá un enlace nuevo.");
    } finally {
      setPending(false);
    }
  }

  if (complete) {
    return (
      <div className="form">
        <p className="form-message" role="status">Tu contraseña se actualizó correctamente.</p>
        <Link className="button button--primary button--full" href="/sign-in">Ingresar</Link>
      </div>
    );
  }

  return (
    <form className="form" onSubmit={handleSubmit}>
      <label>
        Nueva contraseña
        <input autoComplete="new-password" minLength={12} maxLength={128} name="password" required type="password" />
      </label>
      <label>
        Confirmar contraseña
        <input autoComplete="new-password" minLength={12} maxLength={128} name="confirmation" required type="password" />
      </label>
      {error && <p className="form-message form-message--error" role="alert">{error}</p>}
      <button className="button button--primary button--full" disabled={pending} type="submit">
        {pending ? "Actualizando..." : "Guardar contraseña"}
      </button>
    </form>
  );
}
