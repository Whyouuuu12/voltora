# Voltora - Design Document

This document explains how Voltora is put together: the visual system, the architecture, the domain rules that the backend enforces, and the trade-offs made. It describes the code as it exists in this repository.

## 1. Product scope

Voltora sells consumer electronics (laptops, smartphones, monitors, PC components, printers, networking, audio, wearables, accessories, storage) to customers in Indonesia. Prices are in whole Indonesian rupiah (IDR). Two surfaces share one codebase:

- **Storefront** - home, catalog with filters/search/sorting, product detail (gallery, specs, stock, reviews, Q&A-free), cart, checkout, mock payment simulator, policies.
- **Account** - overview, profile, security (password change, TOTP 2FA, sessions), addresses, orders (list, detail with pay/cancel/confirm receipt/review/return requests), wishlist, notifications.
- **Admin** - dashboard overview, products, categories, brands, inventory + adjustments, orders + fulfillment + refunds + returns, customers, coupons, reviews moderation, reports + CSV export, settings + shipping methods, staff & roles, audit log.

## 2. Visual system

- **Brand**: "Voltora". Tone is precise and calm: navy headings, a single saturated blue for actions and links, generous white space, thin dividers instead of heavy shadows.
- **Colour tokens** (CSS variables in `src/app/globals.css`, exposed to Tailwind v4 via `@theme`): navy `#0B1F3F`, brand `#1A5FF5` (50-700 scale), ink `#0F172A`, muted `#5B6B82`, line `#DFE6EF`, surface `#F5F7FB`, success `#15803D`, danger `#B91C1C`, warning `#B45309` with matching soft backgrounds.
- **Typography**: Plus Jakarta Sans for headings (`font-heading`), Inter for body (`font-sans`), both loaded through `next/font/google` and exposed as CSS variables. Numerals in prices use the same font; `formatIDR` renders `Rp1.234.000` via `Intl.NumberFormat("id-ID")`.
- **Shape**: `rounded-control` (8px) for inputs, buttons and compact blocks; `rounded-card` (10px) for cards and panels. Pills are reserved for badges.
- **Layout**: `container-page` wrapper, 12-column-friendly CSS grid, admin uses a fixed sidebar on desktop and a drawer on mobile. Max content width keeps line lengths readable.
- **States**: every interactive control has hover, focus-visible ring (`brand-500/25`), disabled and pending states. Empty states use `EmptyState` with an icon, title, one line of explanation and a next action. Status colours are centralised in `badge.tsx` so an order status looks identical everywhere.
- **Accessibility**: semantic landmarks (`header`, `nav`, `main`, `footer`), labelled form fields, `aria-current` on active navigation, visible focus rings, status messages rendered with `role="status"` / `role="alert"`, decorative icons `aria-hidden`.
- **Imagery**: seeded product art consists of generated SVG illustrations (see `scripts/art.ts`), explicitly labelled as sample illustrations in the UI where shown large. No fabricated reviews, counts or customer photos are used in UI chrome.

## 3. Architecture

```
src/app            routes (RSC by default), route handlers, server actions
src/app/actions    "use server" modules: auth, cart, newsletter, account, checkout, admin/*
src/lib            domain + infrastructure modules (no React)
src/components/ui  primitives (button, form, card, badge, dialog, toast, action-form, ...)
src/components     shop/* and admin/* feature components
prisma             schema, SQL migrations, seed and sample data
tests              Vitest unit tests for pure domain logic
```

**Request flow.** Server Components load data through `src/lib` functions directly via Prisma. Mutations are Server Actions that validate with Zod, authorise through `authorize(permission)`, run business logic (often inside a Prisma interactive transaction) and return a typed `ActionResult` (`{ ok, message?, error?, fieldErrors? }`). No business rule depends on a client component.

**Layering rules.**

- `src/lib` never imports components. Server-only modules import `server-only`.
- Money is always an integer number of rupiah. No floats are stored or compared.
- Price, stock and coupon maths live in `pricing.ts`, `cart.ts`, `order-service.ts` and `refunds.ts`; pages only present their results.
- Pure functions (pricing, order transitions, permission maps, payment status mapping, signature verification, formatting) are kept free of I/O so they can be unit tested.

