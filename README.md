# Ecommerce

Plataforma multitienda para negocios en Argentina, desarrollada con Next.js,
TypeScript y PostgreSQL. La experiencia está pensada para computadoras y
celulares.

## Alcance del producto

Cada comercio tendrá datos y administración independientes, venderá productos
físicos y podrá configurar retiro o envío. Los pagos se procesarán en la cuenta
de Mercado Pago de cada comercio. El uso será gratuito inicialmente.

La facturación electrónica y la plataforma de alojamiento todavía deben
definirse. Este repositorio está en desarrollo; no desplegar en producción antes
de configurar los servicios externos, completar los flujos comerciales y
validar las pruebas de lanzamiento.

## Estado

- **Cuentas:** registro, inicio/cierre de sesión, verificación de correo y
  recuperación de contraseña.
- **Tiendas:** alta con enlace único, datos de contacto y configuración de
  retiro/envío. Solo el dueño puede cambiar la configuración de su tienda.
- **Catálogo:** productos físicos con precio, stock, publicación y fotos
  validadas en almacenamiento S3-compatible.
- **Vidriera pública:** disponible en `/s/<enlace-de-tienda>` cuando el dueño la
  publica desde la configuración.
- **Pedidos y pagos:** carrito, reserva de stock, retiro/envío y Checkout Pro de
  Mercado Pago con conexión OAuth independiente por tienda.
- **Producción:** requiere credenciales y configuración de correo, Mercado Pago,
  base de datos, alojamiento, dominio, monitoreo y copias de seguridad.

La autenticación usa Better Auth con PostgreSQL. Las contraseñas las gestiona
Better Auth; `users.password_hash` se conserva por compatibilidad con el esquema
inicial y no contiene la contraseña actual de las nuevas cuentas.

## Requisitos

- Node.js 24
- npm
- PostgreSQL 17
- Un servidor SMTP para enviar verificación y recuperación de cuenta
- Almacenamiento S3-compatible para cargar fotos de productos

## Desarrollo local

```powershell
npm ci
Copy-Item .env.example .env.local
```

Configurar `DATABASE_URL`, `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET` y los valores
SMTP y S3 en `.env.local`. `S3_ENDPOINT` puede quedar vacío para AWS S3; con
otros proveedores se configura el endpoint compatible. El bucket debe permitir
lectura pública o estar detrás de un CDN indicado en `S3_PUBLIC_BASE_URL`.
Las cargas se realizan desde el servidor y aceptan JPEG, PNG y WebP de hasta
4 MB. Generar un secreto local aleatorio de al menos 32 caracteres, por
ejemplo:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

No usar el secreto de CI en ningún entorno real. Luego:

```powershell
npm run db:migrate
npm run dev
```

Abrir [http://localhost:3000](http://localhost:3000). Para probar registro y
recuperación, el servidor SMTP debe aceptar las credenciales configuradas.

## Comprobaciones

```powershell
npm run lint
npm run build
npm run test:unit
npm run test:db
```

Las pruebas de base de datos necesitan una base de pruebas dedicada con todas
las migraciones aplicadas. No usar una base de producción para ejecutarlas.

## Mercado Pago

Crear una aplicación de Mercado Pago y configurar `MERCADOPAGO_CLIENT_ID`,
`MERCADOPAGO_CLIENT_SECRET` y el URI de retorno registrado en la aplicación.
`MERCADOPAGO_REDIRECT_URI` debe apuntar a
`/api/mercado-pago/oauth/callback`. Generar una clave distinta para
`PAYMENT_TOKEN_ENCRYPTION_KEY` con al menos 32 bytes aleatorios; los tokens
OAuth de los vendedores se cifran antes de guardarse en PostgreSQL.
Generar la clave con
`node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
Desconectar una cuenta impide nuevos pedidos, pero conserva los tokens cifrados
para poder verificar notificaciones de pagos pendientes o demoradas.
Una vez que la tienda registra pedidos, debe reconectarse a la misma cuenta de
Mercado Pago; para cambiar de titular se debe crear otra tienda.
Configurar `MERCADOPAGO_WEBHOOK_SECRET` con la clave de firma de webhooks y
registrar `/api/mercado-pago/webhook` en HTTPS. En producción, definir
`MERCADOPAGO_SANDBOX=false`; en pruebas locales puede usarse el checkout sandbox.

Las reservas pendientes vencen a las dos horas. Configurar un programador externo
para invocar `POST /api/jobs/expire-orders` periódicamente con
`Authorization: Bearer <CRON_SECRET>`. Revisar pedidos con estado de revisión
manual antes de procesarlos. La plataforma no sustituye conciliación de pagos,
políticas de devolución ni facturación electrónica.

## Seguridad y configuración

- No guardar credenciales reales en el repositorio. `.env.example` contiene
  campos vacíos y los archivos `.env*` están ignorados por Git.
- Usar HTTPS y secretos distintos por entorno al desplegar.
- Mantener las migraciones versionadas y ejecutarlas antes de servir tráfico.
- Configurar límites de uso, monitoreo, alertas y un proceso probado de copia y
  restauración de la base antes del lanzamiento.
