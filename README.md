# Life-Manager

Aplicación full-stack para finanzas personales: gastos e ingresos, tarjetas de débito y crédito, categorías con presupuesto, servicios por pagar y reportes mensuales. En Android registra sola los pagos leyendo las notificaciones de Google Pay y de las apps del banco.

## Estructura

| Carpeta | Contenido |
|---|---|
| `frontend/` | App móvil en React Native + Expo (Expo Router). |
| `backend/` | API serverless en AWS (SST v4, Lambda + API Gateway, Hono) con PostgreSQL en Supabase. |
| `.agents/agents/` | Definiciones de los subagentes de desarrollo. |

Documentación:
- [`AGENT_CONTEXT.md`](AGENT_CONTEXT.md): arquitectura, endpoints, modelo de datos y diseño.
- [`AGENTS.MD`](AGENTS.MD): protocolo y límites de los agentes.
- [`frontend/AGENTS.md`](frontend/AGENTS.md): notas de versión de Expo para agentes.

## Requisitos

- [Node.js](https://nodejs.org/)
- [AWS CLI](https://aws.amazon.com/cli/) configurado (backend)
- Android Studio o un dispositivo Android (frontend)

## Backend

```bash
cd backend
npm install
# Secretos de SST (una vez por stage)
npx sst secret set DATABASE_URL "postgresql://..."
npx sst secret set JWT_SECRET "..."
# Cuenta de Gmail que envía los códigos de recuperación de contraseña
# (SMTP_PASSWORD es una contraseña de aplicación, no la de la cuenta)
npx sst secret set SMTP_USER tu_cuenta@gmail.com
npx sst secret set SMTP_PASSWORD
# Desarrollo
npx sst dev
```

Las migraciones manuales están en `backend/migrations/` y se ejecutan en el SQL Editor de Supabase, en orden. La `002_mejoras.sql` va después de la 001 y antes de desplegar este backend; se puede ejecutar más de una vez.

### Pruebas

`npm test` necesita una base PostgreSQL local, vacía y con SSL. Nunca apuntes a la de Supabase: las pruebas crean tablas y usuarios.

```bash
TEST_DATABASE_URL=postgresql://postgres@localhost:5432/lm_test npm test
```

## Frontend

```bash
cd frontend
npm install --legacy-peer-deps
npx expo start          # servidor de desarrollo
npx expo run:android    # build nativa (necesaria para leer notificaciones)
npm test                # lectura de avisos, recordatorios, limpieza y CSV
```

## Ramas

- `dev`: desarrollo, tema oscuro neón.
- `main`: versión estable.
- `ml-version`: la misma app con estética My Melody.