**Settings.** Store profile, tax, payment window/instructions and notification preference are stored in the `settings` table and read through `getSettings()` (cached per request). Shipping methods live in their own table. Midtrans credentials remain environment variables only.

## 4. Data model

Defined in `prisma/schema.prisma`; four migrations: `init`, `integrity_constraints`, `newsletter`, `payment_channel`.

- **Identity**: `User` (roles via `UserRole`, `Role` -> `RolePermission` -> `Permission`, `Session` for opaque logins, `AdminSession` for the audit of admin-area sessions, `Address`, `CustomerProfile`, `Wishlist`, `PasswordResetToken`).
- **Catalog**: `Category`, `Brand`, `Product` (status `DRAFT|ACTIVE|ARCHIVED`, soft delete, `price`, optional `discountPrice`, `purchasePrice` cost, JSON specs, `soldCount`, denormalised `ratingAvg`/`ratingCount`), `ProductImage`, `Inventory` (1:1 with product: `quantity` on-hand, `reserved`, `minStock`), `InventoryMovement` (ledger: `PURCHASE|SALE|ADJUSTMENT|RETURN|CORRECTION`, `quantityAfter`, reference and actor).
- **Commerce**: `Cart`/`CartItem` (guest carts keyed by a random cookie token, customer carts keyed by user; a guest cart merges into the account on sign-in; coupon attached to cart), `Coupon`/`CouponUsage` (percentage or fixed, optional cap, min purchase, active window, global and per-user limits), `Order`/`OrderItem` (immutable snapshots of name, SKU, image, unit price, cost), `Payment` (one per order: provider, status, amounts, channel, raw response), `WebhookEvent` (unique `eventKey` for exactly-once processing), `Shipment`/`ShipmentEvent` (tracking timeline), `ReturnRequest` (per order item, status `REQUESTED|APPROVED|REJECTED|REFUNDED`).
- **Engagement**: `Review` (verified purchase flag, moderation status, linked to a purchased order item - one review per order item via unique `orderItemId`), `Notification` (in-app inbox with type and link), `NewsletterSubscriber`, `AuditLog` (actor, action, entity, summary, metadata, IP, user agent), `Setting`.

Integrity constraints added in the second migration enforce non-negative money and stock, positive quantities and one inventory row per product at the database level, in addition to Zod checks.

## 5. Domain rules

### Money, tax, shipping

- Line total = effective price x quantity, where the effective price is `discountPrice` only when it is lower than `price`.
- Coupon discount is computed on the subtotal: percentage discounts are floored, capped by `maxDiscount` when set and never exceed the subtotal; fixed discounts are clamped the same way.
- Tax applies to `subtotal - discount`, using the rate configured in Admin -> Settings. Tax is disabled when the configured switch is off.
- Shipping cost is the selected active shipping method's cost. Totals are `subtotal - discount + tax + shipping`.
- The same `calculateOrderTotals` is used by checkout, order creation, refunds default amount and tests.

### Coupons

`evaluateCoupon` is the single gate used by cart display and order creation. It rejects missing/deleted, inactive, not-yet-started, expired, globally exhausted, per-user exhausted, below-minimum-purchase and zero-value coupons with a specific reason. Usage is recorded inside the order-creation transaction and the coupon's `usedCount` is incremented atomically with a guard on the usage limit, so concurrent checkouts cannot overshoot. When an unpaid order expires or is cancelled, the release transaction deletes its usage row and decrements `usedCount` (never below zero), so abandoned checkouts do not consume quota or a customer's per-user allowance.

### Inventory and reservation lifecycle

