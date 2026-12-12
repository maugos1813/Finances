# Finanzas

App web (instalable en el celular) para administrar tu estipendio mensual:
ingresos con **diezmo automático por ingreso**, casilla de pagado con **foto del comprobante**,
gastos, y un número claro de **Disponible para gastar**. Inicio con correo y contraseña,
y después con **Face ID / huella** (passkeys / WebAuthn).

## Stack

| Parte | Tecnología |
|---|---|
| Monorepo | pnpm workspaces (`apps/api`, `apps/web`) |
| API REST (CRUD) | Node.js 22 + Express 5 + TypeScript |
| Base de datos | PostgreSQL en Neon + Prisma 7 |
| Comprobantes | Cloudflare R2 (API S3) |
| Frontend | Vite + React 19 + Tailwind 4 + Axios |
| Face ID / huella | WebAuthn con SimpleWebAuthn |
| Hosting | Render (un solo servicio sirve API y frontend) |

## Correr en local

Necesitas Node 22+, pnpm y un PostgreSQL (local, Docker o uno gratis de Neon).

```bash
pnpm install
cp apps/api/.env.example apps/api/.env   # edita DATABASE_URL y JWT_SECRET
pnpm db:migrate                           # crea las tablas
pnpm dev                                  # API en :3000 y web en http://localhost:5173
```

Sin variables `R2_*`, los comprobantes se guardan en `apps/api/uploads/` (solo para desarrollo).

## API

Todas las rutas (salvo auth) requieren sesión (cookie httpOnly). Montos = enteros en la unidad mínima de la moneda.

| Método | Ruta | Qué hace |
|---|---|---|
| POST | `/api/auth/register` · `/login` · `/logout` | Cuenta y sesión |
| GET / PATCH | `/api/auth/me` | Perfil, moneda y % de diezmo |
| GET | `/api/passkeys` | Dispositivos con Face ID / huella |
| POST | `/api/passkeys/register/options` · `/register/verify` | Activar Face ID / huella |
| POST | `/api/passkeys/login/options` · `/login/verify` | Entrar con Face ID / huella |
| DELETE | `/api/passkeys/:id` | Quitar dispositivo |
| GET / POST | `/api/incomes?month=AAAA-MM` | Listar / crear ingreso (crea su diezmo) |
| PATCH / DELETE | `/api/incomes/:id` | Editar (recalcula diezmo) / eliminar |
| PATCH | `/api/tithes/:id` | `{ paid: true/false }` |
| POST / GET / DELETE | `/api/tithes/:id/receipt` | Subir (multipart `file`) / ver / quitar comprobante |
| GET / POST | `/api/expenses?month=AAAA-MM` | Listar / crear gasto |
| PATCH / DELETE | `/api/expenses/:id` | Editar / eliminar gasto |
| GET | `/api/summary?month=AAAA-MM` | Disponible, diezmo, gastos por categoría, cierre, ahorro |
| GET / PUT | `/api/budgets?month=AAAA-MM` | Presupuesto por categoría (se copia al mes siguiente) |
| POST | `/api/budgets/copy-previous` | Copiar el presupuesto del mes anterior |
| GET / POST / PATCH / DELETE | `/api/recurring` | Gastos fijos (se registran solos el día indicado) |
| POST / DELETE | `/api/months/:mes/close` | Cerrar mes (`CARRY`, `SAVE`, `NONE`) / reabrir |
| GET | `/api/savings` | Ahorro total, ahorro libre, metas con progreso y movimientos |
| POST / PATCH / DELETE | `/api/savings/goals` | Metas de ahorro (al borrar una, su saldo pasa al ahorro libre) |
| POST | `/api/savings/move` | `deposit` (del mes al ahorro), `withdraw` (del ahorro al mes), `transfer` (entre metas) |
| GET | `/api/history?year=AAAA` | Resumen anual por mes, gastos por categoría y todos los diezmos |
| GET | `/api/export?year=AAAA` | Descarga CSV para Excel (`;` y decimales con coma) |
| GET | `/api/alerts?month=AAAA-MM` | Avisos: diezmo pendiente, presupuesto al 80 %, cierre de mes, gastos fijos próximos |

## Reglas del diezmo

- Cada ingreso genera **su propio** diezmo (por defecto 10%, configurable en Ajustes).
- Si registras más dinero en el mes, se separa el 10% **solo de ese ingreso nuevo**.
- Si editas un ingreso cuyo diezmo ya pagaste, lo pagado no se toca: la diferencia queda como **ajuste** (o como **saldo a favor** si bajó).
- Cambiar el % solo afecta ingresos nuevos.
- Disponible = ingresos − diezmo separado (pagado o no) − gastos.

## Etapa 2: presupuesto, gastos fijos, cierre y alertas

- **Presupuesto:** a cada categoría le asignas un monto. "Por asignar" = ingresos − diezmo − presupuestado; la meta es dejarlo en 0. Se copia solo al mes siguiente.
- **Gastos fijos:** arriendo, suscripciones… se registran solos el día indicado (1–28). Si borras uno generado, no se vuelve a crear ese mes.
- **Cierre de mes:** pasas el sobrante al mes siguiente (sin diezmo: ya se separó), lo envías a ahorro, o solo cierras. Un mes cerrado queda en solo lectura (los diezmos se pueden seguir marcando). Se puede reabrir.
- **Alertas** en Inicio: diezmo pendiente hace más de 7 días, categoría al 80 % o excedida, gastaste más de lo disponible, mes anterior sin cerrar y gastos fijos de los próximos 3 días.

