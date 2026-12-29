# Money_app — Agent Context & Master Guide

Context reference for agents, subagents and developers working in the **Money_app** (Life-Manager) repository. The multi-agent protocol lives in `AGENTS.MD`.

---

## 1. Project Overview

**Money_app** is a full-stack personal finance app: expenses and income, debit and credit cards (cut-off and payment days), categories with optional monthly budgets, recurring services/bills to pay, and monthly reports.

### Key Differentiating Feature: automatic capture
The Android app listens to payment notifications (Google Pay / banking apps) through `react-native-android-notification-listener`, parses the amount and merchant (`frontend/src/services/notiProcesor.ts`), deduplicates them (`notiDeduplicator.ts`) and posts them to the backend. Requests that fail offline are queued and retried (`offlineQueue.ts`). Automatic transactions are stored with `is_auto = true` and an `origin` such as `automático_google_pay`; manual ones use `origin = manual`.

---

## 2. Technology Stack & Infrastructure

### Backend (`/backend`)
* **Orchestration**: SST v4. A single Lambda (`src/index.handler`) behind API Gateway V2 (`$default` route).
* **HTTP framework**: Hono (`backend/src/index.ts` mounts the routers in `backend/src/routes/`).
* **Language**: Node.js / TypeScript.
* **Database**: PostgreSQL on Supabase via the native `pg` client (`backend/src/db.ts`).
* **Auth**: short-lived JWT access token (15 min, carries `token_version`) plus a rotating refresh token (90 days, stored hashed in `refresh_tokens`, reuse revokes the whole family). Passwords hashed with `bcryptjs`.
* **Email**: Gmail SMTP via `backend/src/mailer.ts` for password recovery codes.
* **SST Secrets**: `DATABASE_URL`, `JWT_SECRET`, `SMTP_USER`, `SMTP_PASSWORD`.

### Frontend (`/frontend`)
* **Platform**: Android (React Native + Expo, Expo Router with file-based routes in `frontend/src/app`). Read `frontend/AGENTS.md` before writing code.
* **Networking**: `axios` client in `frontend/src/services/api.ts` (attaches the access token and refreshes it on 401).
* **Session storage**: `expo-secure-store` / AsyncStorage (`frontend/src/services/storage.ts`), auth state in `frontend/src/context/AuthContext.tsx`.
* **Design tokens**: `frontend/src/constants/theme.ts` (`ThemeTokens`, `Radii`). Use the tokens instead of hard-coded colors.

---

## 3. Directory Layout

```text
Money_app/
├── .agents/agents/             # Subagent definitions (backend-dev, frontend-dev, contract-reviewer, compilador)
├── backend/
│   ├── sst.config.ts           # Secrets, API Gateway and Lambda
│   ├── migrations/             # Manual SQL migrations (run in the Supabase SQL editor)
│   └── src/
│       ├── index.ts            # Hono app, route mounting, /health and /summary
│       ├── db.ts               # pg pool, table discovery and idempotent schema setup
│       ├── sessions.ts         # Refresh token issue / rotation / revocation
│       ├── mailer.ts           # SMTP mail sending
│       ├── middleware/auth.ts  # JWT access token sign / verify
│       ├── routes/             # user, passwordReset, transactions, cards, categories, services
│       └── types/              # DTOs
├── frontend/
│   ├── AGENTS.md               # Expo version notes for agents
│   ├── index.js                # Entry point + headless notification listener
│   └── src/
│       ├── app/                # Screens: (auth), (tabs), profile, permissions
│       ├── components/
│       ├── constants/theme.ts  # Design tokens
│       ├── context/            # AuthContext
│       ├── services/           # api, storage, notiProcesor, notiDeduplicator, offlineQueue
│       └── types/
├── AGENTS.MD                   # Multi-agent protocol & boundaries
├── AGENT_CONTEXT.md            # This file
└── README.md                   # Project intro and setup
```

---

## 4. Backend Endpoints

All routes are served by the Hono app in `backend/src/index.ts`. Plural aliases (`/transaction`, `/cards`, `/categories`, `/services`) point to the same routers. Everything except register, login, refresh, forgot/reset password and `/health` requires `Authorization: Bearer <accessToken>`. Update and delete routes accept the id as `/:id` or in the body.

### Users & sessions (`/user`)
* `POST /user` — Register.
* `POST /user/login` — Returns access token + refresh token.
* `POST /user/refresh` — Rotates the refresh token and returns a new pair.
* `POST /user/logout` — Revokes the refresh token.
* `POST /user/forgot-password` — Emails a 6-digit code (`{ email }`). Same response whether or not the account exists.
* `POST /user/reset-password` — `{ email, code, password }`. Bumps `users.token_version`, closing every open session.
* `GET /user` (also `/user/me`, `/user/profile`) — Current profile.
* `PUT /user` — Update profile / change password (also revokes other sessions).
* `DELETE /user` — Delete account.

