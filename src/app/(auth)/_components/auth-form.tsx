"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { authClient } from "@/lib/auth-client";

type AuthFormProps = {
  mode: "sign-in" | "sign-up";
};

export function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const isSignUp = mode === "sign-up";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setPending(true);

    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "").trim().toLowerCase();
    const password = String(formData.get("password") ?? "");

    try {
      if (isSignUp) {
        const name = String(formData.get("name") ?? "").trim();
        const result = await authClient.signUp.email({
          name,
          email,
          password,
          callbackURL: "/dashboard",
        });

        if (result.error) {
          setError("No pudimos crear la cuenta. Revisá los datos e intentá nuevamente.");
          return;
        }

        setMessage("Cuenta creada. Revisá tu correo para verificar la dirección.");
      } else {
        const result = await authClient.signIn.email({
          email,
          password,
          callbackURL: "/dashboard",
        });

        if (result.error) {
          setError("No pudimos iniciar sesión. Revisá tu correo y contraseña.");
          return;
        }

        router.replace("/dashboard");
        router.refresh();
      }
    } catch {
      setError("Ocurrió un problema. Intentá nuevamente en unos minutos.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit}>
      {isSignUp && (
        <label>
          Nombre
          <input
            autoComplete="name"
            maxLength={120}
            name="name"
            required
          />
        </label>
      )}
      <label>
        Correo electrónico
        <input
          autoComplete="email"
          name="email"
          required
          type="email"
        />
      </label>
      <label>
        Contraseña
        <input
          autoComplete={isSignUp ? "new-password" : "current-password"}
          minLength={12}
          maxLength={128}
          name="password"
          required
          type="password"
        />
      </label>
      {isSignUp && (
        <p className="field-hint">Usá al menos 12 caracteres.</p>
      )}
      {error && <p className="form-message form-message--error" role="alert">{error}</p>}
      {message && <p className="form-message" role="status">{message}</p>}
      <button className="button button--primary button--full" disabled={pending} type="submit">
        {pending ? "Un momento..." : isSignUp ? "Crear cuenta" : "Ingresar"}
      </button>
      <div className="form-links">
        {isSignUp ? (
          <Link href="/sign-in">Ya tengo una cuenta</Link>
        ) : (
          <>
            <Link href="/forgot-password">Olvidé mi contraseña</Link>
            <Link href="/sign-up">Crear cuenta</Link>
          </>
        )}
      </div>
    </form>
  );
}
