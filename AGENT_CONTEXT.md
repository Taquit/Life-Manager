# Life-Manager — Agent Context & Master Guide

Context reference for agents, subagents and developers working in the **Life-Manager** repository. The multi-agent protocol lives in `AGENTS.MD`.

---

## 1. Project Overview

**Life-Manager** is a full-stack personal finance app: expenses and income, debit and credit cards (cut-off and payment days), categories with optional monthly budgets, recurring services/bills to pay, and monthly reports.

### Key Differentiating Feature: automatic capture
The Android app listens to payment notifications through `react-native-android-notification-listener` (`frontend/index.js`). Only the exact packages in `notiParser.ts` are accepted; a title that merely mentions a bank is not enough.

* `notiParser.ts` (pure, tested) decides what a notification is. **A transaction is created only when the text says an operation already happened.** An amount is not enough: promotions have one too. Promotions and doubtful texts go to `reviewNotices.ts` (kept on the phone, screen `review-notices`), never to the backend on their own.
* `notiDeduplicator.ts` drops repeats. The 2-minute same amount & type window (client and server) is a product decision: do not change it.
* `offlineQueue.ts` sends one by one and keeps what could not be sent. The local notice says "registrado" only after the server confirms.
* Automatic transactions have `is_auto = true`, an `origin` such as `automático_bbva` and the full notification in `original_text`. Editing one never makes it manual.
* `cleanupPlan.ts` proposes fixes for automatics saved before `original_text` existed; the user confirms each one (screen `cleanup`).

### Business rules worth knowing
* `pago_tarjeta` is neither income nor expense: purchases were already counted one by one.
* A service is paid per period (`service_payments`); its state is computed, `"Service".state` is legacy. `frequency_months` goes from 1 to 12.
* Credit card debt (`backend/src/lib/cardStatements.ts`) needs a starting point: the opening balance or a statement figure. Without one, `statement` is null.
* Budget alerts fire once per category, month and threshold (80 and 100 %).
* Dates are grouped in the phone's time zone, sent as `X-Timezone`.
* Reminders (`reminderPlan.ts` pure, `reminders.ts`) are local notifications rebuilt on open and after each change. They never show amounts.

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
Life-Manager/
├── .agents/agents/             # Subagent definitions (backend-dev, frontend-dev, contract-reviewer, compilador)
├── backend/
│   ├── sst.config.ts           # Secrets, API Gateway and Lambda
│   ├── migrations/             # Manual SQL migrations (run in the Supabase SQL editor)
│   ├── test/                   # API and rule tests against a local PostgreSQL
│   └── src/
│       ├── index.ts            # Hono app, route mounting, /health and /summary
│       ├── db.ts               # pg pool, table discovery and idempotent schema setup
│       ├── sessions.ts         # Refresh token issue / rotation / revocation
│       ├── mailer.ts           # SMTP mail sending
│       ├── lib/                # Business rules: dates, service schedule, card statements, merchants, budget
│       ├── middleware/auth.ts  # JWT access token sign / verify
│       ├── routes/             # user, passwordReset, transactions, cards, categories, services
│       └── types/              # DTOs
├── frontend/
│   ├── AGENTS.md               # Expo version notes for agents
│   ├── index.js                # Entry point + headless notification listener
│   └── src/
│       ├── app/                # Screens: (auth), (tabs), profile, permissions, reminders, review-notices, cleanup
│       ├── components/
│       ├── constants/theme.ts  # Design tokens
│       ├── context/            # AuthContext
│       ├── services/           # api, storage, notification capture, reminders, CSV export
│       ├── types/
│       └── utils/              # Dates (local days), money, CSV, service texts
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
* `PUT /user` — `{ name }`, or `{ password, currentPassword }` (revokes other sessions and returns a new one). The email cannot be changed.
* `DELETE /user` — `{ password, confirm: "ELIMINAR" }`. Five wrong passwords block both for 15 minutes.