## Etapa 3: metas de ahorro, historial anual y exportar

- **Ahorro y metas** (Más → Ahorro y metas): crea metas con monto y fecha límite opcional; la app te dice cuánto aportar por mes. Aportar desde el mes descuenta del Disponible; retirar lo devuelve. El sobrante de un cierre llega al "ahorro libre" y lo puedes mover a una meta.
- **Historial anual** (Más → Historial anual): ingresos, diezmo, gastos y saldo mes a mes; gastos del año por categoría; todos los diezmos del año con su estado y comprobante.
- **Exportar:** botón "Excel (CSV)" (todos los movimientos del año) y "PDF / Imprimir" (el historial en formato claro, listo para guardar como PDF).

## Desplegar

### 1. Cloudflare R2
1. Cloudflare → R2 → **Create bucket** (p. ej. `finanzas-comprobantes`). Déjalo **privado**: la app genera enlaces temporales de 5 minutos.
2. R2 → **Manage API tokens** → Create token con permiso **Object Read & Write** solo para ese bucket.
3. Guarda: Account ID, Access Key ID, Secret Access Key y el nombre del bucket.

### 2. Render
1. Sube este proyecto a GitHub.
2. Render → **New → Blueprint** → elige el repo (usa `render.yaml`).
3. Completa las 4 variables `R2_*` cuando Render las pida. La URL de la app (`APP_ORIGIN`, `RP_ID`) se detecta sola.
4. Las migraciones se aplican solas al arrancar (`prisma migrate deploy`).
5. Sin R2 configurado la app funciona, pero no acepta comprobantes (en Render el disco se borra en cada deploy).

> Face ID / huella queda ligado al dominio. Si después usas un dominio propio, define `APP_ORIGIN` y `RP_ID` y vuelve a activar Face ID en cada dispositivo.

### 3. En el iPhone / Android
Abre la URL → Compartir → **Agregar a pantalla de inicio**. Se abre como app, sin barra del navegador.

## Base de datos en Neon

Producción usa un PostgreSQL gratis de Neon (región Frankfurt). En Render, `DATABASE_URL` tiene
la cadena de conexión **directa** de Neon (con "Connection pooling" desactivado), y las migraciones
corren solas en cada build.

Para copiar los datos de una base a otra (por ejemplo, para mudarse de proveedor):

```bash
cd apps/api && node scripts/copiar-base.mjs
```

Pide las dos URLs sin mostrarlas, crea las tablas en el destino, copia todo y compara los conteos.
No toca la base de origen y no copia nada si el destino ya tiene datos.

## App de iPhone (Capacitor)

La misma interfaz web, empaquetada como app nativa en `apps/web/ios` (Capacitor 9, Swift Package Manager).

- **Sesión:** la app no usa cookies; la API le entrega un token (encabezado `X-App: ios`) que viaja como `Authorization: Bearer` y se guarda en el llavero.
- **Face ID:** `POST /api/auth/devices` crea un token por iPhone; se guarda en el llavero protegido por Face ID y con él `POST /api/auth/devices/login` da una sesión nueva. Se desactiva en Más.
- **Comprobantes:** se abren en el navegador del sistema; el CSV del año se comparte con el menú Compartir.
- **Eliminar cuenta:** Más → Eliminar mi cuenta (`DELETE /api/auth/me`), obligatorio para el App Store.
- **Política de privacidad:** `/privacidad` (URL pública para App Store Connect).

Compilar (Capacitor CLI necesita **Node 24**):

```bash
cd apps/web && pnpm build:ios   # build web apuntando a Render + cap sync
pnpm ios                        # abre Xcode
```

Para probar contra la API local desde un iPhone en la misma Wi-Fi:
`VITE_API_URL=http://<nombre-de-tu-mac>.local:3000 pnpm exec vite build --mode ios && pnpm exec cap sync ios`.
La versión publicada no permite red local: para esa prueba agrega temporalmente en
`ios/App/App/Info.plist` `NSAppTransportSecurity > NSAllowsLocalNetworking = YES` y
`NSLocalNetworkUsageDescription`, y no los subas.

Ficha de la App Store, privacidad y pasos de envío: [docs/app-store.md](docs/app-store.md).

## Diezmo como gasto fijo

Desde la app de iPhone el diezmo **ya no se separa solo**. Se registra como **gasto fijo** con la categoría
"Diezmo" (Presupuesto → Gastos fijos → "Agregar mi diezmo"):

- Cada mes se crea solo, **sin pagar**; lo marcas como pagado y le adjuntas el comprobante en Gastos.
- Cualquier gasto fijo tiene casilla de pagado y comprobante (`PATCH /api/expenses/:id/paid`, `POST|GET|DELETE /api/expenses/:id/receipt`).
- Alerta "Diezmo sin pagar" / "Gastos fijos sin pagar" a los 3 días de vencido.
- Los diezmos que se separaron solos antes del cambio se conservan (con su comprobante) y los no pagados se pueden quitar en Ingresos (`DELETE /api/tithes/:id`).
- Inicio, Historial anual y el Excel suman ambos.
