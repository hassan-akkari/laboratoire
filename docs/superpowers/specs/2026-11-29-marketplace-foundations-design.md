# Marketplace — Foundations design (spec 1 of N)

Date: 2026-11-29 · Status: DRAFT, awaiting Hassan's approval · Owner: Hassan

## 1. Intent and why

Hassan wants to grow Bookable (`apps/booking-service`, live at bookable.itshassan.it) into something serious: a **multi-vendor marketplace for services of every kind** (plumber, tutor, photographer, trainer, cleaner, hairdresser…), later extensible to products, rentals and digital goods. "Like Amazon, but services too", with his own ideas and a high-impact design.

Bookable today is single-tenant: one business, one seeded admin with a password, a request form, no accounts. A marketplace needs many vendors, three kinds of people (buyer, vendor, platform admin) and trustworthy sign-in. None of that can be bolted onto the current schema.

This spec covers **only the foundations**: the new app, the data model, passwordless authentication, the authorization model, and two working back-offices (vendor panel, platform admin). The high-impact visual design is deliberately a separate spec (Hassan: "poi ne parliamo").

Source for intent: Hassan, conversation 2026-11-29.

## 2. Goals, non-goals, anti-goals

**Goals**
1. A new app `apps/marketplace` in the monorepo with its own Neon database.
2. A data model that supports many vendors, a category tree, listings of kind `service` (extensible to other kinds without a rewrite), booking requests, reviews, service areas, and an audit trail.
3. Sign-in with **no passwords anywhere**: email one-time code to get in, passkey as the everyday method.
4. Three roles with enforced boundaries: buyer, vendor member, platform admin.
5. A vendor panel (own profile, own listings, own incoming requests) and a platform admin (approve vendors, manage categories, moderate listings, see users, read audit log) that are properly usable, not a seeded-password afterthought.
6. Minimal functional public pages so the whole loop can be exercised end to end: browse → listing → request → vendor confirms.

**Non-goals (each is a later spec)**
- The impactful visual design / design system / storefront themes (spec 2).
- Time-slot availability and double-booking prevention (spec 3). Bookings stay *requests*, as in Bookable.
- Payments, payouts, commissions, vendor KYC (spec 4).
- Review UI and reputation logic (spec 5; the table exists now).
- Search beyond category + city filter; the "projects, not products" intent search (spec 6).
- SEO landing pages, referral, founding-vendor programme (spec 7).
- Listing kinds other than `service` (spec 8).
- Chat/messaging, notifications beyond the sign-in email, i18n of the UI.
- Deploying to production (domain and product name are not decided yet).

