import Link from "next/link";
import { AuthForm } from "../_components/auth-form";

export default function SignInPage() {
  return (
    <main className="auth-page">
      <section aria-labelledby="auth-title" className="auth-card">
        <Link className="brand" href="/">Comercio</Link>
        <p className="eyebrow">Tu espacio de trabajo</p>
        <h1 id="auth-title">Ingresá a tu cuenta</h1>
        <p className="muted">Administrá tu tienda y tus ventas desde un solo lugar.</p>
        <AuthForm mode="sign-in" />
      </section>
    </main>
  );
}
