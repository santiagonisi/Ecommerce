# Ecommerce

Plataforma multitienda para negocios en Argentina, desarrollada con Next.js y
TypeScript. La interfaz está pensada para computadoras y celulares.

## Estado

Esta es la base inicial del proyecto. Todavía no permite registrar comercios,
publicar productos, realizar compras ni cobrar pagos; no está lista para uso en
producción.

La base de datos ya define usuarios, tiendas y sus miembros. La creación de una
tienda y su asociación con el dueño son atómicas; todavía falta implementar el
registro, la verificación de correo y la autorización de las operaciones.

El alcance acordado incluye tiendas independientes con datos aislados, productos
físicos, retiro o envío configurado por cada comercio y pagos con Mercado Pago
en la cuenta de cada negocio. El uso será gratuito inicialmente. PostgreSQL será
la base de datos. La facturación electrónica aún está pendiente de definición.

## Desarrollo local

Requisitos: Node.js 24, npm y PostgreSQL 17.

```bash
npm ci
cp .env.example .env.local
# Editar DATABASE_URL con los datos de una base de desarrollo.
npm run db:migrate
npm run dev
```

Abrir [http://localhost:3000](http://localhost:3000).

Para comprobar el proyecto:

```bash
npm run lint
npm run build
npm run test:db
```

Las pruebas de base de datos requieren una base de pruebas dedicada con las
migraciones aplicadas. No usar una base de producción para ejecutarlas.

No guardar credenciales reales en el repositorio. `.env.example` contiene solo
un ejemplo local; los demás archivos `.env*` están ignorados por Git.
