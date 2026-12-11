# Finanzas — Etapa 1

App web (instalable en el celular) para administrar tu estipendio mensual:
ingresos con **diezmo automático por ingreso**, casilla de pagado con **foto del comprobante**,
gastos, y un número claro de **Disponible para gastar**. Inicio con correo y contraseña,
y después con **Face ID / huella** (passkeys / WebAuthn).

## Stack

| Parte | Tecnología |
|---|---|
| Monorepo | pnpm workspaces (`apps/api`, `apps/web`) |
| API REST (CRUD) | Node.js 22 + Express 5 + TypeScript |
| Base de datos | PostgreSQL + Prisma 7 |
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
| GET | `/api/summary?month=AAAA-MM` | Disponible, diezmo, gastos por categoría |

## Reglas del diezmo

- Cada ingreso genera **su propio** diezmo (por defecto 10%, configurable en Ajustes).
- Si registras más dinero en el mes, se separa el 10% **solo de ese ingreso nuevo**.
- Si editas un ingreso cuyo diezmo ya pagaste, lo pagado no se toca: la diferencia queda como **ajuste** (o como **saldo a favor** si bajó).
- Cambiar el % solo afecta ingresos nuevos.
- Disponible = ingresos − diezmo separado (pagado o no) − gastos.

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
