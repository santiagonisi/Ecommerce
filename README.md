# Ecommerce

Plataforma multitienda para negocios en Argentina, desarrollada con Next.js y
TypeScript. La interfaz está pensada para computadoras y celulares.

## Estado

Esta es la base inicial del proyecto. Todavía no permite registrar comercios,
publicar productos, realizar compras ni cobrar pagos; no está lista para uso en
producción.

El alcance acordado incluye tiendas independientes con datos aislados, productos
físicos, retiro o envío configurado por cada comercio y pagos con Mercado Pago
en la cuenta de cada negocio. El uso será gratuito inicialmente. PostgreSQL será
la base de datos. La facturación electrónica aún está pendiente de definición.

## Desarrollo local

Requisitos: Node.js 24 y npm.

```bash
npm ci
npm run dev
```

Abrir [http://localhost:3000](http://localhost:3000).

Para comprobar el proyecto:

```bash
npm run lint
npm run build
```

No guardar credenciales en el repositorio. Los archivos `.env*` están ignorados
por Git.
