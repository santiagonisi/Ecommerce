# Ecommerce

Plataforma multitienda para que negocios puedan crear su tienda en línea,
publicar productos y gestionar pedidos desde un panel de administración.

## Stack

- **Aplicación web:** Next.js 16 (App Router), React 19 y TypeScript.
- **Base de datos:** PostgreSQL 17, con migraciones gestionadas por
  `node-pg-migrate`.
- **Autenticación:** Better Auth.
- **Pagos:** Mercado Pago Checkout Pro y OAuth para conectar la cuenta de cada
  comercio.
- **Servicios adicionales:** Nodemailer para correo y AWS SDK para
  almacenamiento de imágenes compatible con S3.
- **Entorno:** Node.js 24 y npm.

## Estructura del proyecto

```text
.
├── migrations/             # Migraciones de la base de datos
├── src/
│   ├── app/
│   │   ├── (auth)/         # Registro, inicio de sesión y recuperación
│   │   ├── (dashboard)/    # Panel de administración de tiendas
│   │   ├── api/            # API, webhooks y tareas programadas
│   │   └── s/              # Tiendas públicas, catálogo y compra
│   ├── db/                 # Consultas y acceso a PostgreSQL
│   └── lib/                # Autenticación e integraciones compartidas
├── .env.example            # Variables de entorno de referencia
└── package.json            # Dependencias y comandos del proyecto
```

## Módulos

- **Cuentas y autenticación:** registro, inicio y cierre de sesión, verificación
  de correo y recuperación de contraseña.
- **Tiendas:** creación y configuración de cada comercio, con una dirección
  pública propia.
- **Catálogo:** administración de productos, stock e imágenes.
- **Vidriera y compra:** páginas públicas de tienda y producto, carrito y
  checkout.
- **Pedidos y pagos:** creación de pedidos, reserva de stock e integración con
  Mercado Pago.
- **Operación:** gestión del estado de los pedidos, notificaciones por correo y
  tareas para procesar vencimientos.
- **API e integraciones:** rutas para las funciones anteriores, webhooks de
  Mercado Pago, correo y almacenamiento compatible con S3.