**Anti-goals (would make this a failure even if it works)**
- Touching `apps/booking-service` or its shared Neon database. Bookable stays frozen as a live case study cited in the portfolio and CVs.
- Any password field, password hash column, or "forgot password" flow.
- A vendor being able to read or change another vendor's data.
- Authorization that depends on the proxy alone.
- Overclaiming in docs/README (house rule from PR #12: describe what exists, e.g. "request system, not scheduling").

## 3. Constraints

- Monorepo conventions in `.claude/CLAUDE.md`: Node 24, pnpm 10 (frozen lockfile, `node-linker=hoisted`), Next.js 16.1.6 App Router, React 19.2.4, TypeScript 5.9 strict, Tailwind v4 via PostCSS, zod 4, vitest 3, ESLint flat config. `proxy.ts`, not `middleware.ts`.
- Verified 2026-11-29 via `npm view`: `better-auth@1.7.29` and `@better-auth/passkey@1.7.29`; peer ranges include `next ^16.0.0`, `react ^19.0.0`, `drizzle-orm ^0.45.2`, `drizzle-kit >=0.31.4` — all match what the repo already installs.
- Better Auth docs (better-auth.com/docs/integrations/next): Next 16 `proxy.ts` is supported; `getSessionCookie` from `better-auth/cookies` is a presence check only and must never be the sole guard.
- Neon's HTTP driver (`drizzle-orm/neon-http`, what Bookable uses) has no interactive transactions. Auth and booking writes want them.
- `resend@6.12.3` is already in the lockfile (used by `apps/web-next/lib/email.ts`).
- Adding dependencies changes `pnpm-lock.yaml`; native-build deps must be listed in root `onlyBuiltDependencies`.
- No AI attribution in commits or PRs (Hassan's standing rule).
- Migrations only via generated SQL + `db:migrate`. No `db:push` script exists in this app at all.

## 4. Approaches considered

### Where it lives
| | Approach | Trade-off |
|---|---|---|
| A | Evolve `apps/booking-service` in place | Reuses everything, but every migration risks the live demo on a shared database; old design and new must coexist. |
| **B** | **New `apps/marketplace` + its own Neon database** | Zero risk to Bookable, free hand on schema and design; costs a re-scaffold and porting the good parts. |
| C | Extract a shared package first, then both apps use it | Clean in theory; abstraction work before knowing what is actually shared. |

**Picked: B** (Hassan, 2026-11-29). Port by copying patterns, not by sharing code: the repository layer (`features/<x>/queries.ts`, `server-only`), shared zod schemas, the never-throw-at-module-load DB client, the Turbopack-root `next.config.ts`, shadcn setup.

### How people sign in
| | Approach | Trade-off |
|---|---|---|
| A | Email magic link only | Simple and universal; slow every time, depends on mail delivery. |
| B | Passkey only | Fastest and phishing-resistant; no way back in if the device is lost. |
| C | "Sign in with Google" | Easy for buyers; ties identity to a third party. |
| **D** | **Email one-time code to enter and recover + passkey as daily method** | Two flows to build; gets the strengths of A and B. |

**Picked: D** (Hassan, 2026-11-29). Google sign-in can be added later for buyers without schema change.

### Auth implementation
- Hand-rolled on iron-session (as Bookable): rejected. WebAuthn implemented by hand is an avoidable security risk.
- Auth.js: viable, but passkey support is marked experimental there and vendor/role modelling is all manual anyway.
- **Better Auth 1.7.x with the `emailOTP` and passkey plugins, Drizzle adapter** — picked (my call, version-checked above).

## 5. The design

### 5.1 App shell
- `apps/marketplace`, package name `marketplace`, dev/start port **3003** (checked free; `booking-service` and `control-centre` both use 3002).
- Root scripts mirroring Bookable's: `dev:marketplace`, `build:marketplace`, `start:marketplace`; add to `dev:all`.
- shadcn/ui initialised fresh with neutral default tokens. **No visual identity work here**: plain, clean, accessible. Spec 2 replaces the look.
- **All page routes live under `app/[locale]/…` from day one**, with one locale shipped (see open question 2) and the same bare-path redirect approach as `apps/docs/src/proxy.ts`. UI strings go through a small dictionary module. Translating the UI is out of scope; having to move every route later is what this avoids. Paths in 5.6 are shown without the locale prefix.
- ESLint: add `apps/marketplace` to the Next.js-apps override that disables `react-refresh/only-export-components`.

### 5.2 Database access
- New Neon project, separate from the one Bookable/web-next share. No table prefix needed.
- **One Drizzle client on `drizzle-orm/node-postgres` (`pg` Pool) against Neon's *pooled* connection string** (`DATABASE_URL`), so interactive transactions work for auth and booking writes (my call, changed after review: a module-level WebSocket pool goes against Neon's serverless guidance). Small `max`, and Vercel's pool-attachment helper if the builder confirms it exists for the installed versions. Migrations and the Better Auth CLI use the **unpooled** string (`DATABASE_URL_UNPOOLED`).
- Keep Bookable's rule: the module never throws at import; export `dbReady`.
- **No sample-data fallback** (my call). Without `DATABASE_URL` the app builds and shows a setup state; it does not pretend to work. A marketplace with accounts cannot be meaningfully faked.
- Scripts: `db:generate`, `db:migrate`, `db:studio`, `db:seed`. No `db:push`.

### 5.3 Data model

All ids are `uuid`, **including the auth tables** (`advanced.database.generateId: "uuid"`), so every domain FK to `user.id` is a uuid. All tables carry `created_at` / `updated_at` (`timestamptz`). Money is integer minor units, columns named `*_minor`, plus an ISO-4217 `currency` column.

Invariants live in the database, not only in code: the unique and CHECK constraints named below are part of the design.

Every FK's delete behaviour is stated. Users are **never hard-deleted** in v1 (Better Auth `deleteUser` stays disabled; account erasure by anonymisation is a later spec), so FKs to `user` are `restrict` unless noted.

**Auth-owned tables** (generated by the Better Auth CLI, then committed as Drizzle schema; do not hand-edit their shape): `user`, `session`, `account`, `verification`, `passkey`, plus the rate-limit table.
- `user` gets one additional field: `role` text with CHECK `in ('user','admin')`, default `user`, declared with `input: false` so the client can never set it.
- `session` gets one additional server-set field: `auth_method` (`email_otp | passkey`), stamped when the session is created. How it is stamped (plugin hook vs. database hook) is for the builder to verify against 1.7.x; if it cannot be done reliably, stop and report, because 5.5 depends on it.
- `lib/auth.ts` must be loadable by the Better Auth CLI: no `server-only` import, no path aliases, no null database.

**Domain tables**

`vendors` — a business that sells.
- `slug` (unique, CHECK lowercase `^[a-z0-9]+(-[a-z0-9]+)*$`), `display_name`, `tagline`, `description`, `logo_url`, `cover_url`
- Slug rules: editable while `draft` / `rejected` / `pending_review`; **frozen once approved** (URLs and shared links must not break). A short reserved-word list (`admin`, `vendor`, `sell`, `account`, `api`, `sign-in`, …) is rejected.
- `timezone` (IANA name, required): a booking's date and time are interpreted in the vendor's timezone. Needed now so slots (spec 3) do not force a migration.
- `locale` (the language the vendor writes their content in)
- `status` enum: `draft → pending_review → approved → suspended` (also `rejected`)
- `storefront_style` enum `editorial | warm | bold`, default `bold` (stored now, rendered in spec 2)
- `contact_email`, `contact_phone`, `website_url`, `instagram_url`
- `reviewed_by` (user FK, nullable), `reviewed_at`, `review_note`

Vendor status rules (my calls; one pure, unit-tested transition function):

| Status | Vendor can | Public sees | Leaves via |
|---|---|---|---|
| `draft` | edit profile, create and edit listings (incl. marking them `published`) | nothing | vendor submits → `pending_review` |
| `pending_review` | same as draft | nothing | admin approves → `approved`, or rejects with note → `rejected` |
| `rejected` | read the note, edit, resubmit | nothing | vendor resubmits → `pending_review` |
| `approved` | everything | vendor page + published listings | admin suspends → `suspended` |
| `suspended` | read-only panel, **except** acting on bookings already `pending`/`confirmed` (confirm, decline, complete, cancel) | nothing; no new requests | admin reinstates → `approved` |

- A listing marked `published` under a non-approved vendor simply is not visible yet; it goes live the moment the vendor is approved. No second step.
- Editing an approved vendor's profile does **not** trigger re-review in v1 (post-moderation through suspend). Stated as a known gap.
- Buyers can always cancel their own pending/confirmed bookings, whatever the vendor status.

`vendor_members` — who can act for a vendor.
- `vendor_id` FK, `user_id` FK, `role` enum `owner | manager | staff`
- FKs: `vendor_id` cascade, `user_id` restrict.
- Constraints: unique `(vendor_id, user_id)`; **unique `(user_id)` in v1** (one vendor per person; dropped when multi-vendor membership arrives); partial unique `(vendor_id) WHERE role = 'owner'`.
- Role matrix: `owner` everything; `manager` listings + bookings + profile edits, but not submit-for-review; `staff` bookings only.
- v1 creates only the owner row (the person who registers the vendor). Inviting members is out of scope; the table is ready for it.

`categories` — a tree.
- `parent_id` self-FK nullable (restrict), `slug` (unique, stable, language-neutral key), `icon` (lucide name), `sort_order`, `active`
- `category_translations` — `category_id` (cascade), `locale`, `name`, `description`, unique `(category_id, locale)`. Names are never stored on `categories` itself, so adding a language is data, not a migration.
- Depth limited to 2 levels in application code (e.g. Home → Plumbing).
- Listings attach **only to leaf categories** (a category with no children). A parent's `/c/` page aggregates the listings of its active children.
- Deactivating a category hides it from navigation **and** hides its listings from public pages (they stay intact in the vendor panel with a "category inactive" note). Deactivating a parent applies to its children.

`listings` — one thing a vendor offers.
- `vendor_id` FK (cascade), `category_id` FK (restrict)
- `kind` enum, **only value today: `service`**. This is the extension point for product/rental/digital/experience.
- `title`, `slug` (unique per vendor, same format CHECK), `summary`, `description`
- `status` enum: `draft | published | paused | removed | archived` (`removed` = taken down by platform admin; `archived` = "deleted" by the vendor)
- `price_model` enum `fixed | from | range | quote`; `price_from_minor`, `price_to_minor` (both nullable), `currency`
- CHECKs: prices >= 0; `price_to_minor >= price_from_minor`; `price_from_minor` is null only when `price_model = 'quote'`.
- `delivery` enum `onsite | remote | both`
- `duration_min` (nullable integer column; slots will need to query it)
- `details` jsonb, validated by a per-kind zod schema, for kind-specific extras. New kinds add fields here, not nullable columns.
- Publicly visible only when `listings.status = published` **and** `vendors.status = approved` **and** the category (and its parent) is active. That rule lives in one query helper.
- Vendor "delete" **archives** (`status = archived`): hidden everywhere except history, never hard-deleted, so bookings and reviews keep their link and the slug is never reused. Admin "remove" sets `status = removed`; admin "restore" lands on `paused`, so the vendor decides when it goes public again.

`listing_media` — `listing_id` FK (cascade), `url`, `alt`, `sort_order`, `is_cover` (partial unique `(listing_id) WHERE is_cover`). Replaces Bookable's `imageUrl` + `images jsonb` pair. v1 stores URLs (as Bookable does); real uploads are a later spec.

`service_areas` — where a vendor works.
- `vendor_id` FK (cascade), `country` (ISO-3166 alpha-2), `city`, `postal_code` (nullable), `lat`/`lng` (nullable numeric), `radius_km` (nullable)
- `city` is free text as typed, plus a generated/maintained `city_key` (lower-cased, accents stripped, trimmed: "Zürich" → "zurich") that is indexed and used for matching. No controlled city list in v1.
- v1 filtering: `?city=` matches listings whose vendor has a service area with the same `country` + `city_key`. Listings with `delivery = remote` or `both` appear under **every** city filter (they can serve anyone).
- A vendor whose listings are all remote does not need a service area; `/sell` asks for one only when the vendor says they work on site.
- Coordinates are stored for a later geo search; no PostGIS now.

`bookings` — a request from a buyer for a listing.
- `listing_id` FK (restrict; listings are archived, not deleted), `vendor_id` FK (restrict), `buyer_id` → user FK (restrict)
- Snapshot at request time: `listing_title`, `price_model`, `price_from_minor`, `price_to_minor`, `currency` (history survives edits)
- `agreed_amount_minor` (nullable): the amount actually agreed, filled later by payments (spec 4). **Payment state will live in its own table, never in `bookings.status`.**
- `preferred_date` (`date`), `preferred_time` (`time`, nullable), both in the vendor's timezone; `notes`, `contact_phone` (nullable)
- `idempotency_key`, unique per `(buyer_id, idempotency_key)`: a double-submitted form creates one booking.
- Creation rules, enforced server-side: `vendor_id` is derived from the listing, never from the client; the listing must pass the public-visibility rule at that moment; **a member of a vendor cannot book that vendor's listings** (blocks self-review fraud).
- Every status change is a guarded write: `UPDATE … WHERE id = ? AND (vendor_id = ? or buyer_id = ?) AND status = <expected>`; zero rows updated means "not yours or already changed".
- `status` enum `pending | confirmed | declined | completed | cancelled`, with allowed transitions in a pure, unit-tested function (port and extend Bookable's `features/bookings/status.ts`). Vendor may: pending→confirmed/declined, confirmed→completed/cancelled. Buyer may: pending/confirmed→cancelled.
- **Buyers must be signed in to request** (my call): identity for reviews and history, and email-code sign-in makes it one extra step, not a registration form.

`reviews` — `booking_id` FK **unique** (one review per booking, restrict), `listing_id` (restrict), `vendor_id` (restrict), `author_id` (restrict), `rating` smallint with a 1–5 check, `body`, `status` enum `published | hidden`. Table only in this spec; no UI. The unique FK is what guarantees "reviews only from real bookings" later.

`audit_events` — append-only. `actor_id` (user FK, restrict), `actor_email` (snapshot), `action` (text, e.g. `vendor.approved`), `entity_type`, `entity_id`, `metadata` jsonb, `created_at`. Written **in the same transaction** as every platform-admin mutation, every vendor status change and every admin grant/revoke. No code path updates or deletes rows; revoking UPDATE/DELETE at the database-role level is noted for the production deploy.

Indexes: every FK; `vendors(status)`, `listings(status, category_id)`, `listings(vendor_id)`, `bookings(vendor_id, created_at desc)`, `bookings(buyer_id, created_at desc)`, `service_areas(country, city)`, `audit_events(created_at desc)`.

### 5.4 Authentication

- Better Auth, mounted at `app/api/auth/[...all]/route.ts`, Drizzle adapter on the same client.
- **Email + password is disabled.** Enabled: `emailOTP` (6-digit code, 5-minute expiry, 3 attempts, **`storeOTP: "hashed"`**) and the passkey plugin.
- Flow, first visit: enter email → receive code → enter code → signed in (account created on first successful code) → prompted to add a passkey ("next time, one tap"). Skippable for buyers.
- Flow, returning: "Sign in with passkey" as the primary button (with browser autofill where supported); "Email me a code" as the fallback and the recovery path for a lost device.
- `/account`: list passkeys (name, created, last used), add, rename, remove; sign out; sign out other sessions.
- Email sending: Resend. `sendVerificationOTP` lives in `lib/email.ts`. **If `RESEND_API_KEY` is unset in development, the code is logged to the server console instead**; in production a missing key fails closed (no sign-in by email, clear server log).
- Rate limiting: Better Auth's limiter with **database storage** (in-memory does not work across serverless instances), `enabled: true` explicitly (its default is production-only), stricter on send-code and verify-code. That limiter is per IP + path and does not cover server-side `auth.api` calls, so in addition: **per-email caps** on sending and verifying codes, with a temporary lockout, enforced in our own code. Sign-in calls go through the Better Auth client (so the limiter applies) rather than through server actions.
- The email is sent without blocking the response and kept alive with `after()` / `waitUntil`, as the Better Auth docs recommend on serverless.
- `?next=` accepts same-origin paths only (must start with a single `/`); anything else falls back to `/`.
- The sign-in response never reveals whether an email already has an account.
- Passkey relying-party id and origin come from env (`AUTH_RP_ID`, `BETTER_AUTH_URL`); `localhost` in development. Note for later: passkeys are bound to the domain, so the production domain must be chosen before real users register passkeys.

### 5.5 Authorization

One module, `lib/authz.ts` (`server-only`), is the only place that decides access:
- `getSession()` — validated session or null.
- `requireUser()` — redirects to `/sign-in?next=…`.
- `requireVendorMember(minRole?)` — resolves the caller's vendor **from `vendor_members` by `session.user.id`**, never from a URL or form value. Returns `{ user, vendor, membership }`.
- `requirePlatformAdmin()` — `user.role === 'admin'` **and the current session was created with a passkey** (`session.auth_method = 'passkey'`). "Has a passkey" is not enough: a stolen mailbox could get a code, enrol a new passkey and walk in. An admin on an email-code session is told to sign in with their passkey.
- For users with `role = admin`: adding a passkey requires a passkey session, and the last passkey cannot be removed. (Ordinary users can add their first passkey from an email-code session; that is how everyone starts.)

Rules:
- Three layers, as in Bookable: `proxy.ts` cookie-presence check for `/vendor`, `/admin`, `/account` (fast turn-away only) → layout guard → **every page and every server action re-checks** through `lib/authz.ts`.
- Every vendor-scoped query and mutation takes `vendorId` from `requireVendorMember()` and includes it in the `WHERE`. No action accepts a `vendorId` from the client.
- A user belongs to at most one vendor in v1 (my call; the join table allows more later, at which point an "active vendor" switcher is added).
- Platform admins are granted from the command line only: `pnpm -F marketplace admin:grant <email>` promotes an **existing** user who **already has at least one passkey**; it never creates a user row and writes an audit event. `admin:revoke <email>` is its counterpart. No env allowlist, no UI. So the first admin signs in normally, adds a passkey, then is granted from the terminal.
- `db:seed` (starter categories, demo vendors and listings) is a development tool and refuses to run when `NODE_ENV=production`.
- Server-action result types live in plain modules, not in `"use server"` files (open follow-up from Bookable, done right from the start here).

### 5.6 Surfaces

Public (plain styling, functional):
- `/` — categories and recently published listings.
- `/c/[categorySlug]` — listings in a category, optional `?city=` filter.
- `/v/[vendorSlug]` — vendor page with its listings.
- `/v/[vendorSlug]/[listingSlug]` — listing detail and "Request booking".
- `/v/[vendorSlug]/[listingSlug]/book` — request form (signed-in buyer).
- `/sign-in`, `/account`, `/account/bookings` (buyer's own requests, cancel).

Vendor panel (`/vendor`, requires membership):
- `/sell` — public entry: sign in, then create the vendor (name, slug, description, first service area). Lands in `draft`.
- `/vendor` — overview: status banner (draft / pending review / approved / suspended), counts.
- `/vendor/profile` — edit vendor details and service areas; "Submit for review" (draft → pending_review).
- `/vendor/listings` — list, create, edit, publish/pause, delete; media URLs with cover + order.
- `/vendor/bookings` — incoming requests, filter by status, confirm / decline / complete / cancel.

Platform admin (`/admin`, requires admin + passkey):
- `/admin` — queue counts: vendors awaiting review, listings, users, recent audit events.
- `/admin/vendors` — filter by status; approve / reject (with note) / suspend / reinstate.
- `/admin/categories` — tree CRUD, reorder, activate/deactivate. Deleting a category with listings is blocked.
- `/admin/listings` — search across vendors; remove / restore.
- `/admin/users` — read-only list (email, role, vendor, created, passkey count).
- `/admin/audit` — read-only, newest first.

### 5.7 Layout of the code
```
apps/marketplace/
  app/                    routes only; thin pages, no SQL
  features/<domain>/      queries.ts (server-only reads) · actions.ts ("use server") · schemas.ts (zod) · types.ts
  lib/auth.ts             Better Auth server instance
  lib/auth-client.ts      Better Auth client
  lib/authz.ts            the access rules (5.5)
  lib/db/{client,schema,auth-schema}.ts
  lib/email.ts
  components/ui/          shadcn
  drizzle/                generated SQL migrations
  scripts/seed.ts         dev only: starter category tree + demo vendors/listings (idempotent)
  scripts/admin.ts        admin:grant / admin:revoke
  proxy.ts
```
Domains: `vendors`, `listings`, `categories`, `bookings`, `admin`, `account`.

### 5.8 Errors, validation, security posture
- zod schemas shared by client forms and server actions; actions always re-validate.
- Drizzle only, parameterised. Unique-constraint races (slugs) map to a friendly field error.
- Raw errors are logged server-side; clients get generic messages.
- Known gaps, stated honestly in the README: no payments, no slot inventory, URLs-as-images, single-language UI, no member invitations, no CAPTCHA on the send-code form (rate limits only), no account deletion, no re-review when an approved vendor edits their profile, and email-code recovery means a compromised mailbox compromises a non-admin account.

### 5.9 Testing
Minimum bar:
- Unit (vitest): all zod schemas; booking status transitions per actor; vendor status transitions; the public-visibility rule; price formatting.
- Authorization tests: for each vendor action, a member of vendor A cannot affect vendor B; the role matrix holds; non-admin cannot call admin actions; an admin on an email-code session is blocked; a vendor member cannot book their own vendor; a stale status transition updates nothing.
- Authorization tests run against a **real Postgres engine in-process (PGlite via `drizzle-orm/pglite`)** with the real migrations applied, so the `WHERE vendor_id` scoping is actually proven, with no secrets or services in CI (my call). This means queries and actions receive the Drizzle instance through one importable seam that tests can swap; mocking the DB client is not acceptable for these tests.
- `pnpm check` green for the whole monorepo.
- One Playwright smoke path is desirable (sign in with a dev-console code → create vendor → admin approves → listing published → buyer requests → vendor confirms); whether it lands in this spec or the next is the builder's call based on effort.

## 6. Left to the builder
- Exact Better Auth configuration and generated table shapes (follow the CLI output for 1.7.x; re-check import paths against current docs).
- Pool sizing and whether Vercel's pool-attachment helper applies to the installed versions.
- shadcn component selection; form layout; table/pagination details; empty and loading states.
- Starter category tree contents and demo seed data.
- The mechanism that stamps `session.auth_method`, and where the per-email throttle is stored.
- The i18n dictionary shape and the reserved-slug list.

## 7. Open questions for Hassan
1. **Product name and domain.** Working name is "marketplace". Blocks only production deploy and real passkeys, not the build.
2. **Launch market**: country/city, UI language, default currency (EUR or CHF). Until answered: one locale (`en`), `EUR` default; locale-prefixed routes, translated category names and per-listing currency mean nothing is locked in.
4. **Accounts only Hassan can create:** a new Neon project for this app (pooled + unpooled connection strings into `apps/marketplace/.env.local`), and whether a Resend sender domain exists. Without Neon, migrations can be generated but nothing runs end to end; without Resend, development still works (codes print to the console).
3. **What "it worked" means in six months** (real vendors and money vs. flagship showcase). Decides whether spec 4 (payments) or spec 2 (design) carries the most weight after this one.

## 8. Roadmap after this spec
2. Design system and public experience (the high-impact look; storefront themes from Bookable's three styles).
3. Availability and slots.
4. Payments and payouts (Stripe Connect), commission model, vendor verification; EU DAC7 / VAT obligations reviewed before real money moves.
5. Reviews and trust signals.
6. Search: geo, then "projects, not products" intent bundles.
7. Growth: programmatic SEO pages (service × city), vendor referral, founding-vendor programme, vendor share links.
8. More listing kinds: products, rentals, digital.

## 9. Amendment 2026-11-29 — reusable auth package

Hassan asked for the security pieces to be reusable in other projects (2026-11-29). Stress-tested with the `entp` skill; verdict **descope**: a shared package, but a thin one.

**What moves into `packages/auth` (`@laboratoire/auth`)** — only what is identical for any app:
- Pure primitives: `normalizeEmail`, `safeNext`, the throttle decision.
- A `createAuth(options)` factory that returns the configured Better Auth instance (email code + passkeys, password login disabled, hashed codes, uuid ids, database rate limit, `role` and `authMethod` fields, per-email throttle, deferred email send). Everything app-specific is an option: database instance, mailer, throttle store, base URL, secret, relying-party id and name.
- Ports (interfaces) with default adapters: `Mailer` (Resend adapter, console adapter for development) and `ThrottleStore` (Drizzle adapter over a table definition the package exports).
- Session types and the platform-admin rule: `AppSession`, `AuthMethod`, `isPlatformAdmin` (role admin **and** passkey session).
- The client factory with the matching plugins.

**What stays in `apps/marketplace`** — anything that knows the marketplace:
- `lib/auth.ts`: a few lines that call `createAuth` with this app's database and env. It stays loadable by the Better Auth CLI.
- The generated auth schema and all migrations (each app owns its database).
- Vendor roles and membership (`resolveVendorCtx`, `hasRole`, the context types), the Next.js wrappers with redirects (`lib/authz.ts`), `proxy.ts`, and every page.

**Rules for the package**
- Source-only: `exports` point at `src/*.ts` and apps consume it through `transpilePackages`. No `dist` build step (avoids the `@laboratoire/ui` dist gotcha).
- No imports from `next/*` except `after` behind an injectable `defer` option, no `server-only` in files the CLI must load, no knowledge of vendors, listings or locales.
- `better-auth`, `@better-auth/passkey`, `drizzle-orm` and `resend` are peer dependencies; one version in the lockfile.
- Version `0.x`: with one consumer the interface will change. It is documented as such.

**What this does not do**
- It does not make the package installable outside this monorepo (for example in the separate `job-seeker-ai` repo). That needs publishing to a registry, a later decision.
- It does not migrate Bookable or `web-next`. Standing rule in `docs/PROJECT_BRAIN.md` ("no new auth package until the existing copies are compared, realigned and test-covered") is amended, not ignored: this package is a new stack with no code from the old copies; the old copies move onto it only after the marketplace has run on it and after that comparison.
- Bookable's hand-written email code login (`feat/bookable-email-code-login`) stays local to Bookable as a stopgap.

**Checklist:** a reusable pre-launch security checklist based on OWASP ASVS lives in the vault at `jobs/Security-Checklist.md`. Task 12's final gate runs it for the marketplace.

**Risky assumptions (from the stress test)**
1. A factory can satisfy the Better Auth CLI, which wants a concrete exported instance. Mitigation: the app's `lib/auth.ts` exports the instance; verified in the Task 4 spike before anything else is built.
2. The second consumer will want what the first one wanted. Unknown until it exists; hence `0.x` and a small surface.
3. Stamping `authMethod` works the same from inside a package. Same stop-gate as before: if it cannot be done reliably, stop and report.