```
Order created (PENDING_PAYMENT)
  reserved += qty            (atomic UPDATE ... WHERE quantity - reserved >= qty)
  movement: RESERVATION
Payment confirmed (PAID)
  quantity -= qty, reserved -= qty   (atomic, requires both to be sufficient)
  movement: SALE, stockDeductedAt = now
  low-stock notification if quantity - reserved <= minStock
Payment expired/failed (EXPIRED/FAILED) or admin cancels unpaid
  reserved -= qty            (atomic, requires reserved >= qty)
  movement: RELEASE, stockReleasedAt = now
Refund (full or partial) from a paid state
  quantity += qty            (only if stockDeductedAt && !stockReleasedAt, once)
  movement: RETURN
```

Reservation on order creation prevents overselling during the payment window. Deduction at payment keeps on-hand stock accurate for reports while reserved stock is shown separately to warehouse staff. Every adjustment writes an `InventoryMovement` with the resulting quantity.

### Order state machine

Defined in `src/lib/order-status.ts` and enforced on every transition:

```
PENDING_PAYMENT -> PAID | CANCELLED
PAID            -> PROCESSING | REFUNDED
PROCESSING      -> PACKED | REFUNDED
PACKED          -> SHIPPED | REFUNDED
SHIPPED         -> DELIVERED | REFUNDED
DELIVERED       -> COMPLETED | REFUNDED
COMPLETED       -> REFUNDED
CANCELLED, REFUNDED  (terminal)
```

Notes:

- Only the payment webhook (or verified status check) may move `PENDING_PAYMENT -> PAID`.
- A paid order can never be cancelled; it must be refunded. Staff UI offers only transitions the current user has permission for.
- Customer cancellation is limited to `PENDING_PAYMENT`. Confirming receipt moves `SHIPPED -> DELIVERED -> COMPLETED`; return requests are accepted within 14 days of delivery.

### Payments

- `Payment.status`: `PENDING -> PAID | FAILED | EXPIRED`; paid payments may become `REFUNDED` or `PARTIAL_REFUNDED`.
- Midtrans notifications are accepted only if: body shape valid, SHA-512 signature matches, the order exists, the payment exists, the event key has not been processed, the reported amount equals the order amount, and the status re-fetched from Midtrans' status API agrees with the notification. Unknown statuses are ignored.
- All of this runs in one transaction: payment update, order transition, stock deduction, coupon accounting, notification, email outbox call and audit row. `webhook_events` makes retries harmless.
- A settlement arriving after the order expired/cancelled is recorded as a late payment (`payment = PAID`, stock is not silently modified), the customer is notified and staff receive an alert notification with a link to the order.
- Refunds call the Midtrans refund endpoint first when the provider is Midtrans; mock payments are refunded locally. The payment, order and stock are then updated in one transaction, with an audit row and a customer notification. Partial refunds leave the order refunded but record `PARTIAL_REFUNDED` and the refunded amount on the payment.

### Auth and security

- Passwords: 10+ characters, letter and number required, Argon2id (19 MiB, t=2, p=1). Password hashes never leave the database layer.
- Sessions: random opaque token stored hashed; cookie `HttpOnly`, `SameSite=Lax`, `Secure` in production. Fixed expiry, explicit logout, revoke-all and per-session listing. Suspending a customer or changing a staff role revokes sessions.
- Staff 2FA: TOTP (30s, 6 digits). TOTP secrets are encrypted with AES-256-GCM derived from `AUTH_SECRET`. After the password step staff receive a short-lived signed pending-2FA cookie; until a valid code is entered they cannot load any `/admin` route.
- Login throttling: failed-attempt counters with lockout, plus sliding-window rate limits on login (per IP and per email), 2FA verification, registration, password reset, checkout, reviews, newsletter signup, search and payment webhooks.
- CSRF: mutations are Server Actions (Next.js origin checks) and API routes are not cookie-authenticated except the read-only search endpoint. The cron endpoint requires a constant-time bearer check against `CRON_SECRET`.
- Headers (`next.config.ts`): CSP with a small allow-list for Midtrans Snap and Cloudinary, `nosniff`, frame denial, strict referrer policy, permissions policy and HSTS in production. No `poweredByHeader`.
- Uploads: product images accept only JPG/PNG/WebP/AVIF validated by magic bytes, max 5 MB each, stored through Cloudinary when configured, otherwise to `public/uploads` with random names. Image URLs must be local `/uploads` or `/products` paths, the site's own host or approved remote hosts.
- Audit trail: every privileged admin action writes an `AuditLog`; the admin audit page is filterable by text and entity.

