"use client";

import { FormEvent, useState } from "react";
import { authClient } from "@/lib/auth-client";

export function ForgotPasswordForm() {
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");

    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "").trim().toLowerCase();

    try {
      const result = await authClient.requestPasswordReset({
        email,
        redirectTo: `${window.location.origin}/reset-password`,
      });
      setMessage(
        result.error
          ? "No pudimos procesar la solicitud. Intentá nuevamente en unos minutos."
          : "Si la cuenta existe, recibirás un correo con los próximos pasos.",
      );
    } catch {
      setMessage("No pudimos procesar la solicitud. Intentá nuevamente en unos minutos.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit}>
      <label>
        Correo electrónico
        <input autoComplete="email" name="email" required type="email" />
      </label>
      {message && <p className="form-message" role="status">{message}</p>}
      <button className="button button--primary button--full" disabled={pending} type="submit">
        {pending ? "Enviando..." : "Enviar instrucciones"}
      </button>
    </form>
  );
}
