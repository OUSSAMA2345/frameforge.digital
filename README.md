# FRAMEFORGE DIGITAL

A production-ready digital products marketplace for premium AI, automation, and template products — built as a **real, working application** (not a demo or landing page). It sells n8n workflows, AI automations, prompt packs, Canva/Notion templates, PDFs/eBooks, ZIPs, business/marketing toolkits, software resources, and bundles, with a full customer storefront and an admin console.

---

## 1. Overview

**What it is.** An end-to-end e-commerce store for digital downloads:

- **Storefront** — homepage, shop with filters/sort/pagination, product detail (gallery, ratings, what's included, license, FAQ, reviews, related products), categories, fast search with suggestions, cart, real checkout, order history, secure downloads, wishlist, reviews, and account management (profile, security, sessions, account deletion).
- **Admin console** — revenue/analytics dashboard with charts, full product CRUD with secure file & image uploads (admin-only), orders (search/filter/detail/refund with audit logging), customers, review moderation, categories, coupons, and store settings.
- **Real backend** — Supabase Auth (email + optional Google OAuth), PostgreSQL with RLS, private storage for paid files, server-validated pricing, payment provider abstraction (Stripe-ready) with **verified webhooks** as the only path to "paid", entitlement-gated temporary signed download URLs, transactional email abstraction, rate limiting, and audit logging of sensitive admin actions.

**Security posture (first-class, not bolted on):**

- Client-side prices, roles, product IDs, and payment status are **never trusted** — every total is recomputed server-side; every access check runs server-side.
- An order becomes `paid` **only** via a signature-verified payment webhook, which then creates entitlements and unlocks downloads.
- Paid files live in a **private** storage bucket; signed URLs are issued only after verifying `authenticated user + valid paid purchase + non-revoked entitlement + product still published`, with expiry and download history.
- Row Level Security on every table; the browser only ever sees the anon key; the service-role key is server-only (`server-only` package enforced).
- No raw database errors reach customers; toasts + error states everywhere; structured, friendly 404/401/403/500 pages.

**Routes** (all functional): `/` · `/shop` · `/products/[slug]` · `/categories/[slug]` · `/search` · `/cart` · `/checkout` · `/checkout/success` · `/checkout/cancel` · `/login` · `/register` · `/forgot-password` · `/reset-password` · `/account` (+`/orders`, `/orders/[id]`, `/downloads`, `/wishlist`, `/reviews`, `/profile`, `/security`) · `/blog` (+`/blog/[slug]`) · `/guides` · `/resources` · `/vendors` (coming-soon architecture page; vendor registration disabled) · `/about` · `/contact` · `/faq` · `/privacy` · `/terms` · `/refund-policy` · `/license` · `/admin` (+`/products`, `/products/new`, `/products/[id]`, `/orders`, `/orders/[id]`, `/customers`, `/customers/[id]`, `/reviews`, `/categories`, `/coupons`, `/analytics`, `/settings`).

---

## 2. Tech Stack

| Layer | Choice | Why |
|---|---|---|
| Framework | **Next.js 15 (App Router)** + **TypeScript (strict)** | Server Components by default, Server Actions, typed DB client |
| Styling | **Tailwind CSS 4** (design tokens in CSS vars, dark/light/system theme) | Fast, consistent premium design system (deep navy + metallic gold) |
| Database/Auth/Storage | **Supabase** (PostgreSQL, Auth, Storage) | Managed Postgres with RLS, auth flows, private storage + signed URLs |
| Payments | **Provider abstraction** (`lib/payments/`) — Stripe implementation, configured via env | No hard-coded creds; swap providers without touching checkout logic |
| Email | **Provider abstraction** (`lib/email/`) — Resend implementation + `console` fallback for dev | All transactional flows (confirm, welcome, reset, download, payment success/fail, review request, refund, admin new-order) |
| Forms/validation | **React Hook Form + Zod** | Server-side re-validation of every action payload |
| Charts | **Recharts** (admin analytics, client-isolated) | Revenue/orders/conversion funnels |
| Icons | **Lucide** | Lightweight, consistent |
| Testing | **`node:test` + tsx** (`npm test`) | Unit tests for pricing, coupons, rate limiting, webhook signature, utils |
| Deploy | **Vercel** | Native Next.js hosting; webhook route reads raw body for signature verification |

Lean dependency list — no UI frameworks, no state libraries, no ORM.

---

## 3. Database Schema

Migrations in `supabase/migrations/` (run in order):

1. **`0001_core_schema.sql`** — tables
2. **`0002_functions_rls.sql`** — helper functions, triggers, and RLS policies (incl. `REVOKE EXECUTE` on order-state RPCs from anon/authenticated)
3. **`0003_indexes.sql`** — performance indexes
4. **`0005_rpc_permissions.sql`** — security hardening (re-runs the RPC revokes for existing installs, tightens `analytics_events` to authenticated users + `event_type` CHECK)
5. **`0006_product_changelog.sql`** — adds `products.changelog` (jsonb version history: `{version, date, notes}[]`, newest first) powering "What's New", update banners and download timelines; seeds entries for the dev-seed products
6. **`0004_dev_seed.sql`** — clearly-labeled demo data (dev only; production does not depend on it) — run last, and **never in production**

### Tables

| Table | Purpose | Key constraints |
|---|---|---|
| `profiles` | One per auth user (mirror via trigger) | `id` PK = auth.users, `role` (`customer`/`admin`), full_name, country, avatar_url, timestamps |
| `categories` | 10 seeded categories, extensible | unique `slug`, `is_active`, `sort_order` |
| `products` | Catalog with 12+ product types (`n8n_workflow`, `ai_automation`, `ai_prompts`, `canva_template`, `notion_template`, `pdf`, `ebook`, `zip`, `business_template`, `marketing`, `toolkit`, `software`, `bundle`, `other`) | unique `slug`, FK `category_id`, price/compare_at/currency, `version` + `changelog` (jsonb `{version,date,notes}[]`), `license_type` (personal/commercial/extended), `file_size`, `file_format`, `status` (draft/published), `is_bundle`, `lifetime_updates`, `featured`, `bestseller`, `sale_ends_at`, `rating_avg`/`rating_count`, `tags` text[] |
| `product_faqs` | Per-product FAQ (accordion, admin CRUD) | FK `product_id` (cascade) |
| `bundle_items` | Bundle → included products (entitlement fan-out) | unique (bundle_id, product_id) |
| `product_files` | One downloadable file per product in private storage | `file_path`, `file_size`, `version`; RLS: admin-only |
| `orders` | Customer orders | `order_number` unique, `user_id`, totals snapshot (subtotal/discount/total/currency), `coupon_code`, `status` (pending/paid/failed/refunded/cancelled), `payment_status` |
| `order_items` | **Price snapshot at purchase time** — historical orders never depend on current prices | FK order (cascade) + product (set null keeps history), `product_title`/`product_version`/`license_type` denormalized, `line_total` |
| `payments` | Payment provider records | **`order_id` UNIQUE** (one payment per order), `provider`, `reference`, `amount`, `currency`, `status` |
| `entitlements` | Unlock rows: user may download product | unique (user_id, product_id), `order_id`, `revoked` + `revoked_at` |
| `downloads` | Signed-URL issuance audit trail | FK entitlement, `ip`, `expires_at` |
| `reviews` | Verified-purchaser reviews, 1–5 stars | unique (user_id, product_id), `status` (pending/approved/rejected) — moderation |
| `review_reports` | Report a review (reason + status) | FK review (cascade) |
| `wishlist_items` | Auth-gated wishlist | unique (user_id, product_id) |
| `coupons` | Percentage/fixed discounts | `discount_type`, `discount_value`, `minimum_order`, `maximum_discount`, `usage_limit`, `per_user_limit`, `starts_at`/`expires_at`, `is_active` |
| `coupon_usages` | Redemption ledger | FK coupon + order, per-user limit enforcement |
| `contact_messages` | Contact form inbox (admin) | `status` (new/read/resolved) |
| `newsletter_subscribers` | Footer newsletter | unique `email` |
| `site_settings` | Store name, logo, currency, contact email, socials, footer text, maintenance mode, config status | key/value JSON |
| `admin_audit_logs` | Sensitive admin actions (price change, deletion, refund state, coupon create, role change, file replacement, settings) | `admin_id`, `action`, `entity`, `entity_id`, `details` jsonb |
| `analytics_events` | Product views, add-to-cart, checkout started, downloads, search queries (funnel + top products) | indexed (event_type, created_at), (product_id) |

### Functions & triggers (0002)

- `is_admin()` / `is_staff()` — role checks used by RLS policies.
- `handle_new_user()` — auth trigger: creates `profiles` row on signup (never manual password storage).
- `handle_auth_user_deleted()` — cascades user deletion (orders kept, profile removed).
- `refresh_product_rating()` + `on_review_change()` — recompute `rating_avg`/`rating_count` from **approved** reviews only.
- `complete_order(p_order_id)` — **the only state transition to `paid`**: marks order paid, records payment, creates entitlements (with bundle fan-out), idempotent, SECURITY DEFINER, callable only from the verified webhook path.
- `mark_order_paid_manually()` — admin refund/recovery path; **always writes an audit log row** and is the only place a human can flip payment state.
- `refund_order()` / `cancel_order()` — status transitions with reasons.
- `set_updated_at()` — timestamp maintenance.

### RLS (summary)

- **Public/anon**: read published products/categories; insert own `wishlist_items` when authed; contact/newsletter inserts.
- **Authed customers**: their own orders/order items/downloads/wishlist/reviews; create own review (validated by entitlement in the server action); update own profile; create own order rows via the checkout action (totals recomputed server-side).
- **Admin**: full access to catalog, orders, customers, reviews, coupons, settings, audit logs, analytics; **`product_files` admin-only** — customers can never read or upload paid files.
- All mutations that must respect business rules (entitlements, payments, order status) are only writable by functions with `SECURITY DEFINER` invoked from server code — not by clients.

---

## 4. Required Environment Variables

See `.env.example` (copy to `.env.local`). **No real credentials are committed anywhere.**

| Variable | Required | Description |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | ✅ | Supabase publishable (anon) key — safe for browser |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ | **Server-only.** Bypasses RLS; used by admin client, webhook fulfillment, signed URLs. Never referenced from client components (enforced by `server-only` imports) |
| `NEXT_PUBLIC_SITE_URL` | ✅ | Canonical base URL (SEO, sitemap, absolute URLs) |
| `PAYMENT_PROVIDER` | ✅ | Currently `stripe` (the abstraction allows adding providers) |
| `PAYMENT_SECRET_KEY` | ✅ (when live) | Stripe secret key (`sk_...`) — server-only |
| `PAYMENT_WEBHOOK_SECRET` | ✅ (when live) | Stripe webhook signing secret (`whsec_...`) |
| `PAYMENT_MODE` | – | `test` / `live` (restricts which key prefixes are accepted) |
| `EMAIL_PROVIDER` | ✅ | `resend` (production) or `console` (dev — logs to server stdout; never use in prod) |
| `EMAIL_API_KEY` | when `resend` | Resend API key |
| `EMAIL_FROM` | when `resend` | Verified sender, e.g. `FRAMEFORGE DIGITAL <no-reply@frameforge.digital>` |
| `ADMIN_BOOTSTRAP_EMAIL` / `ADMIN_BOOTSTRAP_PASSWORD` | – | Used **only** by `npm run admin:create` to bootstrap the first admin (creates the auth user + sets role) |

> **No-credentials mode:** the app detects missing Supabase/payment/email vars at startup (`lib/config.ts`) and renders a visible "configuration status" on `/admin/settings` and a graceful maintenance-style state instead of crashing — you can deploy the shell, then finish wiring.

---

## 5. Supabase Setup

1. Create a project at [supabase.com](https://supabase.com).
2. **Run the migrations** in order (SQL editor, or `supabase db push` if using the CLI with a local project):
   1. `supabase/migrations/0001_core_schema.sql`
   2. `supabase/migrations/0002_functions_rls.sql`
   3. `supabase/migrations/0003_indexes.sql`
   4. `supabase/migrations/0005_rpc_permissions.sql` (also re-applied by 0002 on fresh installs)
   5. `supabase/migrations/0006_product_changelog.sql` — product version history column (+ seeds for dev-seed products)
   6. `supabase/migrations/0004_dev_seed.sql` — **dev only**; gives you 10 products, categories, reviews, a demo customer + demo order, and demo coupons so the storefront/admin are populated. Clearly labeled demo data; production is fully functional without it.
3. **Auth settings** (Authentication → Providers):
   - Email provider enabled; "Confirm email" optional (the app handles either).
   - **Site URL**: `http://localhost:3000` for dev, your Vercel URL for prod.
   - **Redirect URLs**: add `http://localhost:3000/**` (dev) and `https://<your-domain>/**` (prod).
   - **Google OAuth (optional)**: add client ID/secret from Google Cloud; the login page exposes the button automatically when `NEXT_PUBLIC_SUPABASE_URL` + Google are configured (auth callback route is at `/api/auth/callback`).
4. Copy the **Project URL** and **publishable key** (Settings → API) into env vars. Keep the **service-role key** for server env only.

---

## 6. Storage Setup

Two buckets (created idempotently by `npm run buckets:create`, which requires `SUPABASE_SERVICE_ROLE_KEY` + project URL):

| Bucket | Public? | Contents |
|---|---|---|
| `product-files` | **PRIVATE** | Paid digital product files (ZIPs, PDFs, workflow JSON, Notion exports…). The only access path is a **temporary signed URL** issued by `GET /api/downloads/[productId]` after the server verifies: authenticated user → paid order → non-revoked entitlement → product published. Every issuance is logged in `downloads` with IP + expiry. |
| `product-images` | public | Product thumbnails/galleries, logos, previews (uploaded by admin via the products editor). |

**Upload safety (admin product editor):**
- Uploads go through `POST /api/admin/upload` (admin-authenticated, rate-limited).
- MIME type, extension allow-list, and max size are validated **server-side**; customers have no upload surface at all.
- File replacement is audit-logged (`product.file_replaced`).

> In local dev without storage configured, product images fall back to bundled files under `public/images/products/` and the UI degrades gracefully (icon-tile placeholder) — but **paid file downloads require the private bucket to be configured**; that is by design, never faked.

---

## 7. Payment Setup

The store ships a **provider abstraction** (`lib/payments/`):

- `lib/payments/index.ts` — facade chosen by `PAYMENT_PROVIDER`.
- `lib/payments/stripe.ts` — Stripe implementation: creates a Checkout Session for the **server-computed total**, stores the pending order + payment row.
- `lib/payments/signature.ts` — webhook signature verification (HMAC, timing-safe compare, tolerance window).
- `lib/payments/provider.ts` — the contract for adding another provider.

**Flow (the client can never mark itself paid):**

1. `/checkout` → server action re-validates every cart line against the DB (published? price? stock N/A for digital, dedup), applies coupon with all its rules, recomputes totals, creates order `pending` + payment `pending`, and returns a provider checkout URL.
2. Customer pays at the provider. The provider calls `POST /api/webhooks/payment` (raw body read for signature verification).
3. **Verified** webhook → `complete_order()` DB function (idempotent): order → `paid`, entitlements created (bundles fan out to included products), confirmation + download email sent, admin new-order email sent.
4. Unverified/failed webhooks are rejected with `400`; failed/out-of-band events are logged; the order stays `pending`.

**Checklist:**
1. Stripe account (test mode is fine to start).
2. `PAYMENT_SECRET_KEY` = your `sk_test_...` / `sk_live_...`; `PAYMENT_MODE=test|live`.
3. Create a **Stripe webhook** for endpoint `https://<your-domain>/api/webhooks/payment` with events `checkout.session.completed` (and optionally `checkout.session.expired`, `charge.refunded`).
4. `PAYMENT_WEBHOOK_SECRET` = the `whsec_...` from that endpoint.
5. For local dev, use Stripe CLI: `stripe listen --forward-to localhost:3000/api/webhooks/payment`.

**Refunds:** admin order detail can mark an order refunded (audited); the provider-side refund is initiated by you in the provider dashboard (or wired later through the same abstraction). Refund state revokes entitlements and triggers the refund email.

---

## 8. Email Setup

`lib/email/` is a provider abstraction (`provider.ts` + `templates.ts`):

- `EMAIL_PROVIDER=resend` → sends via Resend with `EMAIL_API_KEY` / `EMAIL_FROM` (verify the domain in Resend).
- `EMAIL_PROVIDER=console` → **development only**: renders the exact same templates to the server log so you can develop without credentials. The admin settings page flags when the store is on console mode and warns it must be `resend` (or another real provider) for production.

**Templates (all actually sent at their trigger points):**

| Email | Trigger |
|---|---|
| Order confirmation + download links | Verified webhook → order paid |
| Welcome | First successful signup |
| Password reset | Reset request (secure token link) |
| Download ready | Paid order (with the download CTA) |
| Payment success / failure | Webhook success / failed payment event |
| Review request | Post-purchase (delivered with confirmation to avoid double-mailing) |
| Refund | Admin refund state change |
| Admin: new order | Every paid order |

Email failures are logged and never break the purchase flow (best-effort, queued per message).

---

## 9. Admin Account Setup

**Never type a password into a profile or the DB manually** — the first admin is bootstrapped through Supabase Auth:

```bash
# 1. put the admin email + a strong throwaway-ish password in .env.local
ADMIN_BOOTSTRAP_EMAIL=you@yourdomain.com
ADMIN_BOOTSTRAP_PASSWORD=change-me-strong-password

# 2. create the auth user + mark profile.role = 'admin'
npm run admin:create
```

The script (`scripts/create-admin.mjs`) uses the service-role key to `signUp` (idempotent — safe to re-run), then sets the role. After first login, **change the password in the UI** (`/account/security` — only possible via Supabase Auth, never stored in app code or DB).

- Additional admins: from **Admin → Customers**, the role control (admin-gated) promotes/demotes — every role change is **audit-logged**.
- The middleware redirects `/admin/*` → `/forbidden` for non-admins; every admin Server Action re-checks `requireAdmin()` server-side (defense in depth).

---

## 10. Local Development

**Prerequisites:** Node 20+, a Supabase project (see §5), Stripe + Resend accounts optional (dev works without them — see no-credentials mode §4).

```bash
# 1. install
npm install

# 2. environment
cp .env.example .env.local      # fill in at minimum the Supabase URL + publishable key

# 3. database
#    run the 5 core migrations in supabase/migrations/ against your project
#    (SQL editor or supabase CLI), in order (0001, 0002, 0003, 0005, 0006 — plus 0004 dev seed if desired)

# 4. storage buckets
npm run buckets:create

# 5. (optional) first admin
npm run admin:create

# 6. dev server
npm run dev                     # http://localhost:3000

# 7. quality gates
npm run typecheck               # strict tsc
npm test                        # node:test suite (pricing, coupons, rate-limit, webhook sig, utils)
npm run lint
```

**Dev ergonomics:**
- `EMAIL_PROVIDER=console` prints every email to the terminal — no Resend needed.
- Without Stripe keys, checkout explains payment is not configured (no fake success — the order stays `pending`).
- With Stripe CLI forwarding, you can exercise the **real** webhook → paid → entitlement → download loop locally.
- Dev seed (§5.4) gives you demo products/orders/reviews; the demo customer email/password are printed in the seed header and are **development-only**.

---

## 11. Vercel Deployment

1. Push the repo to GitHub/GitLab.
2. Import the project in Vercel (framework auto-detected as Next.js; `vercel.json` pins function timeout for API routes).
3. **Project → Settings → Environment Variables** (add for Production + Preview):
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-only; Vercel serverless functions never expose it)
   - `NEXT_PUBLIC_SITE_URL=https://<your-domain>`
   - `PAYMENT_PROVIDER=stripe`, `PAYMENT_SECRET_KEY`, `PAYMENT_WEBHOOK_SECRET`, `PAYMENT_MODE`
   - `EMAIL_PROVIDER=resend`, `EMAIL_API_KEY`, `EMAIL_FROM`
4. **Supabase redirects**: add `https://<your-domain>/**` to Auth → URL Configuration.
5. **Stripe webhook**: point it at `https://<your-domain>/api/webhooks/payment` (test with Vercel preview URLs when validating previews — each preview has its own domain; webhook must match the domain you test).
6. Deploy. The build runs `next build` (type-check included). Preview deployments get full functionality with the same env vars.
7. **Domains**: set your custom domain, update `NEXT_PUBLIC_SITE_URL`, and re-verify the Stripe webhook endpoint for that domain.
8. Post-deploy: confirm **Admin → Settings → configuration status** shows Supabase ✅, storage ✅, payments ✅, email ✅ (no secrets shown — status only).

> Vercel-specific note: the payment webhook route reads the **raw body** (`request.text()`) so Stripe signatures verify correctly on serverless — no extra proxying needed.

---

## 12. Production Checklist

Run before going live:

- [ ] `EMAIL_PROVIDER=resend` with a verified sending domain (never `console` in prod).
- [ ] `PAYMENT_MODE=live` with live keys; webhook endpoint registered for **all** production domains; test a real end-to-end purchase → webhook → download.
- [ ] All core migrations applied (0001, 0002, 0003, 0005, 0006); **`0004_dev_seed.sql` NOT run** in production (or clean up its rows).
- [ ] `buckets:create` run; `product-files` confirmed **private** in the Supabase dashboard (Public URL disabled).
- [ ] First admin created via `npm run admin:create`; bootstrap password changed; `ADMIN_BOOTSTRAP_*` removed from prod env.
- [ ] Supabase Auth: production Site URL + redirect URLs set; email confirmation on (recommended).
- [ ] `NEXT_PUBLIC_SITE_URL` = real domain; sitemap/robots/canonical/OG verified with a page + product spot-check.
- [ ] RLS sanity: as an anon and as a demo customer, attempt `select` on `product_files`, `entitlements` (another user), `orders` (another user) — all must fail.
- [ ] Webhook negative test: POST a garbage signature to `/api/webhooks/payment` → 400, order untouched.
- [ ] Download negative tests: no session → 401; session without purchase → 403; purchased but product unpublished → blocked; signed URL works until expiry then 400.
- [ ] Admin actions audited: change a price, delete a product, refund an order, change a role → rows in Admin audit log.
- [ ] Rate limiting active on auth, contact, downloads (per-IP in-memory limiter; add a shared KV store if you scale beyond one instance — see limitations).
- [ ] Maintenance mode available (Admin → Settings) for incidents.
- [ ] Backups: Supabase PITR/daily backups enabled; storage backup strategy in place.
- [ ] Legal pages (privacy/terms/refund/license) reviewed by you or counsel — the copy is intentionally neutral and editable, with no fabricated compliance claims.
- [ ] `npm run typecheck && npm test && npm run lint` green; `next build` green.

---

## 13. Known Limitations

Honest list of what is not (yet) done, and how the app behaves around it:

1. **In-memory rate limiting.** The limiter (auth, contact, downloads, admin upload) keeps counters in process memory — on multi-instance serverless, limits are per-instance, not global. Architecture allows swapping to a shared store (e.g. Supabase table or KV) without touching call sites.
2. **No background job queue.** Emails are sent inline (best-effort) and webhooks are processed synchronously. Fine at this scale; a queue (e.g. Vercel Queue / pg-boss) is the next step for bulk operations.
3. **Provider refunds are manual on the provider side.** The store's refund flow flips state, revokes entitlements, emails, and audits — but the actual charge refund happens in your Stripe dashboard (the abstraction is ready to automate it).
4. **One file per product.** `product_files` models a single downloadable artifact per product (the ZIP/eBook/workflow file). Multi-file products must be zipped — a deliberate scope choice; the schema can grow a `files` table.
5. **Google OAuth is optional wiring.** The callback route and client component are in place; enabling it only requires the Supabase-side Google credentials. Email/password auth is the primary, always-working path.
6. **Dev seed image gap.** The 10th seeded product (`SaaS Launch Toolkit`) has no local dev image — the thumbnail falls back to a branded icon tile (graceful by design). All other seeded products ship real images. Replace via the admin editor or add the file to `public/images/products/`.
7. **Currency.** Prices store a per-product currency; the store is configured for a single active currency via settings (USD in seed). Multi-currency checkout (FX conversion) is out of scope — the abstraction stores currency so it's additive.
8. **Search is DB-based (Postgres `ilike` + trigram-ready).** Fast and dependency-free at this catalog size; if the catalog grows into the tens of thousands, swap the `lib/products.ts` search path for Postgres FTS/pg_search without UI changes.
9. **Legal content is intentionally generic.** All five legal pages are editable (settings/DB-backed where applicable) but make no compliance claims — review with counsel before launch.
10. **Analytics is first-party & lightweight.** Events are counted in `analytics_events` (views, add-to-cart, checkout started, downloads, searches) powering the admin funnel; no third-party trackers. Funnels are daily aggregates — real-time dashboards are out of scope.
11. **404 UI streams with a 200 status for data-driven notFound().** The global `app/loading.tsx` wraps routes in Suspense; per Next.js' documented streaming behavior, a `notFound()` thrown inside a page (e.g. an invalid `/products/[slug]` or `/vendors/[slug]`) renders the full 404 page but responds 200 because the stream has started. Unmatched routes (`/nope`) still return a true 404. This is the documented trade-off of the loading-states design; if strict 404 statuses become a requirement, remove the global `loading.tsx` (per-route skeletons remain).

---

## Repository Map (quick orientation)

```
app/
  (routes — see §1)          # every page has loading/error/empty states + mobile layout
  actions/                   # Server Actions: auth, cart, checkout, downloads, reviews, wishlist, admin/*
  api/                       # route handlers: webhooks/payment, downloads/[productId], admin/upload,
                             #   events (analytics), suggest (search), auth/callback
components/                  # client + shared components (no giant files; admin/* per-feature)
lib/
  payments/  email/  supabase/   # provider abstractions + Supabase clients (server/admin/browser)
  orders.ts  products.ts  coupons.ts  downloads.ts  reviews.ts
  pricing.ts (pure, unit-tested)  rate-limit.ts  audit.ts  analytics.ts  auth.ts  config.ts
  content/posts.ts               # blog/guides/resources content (block-based, versioned with the app)
  og-canvas.tsx                  # shared 1200×630 OpenGraph canvas (rendered by next/og route files)
supabase/
  migrations/                # 0001 schema → 0002 functions+RLS → 0003 indexes → 0005 RPC perms → 0006 changelog → 0004 dev seed
  database.types.ts          # hand-maintained typed Database (postgrest-js compatible)
scripts/                     # create-buckets.mjs, create-admin.mjs
tests/                       # node:test + tsx (pricing, coupons, rate-limit, webhook signature, utils)
public/brand/                # brand system: logo-primary/dark/light/marketplace/mono/mark, wordmark,
                             #   favicon.png, apple-touch-icon.png, social-avatar.png, email-logo.png
public/graphics/             # 10-piece AI brand graphic kit (.webp, 1376×768)
public/empty/                # empty-state line-art illustrations (cart, wishlist, downloads, orders,
                             #   search, reviews, dashboard)
public/errors/               # error illustrations (not-found, server-error, maintenance, access-denied)
public/auth/                 # auth split-layout graphics (secure-authentication, digital-assets, ai-automation)
public/images/brand/         # logo-mark.png (1024²), logo-lockup.png (wordmark lockup)
app/icon.png                 # favicon (512², served at /icon.png)
app/opengraph-image.png      # default 1200×630 brand share image (served at /opengraph-image.png)
app/**/opengraph-image.tsx   # dynamic OG canvases: /products/[slug], /categories/[slug], /blog/[slug], /shop
```