## 6. Admin dashboard

- **Overview**: revenue, paid orders, units sold, average order value for the last 14 days compared with the previous 14 days; daily revenue and orders charts; low stock list; pending reviews; recent orders.
- **Reports**: date range in Asia/Jakarta days, KPIs, revenue and order trend, status mix, top products by revenue, top customers, category revenue, payment method mix, inventory valuation snapshot. CSV export for sales-by-day, products, customers, inventory and orders at `/api/admin/reports/export` with formula-injection neutralisation. Views require `reports.view`; inventory valuation also requires `inventory.view` where relevant.
- **Revenue definition**: orders with status in `REVENUE_ORDER_STATUSES` = `PAID, PROCESSING, PACKED, SHIPPED, DELIVERED, COMPLETED` (refunded/cancelled excluded), attributed to the Jakarta calendar day of `paidAt`. Daily buckets are computed in the application after a timezone-aware query, so results do not depend on the database server timezone.
- **Orders**: filter tabs with counts, search, detail page with items and cost, payment and webhook logs, shipments with tracking events, returns with approve/reject/refund decisions, audit history and the permitted status actions.
- **Inventory**: list sorted by availability with low-stock flags; detail page shows ledger and an adjustment form (set quantity or add/subtract, reason required, reserved stock cannot be undercut).
- **Products**: one form for create and edit with pricing, inventory, flags, dynamic specs, image URLs and file uploads; archive/restore instead of hard delete. Categories and brands are editable inline.
- **Customers**: list with order count and lifetime value, detail with addresses, recent orders, returns and suspend/reactivate.
- **Coupons**: create/edit with full rules, toggle active state, usage count.
- **Reviews**: status tabs, approve/hide with audit.
- **Settings** and **Staff & roles**: described in sections 3 and 5; super admin accounts and the signed-in user's own role/status are protected from modification.
- **Audit**: search across action, summary and actor; filter by entity; entity links to order/product/customer detail when applicable.

## 7. Notifications

Every domain event creates an in-app notification (order placed, payment received, status changes, shipped, delivered, cancelled, refunded, low stock for staff, new return request, review moderation result, account security events). Email mirrors a subset when SMTP is configured and the notification setting allows it. Email failures are logged and never roll back the business transaction.

## 8. Testing and verification

- `npm run typecheck` passes with TypeScript strict mode.
- `npm test` runs Vitest covers coupon computation and eligibility, order totals and tax, order transition matrix and staff-visible transitions, RBAC role maps, Midtrans status mapping and amount comparison, Midtrans SHA-512 signatures and tamper rejection, and formatting/query helpers.
- `npm run build` produces the production build for all routes including sitemap, robots and API handlers.
- Manual smoke: storefront pages (home, catalog, filters, product), search API, cart and coupon apply, checkout with mock payment (settle/deny/expire), order detail actions, account pages, admin routes require staff 2FA and redirect anonymous users to login, audit log captures admin actions.

## 9. Trade-offs and limits

- Local file uploads are for development; production should configure Cloudinary.
- Product Q&A is not implemented; reviews are the only customer-generated content on product pages.
- Guest carts are device-bound; a guest cart merges on sign-in only when the same browser signs in. Guest checkout itself requires an account so order history, returns and notifications have an owner.
- Password reset email depends on SMTP; without it the reset link is logged server-side, which is suitable only for development.
- CSV export caps order rows at 5,000 per request and date ranges at 366 days.
- The mock gateway exists to exercise the payment state machine locally; it is hard-disabled under `NODE_ENV=production`.
- Orders CSV export (used for accounting) is available from the same endpoint with `type=orders`; the reports page links the sales, products, customers and inventory CSVs.
- Shipping cost is flat per method; weight- or destination-based rate tables are out of scope.
