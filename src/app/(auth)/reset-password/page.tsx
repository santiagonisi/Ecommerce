import Link from "next/link";
import { ResetPasswordForm } from "../_components/reset-password-form";

export default function ResetPasswordPage() {
  return (
    <main className="auth-page">
      <section aria-labelledby="auth-title" className="auth-card">
        <Link className="brand" href="/">Comercio</Link>
        <p className="eyebrow">Recuperación de acceso</p>
        <h1 id="auth-title">Elegí una contraseña nueva</h1>
        <p className="muted">La contraseña debe tener al menos 12 caracteres.</p>
        <ResetPasswordForm />
      </section>
    </main>
  );
}
