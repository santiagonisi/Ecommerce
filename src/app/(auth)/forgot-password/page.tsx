import Link from "next/link";
import { ForgotPasswordForm } from "../_components/forgot-password-form";

export default function ForgotPasswordPage() {
  return (
    <main className="auth-page">
      <section aria-labelledby="auth-title" className="auth-card">
        <Link className="brand" href="/">Comercio</Link>
        <p className="eyebrow">Recuperación de acceso</p>
        <h1 id="auth-title">Restablecé tu contraseña</h1>
        <p className="muted">Te enviaremos instrucciones si existe una cuenta con ese correo.</p>
        <ForgotPasswordForm />
        <Link className="form-back-link" href="/sign-in">Volver a ingresar</Link>
      </section>
    </main>
  );
}
