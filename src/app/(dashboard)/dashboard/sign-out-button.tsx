"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function SignOutButton() {
  const router = useRouter();
  const [error, setError] = useState("");

  async function handleSignOut() {
    try {
      const result = await authClient.signOut();
      if (result.error) {
        setError("No se pudo cerrar la sesión. Intentá nuevamente.");
        return;
      }

      router.replace("/sign-in");
      router.refresh();
    } catch {
      setError("No se pudo cerrar la sesión. Intentá nuevamente.");
    }
  }

  return (
    <div>
      <button className="button button--secondary" onClick={handleSignOut} type="button">
        Cerrar sesión
      </button>
      {error && <p className="form-message form-message--error" role="alert">{error}</p>}
    </div>
  );
}
