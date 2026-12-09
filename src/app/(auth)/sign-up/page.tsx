import Link from "next/link";
import { AuthForm } from "../_components/auth-form";

export default function SignUpPage() {
  return (
    <main className="auth-page">
      <section aria-labelledby="auth-title" className="auth-card">
        <Link className="brand" href="/">Comercio</Link>
        <p className="eyebrow">Empezá a vender</p>
        <h1 id="auth-title">Creá tu cuenta</h1>
        <p className="muted">Primero verificamos tu correo; después vas a poder crear tu tienda.</p>
        <AuthForm mode="sign-up" />
      </section>
    </main>
  );
}
