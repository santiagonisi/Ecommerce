import Link from "next/link";

export default function Home() {
  return (
    <main className="page">
      <header className="site-header">
        <Link className="brand" href="/">Comercio</Link>
        <nav aria-label="Navegación principal" className="site-nav">
          <Link href="/sign-in">Ingresar</Link>
          <Link className="button button--primary" href="/sign-up">Crear cuenta</Link>
        </nav>
      </header>
      <section aria-labelledby="title" className="hero">
        <p className="eyebrow">Tu negocio, en línea</p>
        <h1 id="title">Una forma simple de vender por internet.</h1>
        <p className="hero-copy">
          Creá tu tienda, organizá tus productos y gestioná tus ventas desde
          cualquier dispositivo.
        </p>
        <div className="hero-actions">
          <Link className="button button--primary" href="/sign-up">Empezar gratis</Link>
          <Link className="button button--secondary" href="/sign-in">Ya tengo una cuenta</Link>
        </div>
        <p className="status">Plataforma en desarrollo · acceso anticipado</p>
      </section>
    </main>
  );
}
