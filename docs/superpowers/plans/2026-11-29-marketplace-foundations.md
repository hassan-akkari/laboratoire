# Marketplace Foundations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new `apps/marketplace` app: multi-vendor services marketplace foundations with passwordless sign-in, a vendor panel, a platform admin, and minimal public pages that close the loop browse → request → vendor confirms.

**Architecture:** Next.js App Router app beside (never touching) `apps/booking-service`. Pages are thin; each domain has `queries.ts` (reads), `service.ts` (mutations as plain functions taking `(db, ctx, input)`), `actions.ts` (thin `"use server"` wrappers that authenticate, then call the service). All access decisions go through `lib/authz.ts`. Tests run the real SQL migrations on in-process Postgres (PGlite).

**Tech Stack:** Next.js 16.1.6, React 19.2.4, TypeScript 5.9 strict, Tailwind v4, shadcn/ui, Drizzle ORM 0.45 + drizzle-kit 0.31, `pg` on Neon (pooled), Better Auth 1.7.29 + `@better-auth/passkey` 1.7.29, Resend 6.12.3, zod 4, vitest 3, `@electric-sql/pglite` (tests).

**Spec:** `docs/superpowers/specs/2026-11-29-marketplace-foundations-design.md` — read it fully before any task. Section numbers below (§) refer to it.

## Global Constraints

- Do not modify anything under `apps/booking-service` or use its database.
- No password field, password column or password flow anywhere. Better Auth `emailAndPassword` stays disabled.
- Package name `marketplace`, port **3003**. Node 24, pnpm 10, frozen lockfile (update the lockfile deliberately with `pnpm -w install --no-frozen-lockfile` only in the tasks that add dependencies).
- `proxy.ts`, never `middleware.ts`. All page routes under `app/[locale]/…`; only locale shipped is `en`.
- Migrations: `db:generate` then `db:migrate`. There is no `db:push` script. Migrations and the Better Auth CLI use `DATABASE_URL_UNPOOLED`; the app uses `DATABASE_URL`.
- All ids are `uuid`. Money columns end in `_minor` with a `currency` column. Default currency `EUR`.
- No action or query accepts a `vendorId` from the client; it always comes from the caller's membership.
- Server-action result types live in `types.ts`, never exported from a `"use server"` file.
- Commits: conventional prefix (`feat(marketplace): …`), **no AI attribution lines of any kind**, never push.
- Every task ends with `pnpm -F marketplace typecheck && pnpm -F marketplace lint && pnpm -F marketplace test` green.
- README and comments describe only what exists (§2 anti-goals, §5.8 known gaps).

## Human prerequisites (Hassan)

- **Before Task 4:** create a new Neon project; put `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` in `apps/marketplace/.env.local`. Tasks 1–3 need no database.
- Optional: `RESEND_API_KEY` + `EMAIL_FROM`. Without them, sign-in codes print to the server console in development.

## Review Focus

1. Email typed with different case or surrounding spaces (`" Anna@Example.com "`) must reach the same account as `anna@example.com` → test in Task 4.
2. Double-clicking "Request booking" (same idempotency key twice) must create exactly one booking → test in Task 10.
3. Two vendors submitting the same slug at the same moment: the loser gets a field error, not a 500 → test in Task 6.
4. City filter typed as `zurich`, `Zürich` or ` ZURICH ` must match a vendor who entered `Zürich` → tests in Tasks 3 and 9.
5. `?next=//evil.example`, `?next=/\evil.example`, `?next=https://evil.example` must all land on `/` → test in Task 3.

---

## File map

```
apps/marketplace/
  package.json · tsconfig.json · next.config.ts · postcss.config.mjs · vitest.config.ts
  drizzle.config.ts · components.json · .env.example · .gitignore · README.md · proxy.ts
  app/globals.css · app/layout.tsx · app/api/auth/[...all]/route.ts
  app/[locale]/layout.tsx · page.tsx · sign-in/ · account/ · sell/ · c/[categorySlug]/
  app/[locale]/v/[vendorSlug]/ (page, [listingSlug]/page, [listingSlug]/book/page)
  app/[locale]/vendor/ (layout, page, profile, listings, bookings)
  app/[locale]/admin/ (layout, page, vendors, categories, listings, users, audit)
  lib/db/client.ts · lib/db/schema.ts · lib/db/auth-schema.ts
  lib/auth.ts · lib/auth-client.ts · lib/authz-core.ts · lib/authz.ts
  lib/email.ts · lib/throttle.ts · lib/i18n.ts · lib/slug.ts · lib/safe-next.ts · lib/format.ts · lib/utils.ts
  features/{vendors,categories,listings,bookings,admin,account}/{queries,service,actions,schemas,types}.ts
  features/vendors/status.ts · features/bookings/status.ts · features/listings/visibility.ts
  tests/helpers/testDb.ts · tests/helpers/fixtures.ts
  scripts/seed.ts · scripts/admin.ts · drizzle/*.sql
```

Shared types used across tasks (defined in Task 2, `lib/db/client.ts`):

```ts
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;   // works for node-postgres and PGlite
export function getDb(): Db;            // throws a clear error if !dbReady
export function setDbForTests(db: Db | null): void;
export const dbReady: boolean;
```

Shared context type (defined in Task 5, `lib/authz-core.ts`):

```ts
export type VendorRole = "owner" | "manager" | "staff";
export type VendorCtx = { userId: string; vendorId: string; role: VendorRole };
export type AdminCtx  = { userId: string; email: string };
export type BuyerCtx  = { userId: string };
export type Result<T = void> = { ok: true; data: T } | { ok: false; error: string; field?: string };
```

---

### Task 1: App scaffold with locale routing

**Files:**
- Create: `apps/marketplace/{package.json,tsconfig.json,next.config.ts,postcss.config.mjs,vitest.config.ts,components.json,.gitignore,.env.example,proxy.ts}`, `app/globals.css`, `app/layout.tsx`, `app/[locale]/layout.tsx`, `app/[locale]/page.tsx`, `lib/i18n.ts`, `lib/utils.ts`, `lib/i18n.test.ts`
- Modify: root `package.json` (scripts `dev:marketplace`, `build:marketplace`, `start:marketplace`; append to `dev:all` as `MKT`), `eslint.config.mjs` (add `apps/marketplace` to the Next.js-apps override that disables `react-refresh/only-export-components`), `pnpm-lock.yaml`

