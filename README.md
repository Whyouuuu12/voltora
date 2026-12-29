# Voltora

Electronics e-commerce platform built with Next.js (App Router, TypeScript), PostgreSQL + Prisma, Tailwind CSS, Zod and Midtrans. It ships a customer storefront, a customer account area and a role-based admin dashboard with inventory reservations, order fulfillment, refunds, notifications, reports and an audit log.

## Stack

- Next.js 15.5 (App Router, Server Components, Server Actions), React 19, TypeScript 5.9
- PostgreSQL 16 via Prisma 6
- Tailwind CSS v4 with CSS design tokens (light theme only)
- Zod 4 for input validation, `@node-rs/argon2` for password hashing, `otpauth` + AES-256-GCM for staff TOTP 2FA
- Midtrans Snap (or a development-only mock gateway), Nodemailer for SMTP, Recharts for dashboard charts, Vitest for unit tests

## Getting started

```bash
# 1. Start PostgreSQL (Docker)
docker compose up -d

# 2. Configure environment
cp .env.example .env
#    - Set AUTH_SECRET and CRON_SECRET to long random strings
#    - Keep PAYMENT_PROVIDER=mock for local development, or configure Midtrans (below)

# 3. Install dependencies, apply migrations and seed
npm install
npm run setup        # prisma migrate deploy + tsx prisma/seed.ts

# 4. Run
npm run dev          # http://localhost:3000
```

`npm run db:reset` wipes the database, re-applies every migration and re-seeds. The seed is idempotent and takes a few seconds.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `NEXT_PUBLIC_SITE_URL` | yes | Canonical URL used for metadata, sitemap, Midtrans callbacks and email links |
| `AUTH_SECRET` | yes | 32+ byte secret. Signs the pending-2FA cookie and encrypts TOTP secrets at rest |
| `PAYMENT_PROVIDER` | yes | `midtrans` or `mock`. `mock` is refused when `NODE_ENV=production` |
| `MIDTRANS_SERVER_KEY` | for Midtrans | Server key, used for Snap, status re-checks, refunds and webhook signature verification |
| `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY` | for Midtrans | Client key passed to Midtrans Snap |
| `MIDTRANS_IS_PRODUCTION` | no | `true` switches to production Midtrans endpoints |
| `PAYMENT_EXPIRY_MINUTES` | no | Overrides the payment window saved in Admin -> Settings (5-1440 minutes) |
| `CLOUDINARY_*` | no | When set, product image uploads go to Cloudinary; otherwise uploads fall back to `public/uploads` (development only, not durable on serverless hosts) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | no | Outgoing email. When absent, messages are logged to the server console |
| `CRON_SECRET` | yes in production | Bearer token required by `/api/cron/expire-orders` |

## Seed accounts

All seeded passwords are documented here for local evaluation only. Change them before deploying anywhere real.

Staff (`VoltoraStaff#2026`):

| Email | Role | TOTP secret |
| --- | --- | --- |
| `superadmin@voltora.example` | SUPER_ADMIN | `JBSWY3DPEHPK3PXP` |
| `admin@voltora.example` | ADMIN | `KRSXG5CTMVRXEZLU` |
| `warehouse@voltora.example` | WAREHOUSE_STAFF | `MFRGGZDFMZTWQ2LK` |
| `cs@voltora.example` | CUSTOMER_SERVICE | `NBSWY3DPFQQHO33S` |

Customers: `budi@example.com`, `siti@example.com`, `andi@example.com`, `dewi@example.com`, `rizky@example.com` with password `Customer#2026`.

Staff sign in with email + password, then with a 6-digit TOTP code. To enrol a TOTP app for the first time, open `/account/security?setup2fa=1` after the password step, or reuse the seeded secrets above. To generate a code from a seeded secret:

```bash
npm run totp -- superadmin@voltora.example
```

Seed data also includes 10 categories, 19 brands, 30 products with SVG illustrations, coupons (`HEMAT10`, `TECH50`, `FLASH15`, `EXPIRED5`), three shipping methods (REGULAR, EXPRESS, SAMEDAY) and sample orders in different states so the admin dashboard and reports are populated immediately.

## Payments

### Mock mode (local development)

With `PAYMENT_PROVIDER=mock`, checkout creates a persisted order and redirects to `/checkout/simulate/[orderId]`, which can simulate `settle`, `deny`, `expire` and `cancel`. Each result runs the same internal payment application code as the webhook. Mock mode never moves money and is refused in production.

### Midtrans

1. Set `PAYMENT_PROVIDER=midtrans`, `MIDTRANS_SERVER_KEY`, `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY` and `MIDTRANS_IS_PRODUCTION`.
2. In the Midtrans dashboard set the Payment Notification URL to `{NEXT_PUBLIC_SITE_URL}/api/payments/midtrans`.
3. Webhooks are verified by SHA-512 signature, deduplicated with a unique `webhook_events` key, re-checked against Midtrans' status API and compared against the order total before any state changes.

### Expiring unpaid orders

`POST /api/cron/expire-orders` with `Authorization: Bearer $CRON_SECRET` cancels `PENDING_PAYMENT` orders past their payment window, expires the payment and releases reserved stock. Locally: `curl -X POST -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/expire-orders`. `vercel.json` schedules it every 5 minutes on Vercel, which sends the `CRON_SECRET` as a bearer token.

## Access control

Permissions are stored in the database (`roles`, `role_permissions`) and loaded on every request.

| Role | Capabilities |
| --- | --- |
| `SUPER_ADMIN` | Everything, including settings and staff management |
| `ADMIN` | Everything except `settings.manage` and `users.manage` |
| `WAREHOUSE_STAFF` | Dashboard, products view, inventory view/manage, orders view/pack/ship, reports |
| `CUSTOMER_SERVICE` | Dashboard, products view, orders view/cancel, customers view, review moderation |

Staff accounts must complete TOTP 2FA before any `/admin` page resolves. Changing a staff member's role or suspending them revokes their sessions immediately.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` / `npm start` | Production build and serve |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest unit tests (pricing, coupons, order state machine, RBAC, payment status mapping, Midtrans signatures, formatting helpers) |
| `npm run setup` | Apply migrations and seed |
| `npm run db:migrate` / `db:deploy` / `db:seed` / `db:reset` / `db:studio` | Prisma workflows |
| `npm run totp -- <staff-email>` | Print the current TOTP code for a seeded staff member |
| `npm run art` | Regenerate the sample product illustrations in `public/products` |

## Project structure

```
prisma/            schema.prisma, SQL migrations, seed.ts, sample catalog data
scripts/           TOTP helper, SVG product illustration generator
src/app/           routes: (shop) storefront + account, (auth), admin, api
src/app/actions/   server actions grouped by domain (auth, cart, checkout, account, admin/*)
src/components/    ui primitives, shop components, admin components
src/lib/           domain logic (pricing, inventory/order service, payments, auth, RBAC, reporting, settings, ...)
tests/             Vitest suites
public/products/   seeded product illustrations
```

See `DESIGN.md` for the architecture, data model, state machines and design system.

## Deployment notes

- Apply migrations with `npm run db:deploy` and seed only if you want demo data.
- Configure real Midtrans credentials, SMTP and Cloudinary; local `public/uploads` is not durable on serverless platforms.
- `vercel.json` pins the region to `sin1` and registers the expiry cron. On other hosts, schedule `POST /api/cron/expire-orders` yourself.
- Serve over HTTPS in production; HSTS is enabled when `NODE_ENV=production`.