### Transactions (`/transactions`)
* `GET /transactions` — Filters `type`, `categoryId` (`none`), `cardId`, `month`, `from`/`to`, `q`, `legacyAuto`. Pages with `limit` (≤ 200) and `cursor`; returns `nextCursor` and, on the first page, `totals`.
* `GET /transactions/summary?month=` — Monthly summary (also `GET /summary`).
* `GET /transactions/compare?month=&with=` — Two months; the current one compares the same days.
* `GET /transactions/:id`
* `POST /transactions` — Manual transaction (`installments`, `sourceCardId`; the date cannot be in the future).
* `POST /transactions/auto` — Automatic transaction from a parsed notification (deduplicated).
* `POST /transactions/cleanup` — `{ items: [{ id, note, merchant, type }] }`, confirmed fixes for old automatics.
* `POST /transactions/:id/apply-category` — Uses its category for every transaction of the same merchant.
* `POST /transactions/:id/duplicate` — `{ same }`, answers "is it the same payment?".
* `PUT /transactions/:id` (returns `similarCount`), `DELETE /transactions/:id`

Creating or updating an expense may return `budgetAlert`.

### Cards (`/card`)
* `GET /card`, `GET /card/:id`, `GET /card/by_l4` (match by last 4 digits)
* `POST /card`, `PUT /card/:id`, `DELETE /card/:id`
* `PUT /card/:id/statement` — `{ amount }`, corrects the last cut with the bank's figure.

### Categories (`/category`)
* `GET /category`, `POST /category`, `PUT /category/:id`, `DELETE /category/:id`

### Services / bills (`/service`)
* `GET /service?state=`, `GET /service/:id`, `POST /service`, `PUT /service/:id`, `DELETE /service/:id`
* `GET /service/:id/matches?amount=` — Expenses already registered that could be this payment.
* `PUT /service/:id/pay` — `{ period, amount, transactionId }`. Creates the expense or links an existing one.
* `DELETE /service/:id/pay?period=` — Undo. Deletes the expense only if the app created it.
* `POST /service/:id/skip` — `{ period }`, settles it without an expense.

---

## 5. Data Model

The live schema is defined in code: `backend/src/db.ts` creates/extends tables idempotently on cold start, and `backend/migrations/` holds manual migrations. `db.ts` resolves the actual table names (e.g. `"Card"` / `card` / `cards`), so do not hard-code them.

* **users** — `id` uuid, `name`, `email` (unique), `password` (bcrypt hash), `token_version` int.
* **refresh_tokens** — `id`, `user_id`, `family_id`, `token_hash` (unique), `expires_at`, `revoked_at`, `replaced_by`, `created_at`.
* **password_resets** — `user_id` (PK), `code_hash`, `expires_at`, `attempts`, `sent_at`, `sent_count`, `window_start`.
* **Card** — `id`, `user_id`, `alias`, `banco`, `type` (`debito` | `credito`), `last_4`, `color`, `linked_google` bool, `cut_day`, `pay_day`, `needs_review`, `credit_limit`, `opening_balance`, `opening_date`.
* **Category** — `id`, `user_id`, `name`, `type` (`gasto` | `ingreso`), `color`, `icon`, `budget` (monthly, optional).
* **Transaction** — `id`, `user_id`, `category_id`, `card_id`, `type` (`gasto` | `ingreso` | `pago_tarjeta`), `amount`, `date`, `title`, `note`, `origin` (`manual` | `automático_...`), `is_auto` bool, `merchant`, `merchant_key`, `original_text`, `installments`, `source_card_id`, `possible_duplicate_of`.
* **Service** — `id`, `user_id`, `category_id`, `name`, `amount`, `due_date`, `pay_day`, `frequency_months`, `start_period`, `state` (legacy).
* **service_payments** — `service_id` + `period` (unique), `status` (`pagado` | `omitido`), `amount`, `transaction_id`, `created_transaction`.
* **merchant_categories** — Category remembered per user, `merchant_key` and `type`.
* **budget_alerts** — Alerts already sent: user, category, `period`, `threshold`.
* **card_statements** — `card_id` + `cut_date` (unique), `amount` from the bank statement.
* **password_attempts** — Wrong current-password attempts per user.

Deleting a category or card keeps its transactions/services with a null reference (`ON DELETE SET NULL`); deleting a user cascades to their data.

API JSON uses `camelCase` (e.g. `last4`, `linkedGoogle`, `cutDay`, `categoryId`); the mapping lives in each router. Frontend types are in `frontend/src/types/index.ts`.

---

## 6. Design System

Tokens live in `frontend/src/constants/theme.ts` (`ThemeTokens`, `Radii`, `Fonts`). On `dev` / `main` the theme is a dark neon palette (background `#0D0B1A`, brand `#7C3AED`, income `#39FFC4`, expense `#FF5C7A`). The `ml-version` branch keeps the same app with a light My Melody palette (pink `#E75A94`, white background).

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