**Interfaces:**
- Produces: `LOCALES = ["en"] as const`, `DEFAULT_LOCALE = "en"`, `type Locale`, `isLocale(v: string): v is Locale`, `t(locale: Locale, key: DictKey): string`, `localePath(locale: Locale, path: string): string` (in `lib/i18n.ts`); `cn()` in `lib/utils.ts`.

- [ ] **Step 1:** Copy infra from `apps/booking-service` (`tsconfig.json`, `next.config.ts` with the Turbopack workspace-root pin, `postcss.config.mjs`, `vitest.config.ts`, `.gitignore`); set name `marketplace`, port 3003, scripts `dev build start lint typecheck test db:generate db:migrate db:studio db:seed admin:grant admin:revoke` (db/admin scripts run through `tsx --env-file=.env.local` as Bookable's do; **no `db:push`**). Dependencies for this task only: next, react, react-dom, zod, clsx, tailwind-merge, class-variance-authority, radix-ui, lucide-react, tw-animate-css.
- [ ] **Step 2:** Initialise shadcn with default neutral tokens (`pnpm dlx shadcn@latest init`), add `button card input label textarea select table badge dialog alert-dialog dropdown-menu separator skeleton sonner switch tabs`. This shadcn version uses the unified `radix-ui` import; if `form` does not install, copy `apps/booking-service/components/ui/form.tsx`.
- [ ] **Step 3: Write failing tests** `lib/i18n.test.ts`:

```ts
expect(isLocale("en")).toBe(true);
expect(isLocale("xx")).toBe(false);
expect(localePath("en", "/vendor")).toBe("/en/vendor");
expect(localePath("en", "/")).toBe("/en");
expect(t("en", "nav.signIn")).toBe("Sign in");
```

- [ ] **Step 4:** Run `pnpm -F marketplace test` → FAIL (module missing). Implement `lib/i18n.ts` with a flat `en` dictionary object; `DictKey = keyof typeof en`.
- [ ] **Step 5:** `proxy.ts`: a request whose first path segment is not a locale and is not `/api`, `/_next` or a file with an extension redirects (307) to `/${DEFAULT_LOCALE}${pathname}${search}`. `app/[locale]/layout.tsx` calls `notFound()` for an unknown locale. `app/[locale]/page.tsx` renders a placeholder heading from the dictionary.
- [ ] **Step 6: Verify:** `pnpm -F marketplace test` PASS; `pnpm -F marketplace build` succeeds with no `DATABASE_URL`; `pnpm dev:marketplace` then `curl -sI http://localhost:3003/` shows `307` with `location: /en`.
- [ ] **Step 7: Commit** `feat(marketplace): scaffold app with locale routing`.

---

### Task 2: Database client, domain schema, test harness

**Files:**
- Create: `lib/db/client.ts`, `lib/db/schema.ts`, `drizzle.config.ts`, `drizzle/0000_*.sql` (generated), `tests/helpers/testDb.ts`, `tests/helpers/fixtures.ts`, `lib/db/schema.test.ts`
- Modify: `package.json` (add `drizzle-orm`, `pg`, dev: `drizzle-kit`, `@types/pg`, `tsx`, `@electric-sql/pglite`), `.env.example`

**Interfaces:**
- Produces: the `Db` / `getDb` / `setDbForTests` / `dbReady` exports above; Drizzle tables `vendors, vendorMembers, categories, categoryTranslations, listings, listingMedia, serviceAreas, bookings, reviews, auditEvents` and their `$inferSelect` types (`Vendor`, `Listing`, …); enums `vendorStatus, vendorRole, listingKind, listingStatus, priceModel, delivery, bookingStatus, reviewStatus`.
- Produces (tests): `createTestDb(): Promise<{ db: Db; close(): Promise<void> }>` (PGlite + `migrate` from `drizzle-orm/pglite/migrator` over `./drizzle`); fixtures `makeUser(db, over?)`, `makeVendor(db, { ownerId, status? })`, `makeCategory(db, { parentId?, active? })`, `makeListing(db, { vendorId, categoryId, status?, delivery? })` each returning the inserted row.

Notes that the schema must honour (all from §5.3; copy column lists from there):
- `user` table does not exist until Task 4. In this task FKs to users are plain `uuid` columns named `*_id` **without** `.references()`; Task 4 adds the references in its migration. Fixtures' `makeUser` is added in Task 4; until then tests pass random uuids.
- Constraints to create, by name: `vendors_slug_format` and `listings_slug_format` (CHECK `slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`), `vendor_members_one_vendor_per_user` (unique `user_id`), `vendor_members_one_owner` (partial unique `vendor_id WHERE role='owner'`), `listings_vendor_slug_uq`, `listings_price_nonneg`, `listings_price_order`, `listings_price_quote_null` (`price_from_minor IS NULL` ⇔ `price_model='quote'`), `listing_media_one_cover` (partial unique), `category_translations_uq`, `bookings_idempotency_uq (buyer_id, idempotency_key)`, `reviews_booking_uq`, `reviews_rating_range` (1–5).
- `service_areas.city_key` is a plain `text NOT NULL` column maintained by application code (Task 3's `cityKey()`); index `(country, city_key)`.
- `lib/db/client.ts`: `pg.Pool` with `max: 5` on `DATABASE_URL`; never throws at import; `getDb()` throws `"DATABASE_URL is not set"` only when called.

- [ ] **Step 1:** Write `lib/db/schema.ts` and `drizzle.config.ts` (reads `DATABASE_URL_UNPOOLED`, throws if missing — config only). Generate the migration with a dummy URL (`db:generate` does not connect).
- [ ] **Step 2:** Write `tests/helpers/testDb.ts` and fixtures.
- [ ] **Step 3: Write failing tests** `lib/db/schema.test.ts` (each expects the insert to reject):

```ts
it("rejects an uppercase vendor slug")            // slug "Bad Slug"
it("rejects a second owner for the same vendor")
it("rejects a second vendor for the same user")
it("rejects price_to below price_from")           // from 5000, to 4000
it("rejects a null price unless price_model is quote")
it("accepts quote with null prices")
it("rejects two cover images on one listing")
it("rejects a second booking with the same buyer + idempotency key")
it("rejects rating 6")
```

- [ ] **Step 4:** Run → fix schema until PASS. `pnpm -F marketplace build` still succeeds without env.
- [ ] **Step 5: Commit** `feat(marketplace): domain schema and in-process Postgres test harness`.

---

### Task 3: Pure rules

**Files:**
- Create: `lib/slug.ts`, `lib/safe-next.ts`, `lib/format.ts`, `features/vendors/status.ts`, `features/bookings/status.ts`, `features/listings/visibility.ts`, each with a sibling `*.test.ts`

**Interfaces (Produces):**

```ts
// lib/slug.ts
export const RESERVED_SLUGS: readonly string[]; // admin vendor sell account api sign-in c v en it fr de
export function slugify(input: string): string;          // "Studio Élan!" -> "studio-elan"
export function isValidSlug(s: string): boolean;         // format + not reserved + length 3..60
export function cityKey(input: string): string;          // " Zürich " -> "zurich"
// lib/safe-next.ts
export function safeNext(next: string | null | undefined): string; // same-origin path or "/"
// lib/format.ts
export function formatPrice(l: { priceModel: PriceModel; priceFromMinor: number | null; priceToMinor: number | null; currency: string }, locale: Locale): string;
// features/vendors/status.ts
export type VendorActor = "vendor" | "admin";
export function canTransitionVendor(from: VendorStatus, to: VendorStatus, actor: VendorActor): boolean;
export type VendorCapability = "editProfile" | "editSlug" | "manageListings" | "actOnBookings" | "receiveRequests";
export function vendorCan(status: VendorStatus, cap: VendorCapability): boolean;
// features/bookings/status.ts
export type BookingActor = "vendor" | "buyer";
export function canTransitionBooking(from: BookingStatus, to: BookingStatus, actor: BookingActor): boolean;
// features/listings/visibility.ts
export function isPubliclyVisible(x: { listingStatus: ListingStatus; vendorStatus: VendorStatus; categoryActive: boolean; parentActive: boolean | null }): boolean;
```

- [ ] **Step 1: Write failing tests.** Assertions that pin the spec:

```ts
// slug
expect(slugify("Studio Élan!")).toBe("studio-elan");
expect(isValidSlug("admin")).toBe(false);
expect(isValidSlug("ab")).toBe(false);
expect(cityKey(" Zürich ")).toBe("zurich");
expect(cityKey("ZURICH")).toBe("zurich");
// safeNext
for (const bad of ["//evil.example", "/\\evil.example", "https://evil.example", "", null, "javascript:alert(1)"]) expect(safeNext(bad)).toBe("/");
expect(safeNext("/en/vendor?tab=1")).toBe("/en/vendor?tab=1");
// vendor transitions (§5.3 table) — every pair not listed must be false
const ok = [["draft","pending_review","vendor"],["rejected","pending_review","vendor"],["pending_review","approved","admin"],["pending_review","rejected","admin"],["approved","suspended","admin"],["suspended","approved","admin"]];
// vendorCan
expect(vendorCan("suspended","actOnBookings")).toBe(true);
expect(vendorCan("suspended","manageListings")).toBe(false);
expect(vendorCan("suspended","receiveRequests")).toBe(false);
expect(vendorCan("approved","editSlug")).toBe(false);
expect(vendorCan("draft","editSlug")).toBe(true);
expect(vendorCan("draft","receiveRequests")).toBe(false);
// booking transitions — every pair not listed must be false
const okB = [["pending","confirmed","vendor"],["pending","declined","vendor"],["confirmed","completed","vendor"],["confirmed","cancelled","vendor"],["pending","cancelled","buyer"],["confirmed","cancelled","buyer"]];
// visibility
expect(isPubliclyVisible({ listingStatus:"published", vendorStatus:"approved", categoryActive:true, parentActive:true })).toBe(true);
// false when any one of: listing not published, vendor not approved, category inactive, parent inactive
// format
expect(formatPrice({ priceModel:"from", priceFromMinor:4500, priceToMinor:null, currency:"EUR" }, "en")).toBe("from €45.00");
expect(formatPrice({ priceModel:"range", priceFromMinor:4500, priceToMinor:9000, currency:"EUR" }, "en")).toBe("€45.00 – €90.00");
expect(formatPrice({ priceModel:"quote", priceFromMinor:null, priceToMinor:null, currency:"EUR" }, "en")).toBe("On request");
```

  The transition tests iterate the full cartesian product of statuses × actors and assert `true` only for the listed triples.
- [ ] **Step 2:** Run → FAIL. Implement. Run → PASS.
- [ ] **Step 3: Commit** `feat(marketplace): pure domain rules with tests`.

---

## Amendment 2026-11-29 — auth lives in `packages/auth` (spec §9)

Tasks 4 and 5 below are **superseded where they conflict with this block**. Everything else in them (configuration values, tests, flows, manual verification, the stop-gate) still applies.

New package `packages/auth`, name `@laboratoire/auth`, `private`, version `0.1.0`, source-only (`"exports": { ".": "./src/index.ts", "./client": "./src/client.ts", "./schema": "./src/schema.ts" }`), scripts `lint typecheck test`, peer dependencies `better-auth`, `@better-auth/passkey`, `drizzle-orm`, `resend`. `apps/marketplace/next.config.ts` adds `transpilePackages: ["@laboratoire/auth"]`; `apps/marketplace/package.json` adds `"@laboratoire/auth": "workspace:*"`. Root `eslint.config.mjs` covers the package. No `next/*` import in the package; no `server-only` in any file `lib/auth.ts` loads.

```
packages/auth/src/
  index.ts            re-exports the server surface
  email.ts            normalizeEmail
  safe-next.ts        safeNext            (moved with `git mv` from apps/marketplace/lib/safe-next.ts, tests too)
  throttle.ts         throttleDecision (pure) · type ThrottleStore · createDrizzleThrottleStore(db, table)
  schema.ts           authThrottle pgTable (key text pk, count int, window_start timestamptz) — the app re-exports it from its own schema so its migrations create it
  mailer.ts           type Mailer · createResendMailer({ apiKey, from, appName }) · createConsoleMailer()
  session.ts          AuthMethod · AppSession · isPlatformAdmin
  create-auth.ts      createAuth(options)
  client.ts           createAppAuthClient()
```

Interfaces (replace the ones listed under Tasks 4 and 5 for these names):

```ts
// @laboratoire/auth
export function normalizeEmail(raw: string): string;
export function safeNext(next: string | null | undefined): string;
export type Mailer = { sendSignInCode(to: string, code: string): Promise<void> };
export function createResendMailer(o: { apiKey: string; from: string; appName: string }): Mailer;
export function createConsoleMailer(): Mailer;                       // logs the code; throws if NODE_ENV === "production"
export type ThrottleResult = { allowed: boolean; retryAfterSec: number };
export function throttleDecision(row: { count: number; windowStart: Date } | null, limit: number, windowSec: number, now: Date): ThrottleResult & { next: { count: number; windowStart: Date } };
export type ThrottleStore = { checkAndCount(key: string, limit: number, windowSec: number, now?: Date): Promise<ThrottleResult> };
export function createDrizzleThrottleStore(db: unknown, table: typeof authThrottle): ThrottleStore;
export type AuthMethod = "email_otp" | "passkey";
export type AppSession = { user: { id: string; email: string; role: "user" | "admin" }; session: { id: string; authMethod: AuthMethod } };
export function isPlatformAdmin(s: AppSession | null): boolean;      // role admin AND authMethod passkey
export type CreateAuthOptions = {
  db: unknown; schema: Record<string, unknown>;                       // the app's Drizzle instance and auth tables
  baseURL: string; secret: string; rpID: string; rpName: string;
  mailer: Mailer; throttle: ThrottleStore;
  defer?: (fn: () => Promise<void>) => void;                          // the app passes next/server `after`; default runs inline
  limits?: { sendsPer15Min?: number; verifiesPer15Min?: number };     // defaults 5 and 10
};
export function createAuth(o: CreateAuthOptions): ReturnType<typeof betterAuth>;
// @laboratoire/auth/client
export function createAppAuthClient(): ReturnType<typeof createAuthClient>;
```

Where things land now:

| Was (Tasks 4/5) | Now |
|---|---|
| `apps/marketplace/lib/email.ts` (`normalizeEmail`, `sendSignInCode`) | package `email.ts` + `mailer.ts`; no `lib/email.ts` in the app |
| `apps/marketplace/lib/throttle.ts` + test | package `throttle.ts` (pure decision unit-tested in the package); the PGlite test of `createDrizzleThrottleStore` stays in `apps/marketplace/lib/throttle.test.ts` because the app owns the migration and the harness |
| `apps/marketplace/lib/auth.ts` (full config) | ~20 lines: builds mailer (Resend if `RESEND_API_KEY`, else console), throttle store and calls `createAuth`; exports `auth` so the CLI can load it |
| `apps/marketplace/lib/auth-client.ts` | one line: `export const authClient = createAppAuthClient()` |
| `isPlatformAdmin`, `AppSession`, `AuthMethod` in `lib/authz-core.ts` / `lib/auth.ts` | package `session.ts`; `lib/authz-core.ts` keeps only `ROLE_RANK`, `hasRole`, `resolveVendorCtx` and the ctx/`Result` types |
| `apps/marketplace/lib/safe-next.ts` (Task 3) | moved into the package; the app imports it from `@laboratoire/auth` |

Tests that move with the code: `normalizeEmail`, `safeNext`, `throttleDecision` (boundaries 5th vs 6th call, window expiry, independent keys via the store test), `isPlatformAdmin` (the four cases in Task 5), mailer (console adapter logs the code in development and throws in production; Resend adapter is constructed with the given key and never logs the code). `pnpm -F @laboratoire/auth test` joins the per-task gate for Tasks 4 and 5.

Task 4 Step 1 (spike) gains one check, done first: **(d)** the Better Auth CLI can generate the schema from `apps/marketplace/lib/auth.ts` when the instance is built by `createAuth` imported from the workspace package. If it cannot, fall back to keeping `create-auth.ts` inside the app (everything else stays in the package) and record it in the report.

Task 12 gains two steps: add `packages/auth/README.md` (what it is, the options, how a second app wires it, the `0.x` warning, what it does not do) and run the vault checklist `jobs/Security-Checklist.md` against the marketplace, recording each item as pass / gap / not applicable in the app README.

---

### Task 4: Passwordless authentication

**Requires the human prerequisite (Neon).**

**Files:**
- Create: `lib/auth.ts`, `lib/auth-client.ts`, `lib/db/auth-schema.ts` (CLI-generated), `lib/email.ts`, `lib/throttle.ts`, `app/api/auth/[...all]/route.ts`, `app/[locale]/sign-in/{page.tsx,SignInForm.tsx}`, `app/[locale]/account/{page.tsx,PasskeyList.tsx}`, `features/account/{queries.ts,actions.ts,types.ts}`, `lib/throttle.test.ts`, `lib/email.test.ts`, `drizzle/0001_*.sql`
- Modify: `lib/db/schema.ts` (re-export auth schema; add `.references()` to every user FK with the delete rule from §5.3; add `auth_throttle` table), `tests/helpers/fixtures.ts` (`makeUser`), `package.json` (`better-auth@1.7.29`, `@better-auth/passkey@1.7.29`, `resend`), `.env.example` (`BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `AUTH_RP_ID`, `RESEND_API_KEY`, `EMAIL_FROM`)

**Interfaces (Produces):**

```ts
// lib/auth.ts  (no "server-only", no path aliases: the CLI imports it)
export const auth: ReturnType<typeof betterAuth>;
export type AuthMethod = "email_otp" | "passkey";
export type AppSession = { user: { id: string; email: string; role: "user" | "admin" }; session: { id: string; authMethod: AuthMethod } };
// lib/email.ts
export function normalizeEmail(raw: string): string;                 // trim + lower-case
export function sendSignInCode(email: string, code: string): Promise<void>;
// lib/throttle.ts
export function checkAndCount(db: Db, key: string, limit: number, windowSec: number, now?: Date): Promise<{ allowed: boolean; retryAfterSec: number }>;
// features/account/queries.ts
export function countPasskeys(db: Db, userId: string): Promise<number>;
```

Configuration decided here: `emailAndPassword` disabled; `emailOTP({ otpLength: 6, expiresIn: 300, allowedAttempts: 3, storeOTP: "hashed" })`; passkey plugin with `rpID` from `AUTH_RP_ID`; `advanced.database.generateId: "uuid"`; `rateLimit: { enabled: true, storage: "database" }` with stricter custom rules for the send-code and verify-code paths; `user.additionalFields.role` (`input: false`, default `"user"`); `session.additionalFields.authMethod` (`input: false`); `deleteUser` not enabled. Per-email caps via `lib/throttle.ts` inside `sendVerificationOTP` and before verification: **5 sends per 15 min, 10 verifies per 15 min, keyed on the normalised email**. Email send is not awaited; it is kept alive with `after()`.

- [ ] **Step 1: Spike and gate (do first, throw the spike away).** Confirm against the installed 1.7.29 and current docs: (a) import paths for `emailOTP` and `@better-auth/passkey`; (b) a reliable server-side way to set `session.authMethod` at session creation for each sign-in path; (c) that the Drizzle adapter accepts a `drizzle-orm/node-postgres` instance. **If (b) cannot be done reliably, STOP and report to Hassan** — §5.5 depends on it; do not substitute "user has a passkey".
- [ ] **Step 2: Write failing tests:**

```ts
// lib/email.test.ts
expect(normalizeEmail("  Anna@Example.COM ")).toBe("anna@example.com");
it("logs the code and sends nothing when RESEND_API_KEY is unset and NODE_ENV=development")
it("throws when RESEND_API_KEY is unset and NODE_ENV=production")
// lib/throttle.test.ts (PGlite)
it("allows 5 calls then blocks the 6th within the window, with retryAfterSec > 0")
it("allows again after the window has passed")           // pass `now`
it("counts keys independently")
```

- [ ] **Step 3:** Implement `lib/email.ts`, `lib/throttle.ts` (+ `auth_throttle(key text pk, count int, window_start timestamptz)`), `lib/auth.ts`. Generate the auth schema with the Better Auth CLI into `lib/db/auth-schema.ts`, add user FK references, `db:generate`, `db:migrate`. Tests PASS.
- [ ] **Step 4:** Route handler, `lib/auth-client.ts`, sign-in page: primary button "Sign in with passkey" (with conditional UI/autofill where supported), secondary "Email me a code" → code entry. Sign-in calls go through the client, not server actions. The response to "send code" is identical whether or not the email has an account. After a first email-code sign-in, offer "Add a passkey" (skippable). Redirect target = `safeNext(next)`.
- [ ] **Step 5:** `/account`: list passkeys (name, created, last used), add, rename, remove, sign out, sign out other sessions. Rules for `role = admin` (enforce server-side): adding a passkey requires `authMethod === "passkey"`; removing the last passkey is refused.
- [ ] **Step 6: Verify manually** (`pnpm dev:marketplace`): sign in as `" Test@Example.com "` then as `test@example.com` → same account (one row in `user`); the code appears in the console; `session.auth_method` is `email_otp`; add a passkey, sign out, sign in with it → `auth_method` is `passkey`; the `verification` row does not contain the plain code.
- [ ] **Step 7: Commit** `feat(marketplace): passwordless sign-in with email code and passkeys`.

---

### Task 5: Authorization module and route gate

**Files:**
- Create: `lib/authz-core.ts`, `lib/authz.ts`, `lib/authz-core.test.ts`
- Modify: `proxy.ts`

**Interfaces:**
- Consumes: `AppSession`, `Db`, `safeNext`, `localePath`, fixtures.
- Produces:

```ts
// lib/authz-core.ts (no next/* imports; unit-testable)
export const ROLE_RANK: Record<VendorRole, number>;                         // staff 1, manager 2, owner 3
export function hasRole(role: VendorRole, min: VendorRole): boolean;
export function resolveVendorCtx(db: Db, userId: string): Promise<(VendorCtx & { vendorStatus: VendorStatus }) | null>;
export function isPlatformAdmin(s: AppSession | null): boolean;             // role admin AND authMethod passkey
// lib/authz.ts ("server-only"; wraps the above with redirects)
export function getSession(): Promise<AppSession | null>;
export function requireUser(locale: Locale): Promise<AppSession>;                              // else redirect /{locale}/sign-in?next=
export function requireVendorMember(locale: Locale, min?: VendorRole): Promise<VendorCtx & { vendorStatus: VendorStatus }>; // no vendor -> /{locale}/sell; insufficient role -> notFound()
export function requirePlatformAdmin(locale: Locale): Promise<AdminCtx>;                       // role!=admin -> notFound(); admin on email_otp -> /{locale}/sign-in?reason=passkey-required
```

- [ ] **Step 1: Write failing tests:**

```ts
expect(hasRole("manager","staff")).toBe(true);
expect(hasRole("staff","manager")).toBe(false);
it("resolveVendorCtx returns null for a user with no membership")
it("resolveVendorCtx returns the vendor of the user, never another vendor's")   // two vendors, two users
expect(isPlatformAdmin({ user:{ role:"admin" }, session:{ authMethod:"email_otp" } })).toBe(false);
expect(isPlatformAdmin({ user:{ role:"admin" }, session:{ authMethod:"passkey" } })).toBe(true);
expect(isPlatformAdmin({ user:{ role:"user"  }, session:{ authMethod:"passkey" } })).toBe(false);
expect(isPlatformAdmin(null)).toBe(false);
```

- [ ] **Step 2:** Implement; PASS.
- [ ] **Step 3:** Extend `proxy.ts`: for `/{locale}/vendor`, `/{locale}/admin`, `/{locale}/account` and below, if `getSessionCookie(request)` (from `better-auth/cookies`) is absent, redirect to `/{locale}/sign-in?next=<path+search>`. Presence check only; a comment says so.
- [ ] **Step 4: Verify:** signed out, `curl -sI http://localhost:3003/en/admin` → 307 to `/en/sign-in?next=%2Fen%2Fadmin`.
- [ ] **Step 5: Commit** `feat(marketplace): authorization module and proxy gate`.

---

### Task 6: Vendor onboarding and profile

**Files:**
- Create: `features/vendors/{schemas.ts,types.ts,queries.ts,service.ts,actions.ts,service.test.ts}`, `app/[locale]/sell/{page.tsx,CreateVendorForm.tsx}`, `app/[locale]/vendor/{layout.tsx,page.tsx,StatusBanner.tsx}`, `app/[locale]/vendor/profile/{page.tsx,ProfileForm.tsx,ServiceAreas.tsx}`

**Interfaces (Produces, `features/vendors/service.ts`):**

```ts
export function createVendor(db: Db, ctx: BuyerCtx, input: CreateVendorInput): Promise<Result<{ vendorId: string; slug: string }>>; // status draft + owner membership + optional first area, one transaction
export function updateVendorProfile(db: Db, ctx: VendorCtx, input: UpdateVendorInput): Promise<Result>;   // min role manager; slug change only if vendorCan(status,"editSlug")
export function submitForReview(db: Db, ctx: VendorCtx): Promise<Result>;                                   // owner only; guarded UPDATE on expected status; audit event vendor.submitted
export function addServiceArea(db: Db, ctx: VendorCtx, input: ServiceAreaInput): Promise<Result<{ id: string }>>;
export function removeServiceArea(db: Db, ctx: VendorCtx, areaId: string): Promise<Result>;                 // WHERE id AND vendor_id
export function writeAudit(tx: Db, e: { actorId: string; actorEmail: string; action: string; entityType: string; entityId: string; metadata?: unknown }): Promise<void>;
```

`CreateVendorInput` (zod): `displayName` 2–80, `slug` (`isValidSlug`), `description` ≤ 2000, `timezone` (must be in `Intl.supportedValuesOf("timeZone")`), `locale`, `worksOnSite: boolean`, `area?` required when `worksOnSite` (`country` ISO-2, `city` 1–80, `postalCode?`, `radiusKm?` 1–200). `city_key` is computed with `cityKey()` on every write.

- [ ] **Step 1: Write failing tests** `service.test.ts` (PGlite):

```ts
it("createVendor creates a draft vendor with the caller as owner")
it("createVendor refuses a second vendor for the same user")                       // ok:false
it("createVendor returns field:'slug' when the slug is taken")                     // pre-check
it("createVendor maps a unique-violation race on slug to field:'slug', not a throw") // insert the rival row inside a mocked pre-check gap, or call twice with Promise.all and expect exactly one ok
it("createVendor requires an area when worksOnSite is true")
it("updateVendorProfile by staff is refused")
it("updateVendorProfile cannot change the slug of an approved vendor")
it("submitForReview moves draft -> pending_review and writes an audit event")
it("submitForReview by a manager is refused")
it("submitForReview on an approved vendor changes nothing")
it("removeServiceArea cannot remove another vendor's area")
```

- [ ] **Step 2:** Implement schemas, service, queries (`getVendorForPanel(db, vendorId)`), actions (each: `requireVendorMember`/`requireUser` → zod parse → service → `revalidatePath`). PASS.
- [ ] **Step 3:** Pages. `/sell`: signed out → explains and links to sign-in with `next`; signed in with a vendor → redirect to `/vendor`; else the form (slug auto-suggested from name via `slugify`, editable). `/vendor` layout calls `requireVendorMember`; `StatusBanner` text per status (rejected shows `review_note`). `/vendor/profile`: form disabled when `!vendorCan(status,"editProfile")`; "Submit for review" visible to owner in `draft`/`rejected`.
- [ ] **Step 4: Verify manually:** create a vendor, submit, see "pending review". **Commit** `feat(marketplace): vendor onboarding and profile`.

---

### Task 7: Categories and admin shell

**Files:**
- Create: `features/categories/{schemas.ts,types.ts,queries.ts,service.ts,actions.ts,service.test.ts}`, `app/[locale]/admin/{layout.tsx,page.tsx}`, `app/[locale]/admin/categories/{page.tsx,CategoryForm.tsx,CategoryRow.tsx}`

**Interfaces (Produces):**

```ts
// service.ts — every mutation takes AdminCtx and writes an audit event in the same transaction
export function createCategory(db: Db, ctx: AdminCtx, input: CategoryInput): Promise<Result<{ id: string }>>;  // parent must be top-level (depth 2 max)
export function updateCategory(db: Db, ctx: AdminCtx, id: string, input: CategoryInput): Promise<Result>;
export function setCategoryActive(db: Db, ctx: AdminCtx, id: string, active: boolean): Promise<Result>;
export function reorderCategories(db: Db, ctx: AdminCtx, orderedIds: string[]): Promise<Result>;
export function deleteCategory(db: Db, ctx: AdminCtx, id: string): Promise<Result>;                         // refused if it has children or listings
// queries.ts
export type CategoryNode = { id: string; slug: string; name: string; icon: string | null; active: boolean; children: CategoryNode[] };
export function getCategoryTree(db: Db, locale: Locale, opts?: { activeOnly?: boolean }): Promise<CategoryNode[]>;
export function listLeafCategories(db: Db, locale: Locale): Promise<{ id: string; label: string }[]>;        // label "Home › Plumbing"; active leaves only
export function isLeaf(db: Db, categoryId: string): Promise<boolean>;
```

- [ ] **Step 1: Write failing tests:**

```ts
it("refuses a child of a child (depth 3)")
it("refuses delete when the category has listings")
it("refuses delete when the category has children")
it("getCategoryTree(activeOnly) hides an inactive parent together with its children")
it("listLeafCategories excludes parents that have children")
it("every mutation writes exactly one audit event with the admin's email")
it("falls back to the 'en' name when a translation for the locale is missing")
```

- [ ] **Step 2:** Implement; PASS. `admin/layout.tsx` calls `requirePlatformAdmin`; `admin/page.tsx` shows placeholder counts (filled in Task 11). Categories page: tree, create/edit dialog (slug, `en` name, description, icon, parent), activate switch, up/down reorder, delete with AlertDialog.
- [ ] **Step 3: Commit** `feat(marketplace): category tree and admin shell`.

---

### Task 8: Vendor listings

**Files:**
- Create: `features/listings/{schemas.ts,types.ts,queries.ts,service.ts,actions.ts,service.test.ts}`, `app/[locale]/vendor/listings/{page.tsx,new/page.tsx,[id]/page.tsx,ListingForm.tsx,MediaEditor.tsx,ListingRowActions.tsx}`

**Interfaces (Produces):**

```ts
export function createListing(db: Db, ctx: VendorCtx, input: ListingInput): Promise<Result<{ id: string }>>;   // min role manager; category must be an active leaf; kind fixed "service"
export function updateListing(db: Db, ctx: VendorCtx, id: string, input: ListingInput): Promise<Result>;
export function setListingStatus(db: Db, ctx: VendorCtx, id: string, to: "draft" | "published" | "paused" | "archived"): Promise<Result>; // never from/to "removed"
export function replaceListingMedia(db: Db, ctx: VendorCtx, id: string, media: MediaInput[]): Promise<Result>;  // max 12, exactly one cover when non-empty
export function listVendorListings(db: Db, vendorId: string): Promise<VendorListingRow[]>;                       // excludes archived
export function getVendorListing(db: Db, vendorId: string, id: string): Promise<ListingWithMedia | null>;
```

`ListingInput` (zod): `title` 3–120, `slug` (`isValidSlug`), `summary` ≤ 200, `description` ≤ 5000, `categoryId` uuid, `priceModel`, `priceFrom`/`priceTo` entered as decimal strings and converted with `Math.round(x*100)` to `*_minor` (cross-field rules mirror the DB CHECKs), `currency` (3 letters, default `EUR`), `delivery`, `durationMin?` 5–1440. Every service function refuses when `!vendorCan(vendorStatus, "manageListings")`.

- [ ] **Step 1: Write failing tests:**

```ts
it("vendor A cannot update, publish, archive or edit media of vendor B's listing")   // each returns ok:false and the row is unchanged
it("staff cannot create or edit listings")
it("refuses a non-leaf or inactive category")
it("refuses any change while the vendor is suspended")
it("a vendor cannot move a listing out of 'removed'")
it("archiving keeps the row and its bookings; the slug stays taken")
it("converts '45.50' to 4550 minor units")
it("replaceListingMedia with two covers is refused")
it("duplicate slug within the vendor returns field:'slug'; the same slug under another vendor is fine")
```

- [ ] **Step 2:** Implement; PASS. Pages: list with status badge and a "category inactive" note where relevant; form; media editor (URL, alt, cover radio, order); publish/pause/archive actions. On a non-approved vendor, a published listing shows the hint "Goes live when your business is approved".
- [ ] **Step 3: Commit** `feat(marketplace): vendor listing management`.

---

### Task 9: Public browsing

**Files:**
- Create: `features/listings/public-queries.ts`, `features/listings/public-queries.test.ts`, `features/vendors/public-queries.ts`, `app/[locale]/page.tsx` (replace placeholder), `app/[locale]/c/[categorySlug]/page.tsx`, `app/[locale]/v/[vendorSlug]/page.tsx`, `app/[locale]/v/[vendorSlug]/[listingSlug]/page.tsx`, `components/ListingCard.tsx`, `components/SiteHeader.tsx`

**Interfaces (Produces):**

```ts
export function publicListingCondition(): SQL;   // the one SQL form of isPubliclyVisible (listing published, vendor approved, category + parent active)
export function listRecentPublicListings(db: Db, locale: Locale, limit: number): Promise<PublicListingCard[]>;
export function listPublicListingsByCategory(db: Db, locale: Locale, categorySlug: string, opts: { country?: string; city?: string }): Promise<PublicListingCard[] | null>; // null = unknown/inactive category; a parent aggregates its active children
export function getPublicListing(db: Db, vendorSlug: string, listingSlug: string): Promise<PublicListingDetail | null>;
export function getPublicVendor(db: Db, vendorSlug: string): Promise<PublicVendor | null>;   // approved only
```

- [ ] **Step 1: Write failing tests:**

```ts
it("returns only listings that are published AND vendor approved AND category active AND parent active")  // one fixture per failing condition
it("a published listing appears the moment its vendor is approved")
it("city filter: 'zurich', 'Zürich' and ' ZURICH ' all match a vendor area entered as 'Zürich'")
it("city filter excludes an onsite listing whose vendor has no area in that city")
it("city filter includes remote and both listings regardless of area")
it("a parent category page aggregates its children's listings")
it("getPublicListing returns null for a suspended vendor's listing")
it("getPublicVendor returns null for a draft vendor")
```

- [ ] **Step 2:** Implement; PASS. Pages use plain shadcn cards, no visual identity work. Unknown slugs → `notFound()`. Images: plain `<img>` with explicit width/height, cover eager, others lazy (as Bookable). Header shows sign-in / account, "Sell on …" link, and "Vendor panel" when the user has a vendor.
- [ ] **Step 3: Commit** `feat(marketplace): public category, vendor and listing pages`.

---

### Task 10: Booking requests

**Files:**
- Create: `features/bookings/{schemas.ts,types.ts,queries.ts,service.ts,actions.ts,service.test.ts}`, `app/[locale]/v/[vendorSlug]/[listingSlug]/book/{page.tsx,BookingForm.tsx}`, `app/[locale]/account/bookings/page.tsx`, `app/[locale]/vendor/bookings/{page.tsx,BookingActions.tsx}`

**Interfaces (Produces):**

```ts
export function createBooking(db: Db, ctx: BuyerCtx, input: CreateBookingInput): Promise<Result<{ bookingId: string }>>;
export function transitionBookingAsVendor(db: Db, ctx: VendorCtx, bookingId: string, to: BookingStatus): Promise<Result>;
export function cancelBookingAsBuyer(db: Db, ctx: BuyerCtx, bookingId: string): Promise<Result>;
export function listVendorBookings(db: Db, vendorId: string, status?: BookingStatus): Promise<VendorBookingRow[]>;
export function listBuyerBookings(db: Db, buyerId: string): Promise<BuyerBookingRow[]>;
```

`CreateBookingInput`: `listingId` uuid, `preferredDate` (`YYYY-MM-DD`, not in the past **in the vendor's timezone**), `preferredTime?` (`HH:mm`), `notes?` ≤ 1000, `contactPhone?` ≤ 30, `idempotencyKey` uuid (generated once when the form mounts). `createBooking`, in one transaction: load listing + vendor; require public visibility and `vendorCan(status,"receiveRequests")`; refuse if the buyer is a member of that vendor; snapshot title/price fields; insert; on `bookings_idempotency_uq` violation return the existing booking's id as `ok:true`. Transitions are a single guarded `UPDATE … WHERE id AND vendor_id|buyer_id AND status = <from> RETURNING id`; zero rows → `ok:false`.

- [ ] **Step 1: Write failing tests:**

```ts
it("creates a pending booking with vendor_id taken from the listing and a price snapshot")
it("the same idempotency key twice yields one row and the same bookingId both times")
it("refuses a listing that is not publicly visible")              // draft listing, suspended vendor, inactive category
it("refuses when the buyer is a member of the listing's vendor")
it("refuses a date before today in the vendor's timezone")
it("vendor A cannot transition vendor B's booking")
it("buyer A cannot cancel buyer B's booking")
it("vendor: pending->confirmed ok; pending->completed refused; completed->cancelled refused")
it("a stale transition (status already changed) updates nothing and returns ok:false")
it("a suspended vendor can still confirm, decline, complete and cancel existing bookings")
it("a buyer can cancel a confirmed booking of a suspended vendor")
it("staff can transition bookings")
```

- [ ] **Step 2:** Implement; PASS. Book page requires a signed-in user (`requireUser`, `next` back to the form). Vendor inbox: tabs by status, newest first, action buttons only for transitions allowed by `canTransitionBooking`. Buyer page: own requests with cancel where allowed. Times are displayed with the vendor's timezone label.
- [ ] **Step 3: Commit** `feat(marketplace): booking requests end to end`.

---

### Task 11: Platform admin and admin CLI

**Files:**
- Create: `features/admin/{types.ts,queries.ts,service.ts,actions.ts,service.test.ts}`, `app/[locale]/admin/vendors/{page.tsx,VendorReviewActions.tsx}`, `app/[locale]/admin/listings/page.tsx`, `app/[locale]/admin/users/page.tsx`, `app/[locale]/admin/audit/page.tsx`, `scripts/admin.ts`, `scripts/admin.test.ts`
- Modify: `app/[locale]/admin/page.tsx` (real counts)

**Interfaces (Produces):**

```ts
export function reviewVendor(db: Db, ctx: AdminCtx, vendorId: string, to: "approved" | "rejected" | "suspended", note?: string): Promise<Result>; // uses canTransitionVendor(…, "admin"); note required for rejected and suspended; sets reviewed_by/at; audit vendor.<to>
export function moderateListing(db: Db, ctx: AdminCtx, listingId: string, op: "remove" | "restore"): Promise<Result>;                                 // remove: any -> removed; restore: removed -> paused; audit
export function getAdminCounts(db: Db): Promise<{ vendorsPending: number; vendors: number; listings: number; users: number }>;
export function listVendorsForAdmin(db: Db, status?: VendorStatus): Promise<AdminVendorRow[]>;
export function searchListingsForAdmin(db: Db, q: string): Promise<AdminListingRow[]>;
export function listUsersForAdmin(db: Db): Promise<AdminUserRow[]>;          // email, role, vendor slug, created, passkey count
export function listAuditEvents(db: Db, limit: number): Promise<AuditRow[]>;  // newest first
// scripts/admin.ts
export function grantAdmin(db: Db, email: string): Promise<Result>;          // normalised email; user must exist AND have >= 1 passkey; never inserts a user; audit admin.granted
export function revokeAdmin(db: Db, email: string): Promise<Result>;         // audit admin.revoked
```

- [ ] **Step 1: Write failing tests:**

```ts
it("approve: pending_review -> approved, sets reviewed_by, writes audit vendor.approved")
it("reject without a note is refused")
it("approve on a draft vendor is refused")                      // not an allowed transition
it("suspend then reinstate returns to approved")
it("restore puts a removed listing on 'paused', never 'published'")
it("audit row and status change commit together")               // force the audit insert to fail -> status unchanged
it("grantAdmin refuses an email with no user and creates no row")
it("grantAdmin refuses a user with zero passkeys")
it("grantAdmin promotes a user with a passkey and writes admin.granted")
it("grantAdmin treats ' Admin@Example.com ' and 'admin@example.com' as the same user")
```

- [ ] **Step 2:** Implement; PASS. Every action starts with `requirePlatformAdmin`. `scripts/admin.ts` CLI: `tsx --env-file=.env.local scripts/admin.ts grant|revoke <email>`, prints the result, exit code 1 on refusal.
- [ ] **Step 3: Verify manually:** sign in, add a passkey, `pnpm -F marketplace admin:grant <your email>`; with an email-code session `/en/admin` sends you to sign-in with the passkey notice; with a passkey session it opens. Approve the vendor from Task 6; its published listing appears on `/en`.
- [ ] **Step 4: Commit** `feat(marketplace): platform admin and admin grant CLI`.

---

### Task 12: Seed, README, final gate

**Files:**
- Create: `scripts/seed.ts`, `apps/marketplace/README.md`
- Modify: `.env.example`, repo `.claude/CLAUDE.md` (add the app to Overview, Commands, ports, and the ESLint note)

- [ ] **Step 1:** `scripts/seed.ts`: refuses with exit code 1 when `NODE_ENV === "production"`. Idempotent (select-then-write). Starter tree with `en` names — Home (Plumbing, Electrical, Cleaning, Painting), Wellness & Beauty (Hair, Massage, Personal training), Lessons (Languages, Music, School tutoring), Events (Photography, DJ & music, Catering), Professional (Design, Translation, Legal & admin). Three demo vendors across different parents (one approved with on-site + remote listings, one pending review, one draft) with Unsplash image URLs.
- [ ] **Step 2:** README: what it is, honest scope and the known gaps list from §5.8 verbatim in substance, setup, env vars, the migrate-only rule, how to become admin, the test approach.
- [ ] **Step 3: Full manual loop** on a migrated + seeded Neon database: buyer signs in with a code → requests a seeded listing → vendor (second account) confirms → buyer sees "confirmed" → admin suspends the vendor → listing disappears from `/en`, the buyer can still cancel.
- [ ] **Step 4: Gate:** `pnpm check` green for the whole monorepo; `pnpm -F marketplace build` green with **no** env file present; `git status` shows nothing under `apps/booking-service`.
- [ ] **Step 5: Commit** `docs(marketplace): seed, README and repo docs`.

A Playwright smoke test of the Step 3 loop is desirable but not part of this plan's gate: the passkey step needs a virtual authenticator set up in the root Playwright config, which is its own small piece of work to schedule with spec 2.