### Transactions (`/transactions`)
* `GET /transactions` — List with filters (date range, type, category).
* `GET /transactions/summary` — Monthly summary (also `GET /summary`).
* `GET /transactions/:id`
* `POST /transactions` — Manual transaction.
* `POST /transactions/auto` — Automatic transaction from a parsed notification (deduplicated).
* `POST /transactions/google-pay` — Google Pay transaction matched by card last 4 digits (deduplicated).
* `PUT /transactions/:id`, `DELETE /transactions/:id`

### Cards (`/card`)
* `GET /card`, `GET /card/:id`, `GET /card/by_l4` (match by last 4 digits)
* `POST /card`, `PUT /card/:id`, `DELETE /card/:id`

### Categories (`/category`)
* `GET /category`, `POST /category`, `PUT /category/:id`, `DELETE /category/:id`

### Services / bills (`/service`)
* `GET /service`, `GET /service/:id`, `POST /service`
* `PUT /service/:id/pay` — Mark as paid (registers the expense).
* `PUT /service/:id`, `DELETE /service/:id`

---

## 5. Data Model

The live schema is defined in code: `backend/src/db.ts` creates/extends tables idempotently on cold start, and `backend/migrations/` holds manual migrations. `db.ts` resolves the actual table names (e.g. `"Card"` / `card` / `cards`), so do not hard-code them.

* **users** — `id` uuid, `name`, `email` (unique), `password` (bcrypt hash), `token_version` int.
* **refresh_tokens** — `id`, `user_id`, `family_id`, `token_hash` (unique), `expires_at`, `revoked_at`, `replaced_by`, `created_at`.
* **password_resets** — `user_id` (PK), `code_hash`, `expires_at`, `attempts`, `sent_at`, `sent_count`, `window_start`.
* **Card** — `id`, `user_id`, `alias`, `banco`, `type` (`debito` | `credito`), `last_4`, `color`, `linked_google` bool, `cut_day`, `pay_day`.
* **Category** — `id`, `user_id`, `name`, `type` (`gasto` | `ingreso`), `color`, `icon`, `budget` (monthly, optional).
* **Transaction** — `id`, `user_id`, `category_id`, `card_id`, `type` (`gasto` | `ingreso`), `amount`, `date`, `title`, `note`, `origin` (`manual` | `automático_...`), `is_auto` bool.
* **Service** — `id`, `user_id`, `category_id`, `name`, `amount`, `due_date`, `state` (`pendiente` | `pagado` | `vencido`), `pay_day`.

Deleting a category or card keeps its transactions/services with a null reference (`ON DELETE SET NULL`); deleting a user cascades to their data.

API JSON uses `camelCase` (e.g. `last4`, `linkedGoogle`, `cutDay`, `categoryId`); the mapping lives in each router. Frontend types are in `frontend/src/types/index.ts`.

---

## 6. Design System

Tokens live in `frontend/src/constants/theme.ts` (`ThemeTokens`, `Radii`, `Fonts`). On `dev` / `main` the theme is a dark neon palette (background `#0D0B1A`, brand `#7C3AED`, income `#39FFC4`, expense `#FF5C7A`). This `ml-version` branch keeps the same app with a light My Melody palette (pink `#E75A94`, white background); `frontend/src/constants/theme.ts` holds those tokens and `docs/mymelody-design-system.md` describes the full design system.

---

## 7. Multi-Agent Development Workflow & Rules

All agent operations follow `AGENTS.MD`:

### Agent Roles and Scopes
1. **`@backend-dev`** — writes `backend/**`; never `frontend/**`. AWS Lambda handlers, SST config, PostgreSQL queries and API contracts.
2. **`@frontend-dev`** — writes `frontend/**`; never backend source, migrations or SST config. UI, state and API consumption.
3. **`@contract-reviewer`** — read-only. Audits DTOs, endpoint signatures, casing and nullability.
4. **`@compilador`** — builds and packaging; delegates source errors to the other agents.

### Development Lifecycle
1. **Backend & Contract**: `@backend-dev` creates/updates endpoints, schema and DTOs using `camelCase` keys.
2. **Client Integration**: `@frontend-dev` updates the UI to match the API responses.
3. **Contract Audit**: `@contract-reviewer` validates parity between backend responses and frontend consumption.

### Critical Safety Guardrails
* **No Autonomous Cloud Deployments**: Never run `sst deploy`, `npx sst deploy` or `sst remove` without explicit user confirmation.
* **No Destructive Database Commands**: Never run `DROP`, `TRUNCATE` or data-loss scripts without explicit user review and approval.
* **Environment Protection**: Never view, read or edit `.env` files.
* **Style Guidelines**: Do not use emojis in code, comments or agent responses.
