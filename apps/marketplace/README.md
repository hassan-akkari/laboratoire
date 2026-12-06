# Marketplace

Foundations of a multi-vendor service marketplace: vendors list services, buyers send booking requests, vendors confirm or decline, and a platform admin reviews vendors and moderates listings. Next.js 16 (App Router), Drizzle ORM on Postgres (Neon in mind), passwordless sign-in through the workspace package [`@laboratoire/auth`](../../packages/auth/README.md).

This is a showcase and a base for later specs, not a product. **Nothing here has been run in a browser or against a real database yet** (see "Not yet verified live"). Design: `docs/superpowers/specs/2026-11-29-marketplace-foundations-design.md`. Plan: `docs/superpowers/plans/2026-11-29-marketplace-foundations.md`.

## Scope

In: sign-in with an email code and passkeys; vendor onboarding (create, profile, service areas, submit for review); categories (two levels, admin-managed); vendor listings with price models and image URLs; public pages (home, category, vendor, listing); booking requests with status transitions for the buyer and the vendor; a platform-admin area (vendor review, listing moderation, categories, users, audit log); an admin-grant command and a development seed.

### Known gaps

Stated up front, not hidden:

- **No payments.** A booking request is a request; no money moves.
- **No slot inventory.** A request carries a preferred date and optional time; nothing stops two buyers asking for the same slot.
- **Images are URLs.** Listing media are `https://` URLs typed in by the vendor; there is no upload, no hosting and no check that the URL serves an image.
- **Single-language UI.** English only; the locale prefix (`/en`) and the translation tables are in place for later.
- **No member invitations.** A user belongs to at most one vendor and is its owner; there is no way yet to add managers or staff through the UI.
- **No CAPTCHA** on the send-code form; only rate limits protect it.
- **No account deletion.** Users are never hard-deleted; there is no erasure or anonymisation path.
- **No re-review** when an approved vendor edits its profile or listings.
- **Email-code recovery:** a compromised mailbox compromises a non-admin account. Admins additionally need a passkey session, but a mailbox is still the recovery path for everyone else.

## Setup

Requires Node 24 and pnpm 10 (see the repo root `.claude/CLAUDE.md`). From the repo root:

```bash
pnpm -w install --frozen-lockfile
cp apps/marketplace/.env.example apps/marketplace/.env.local   # then fill it in
```

Environment variables (`apps/marketplace/.env.local`, git-ignored; nothing is needed to build). An empty value (`NAME=`) counts as unset.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Pooled Postgres connection string (app runtime). Without it (read from the code, not run): the home page shows a "not configured" message; category, vendor, listing and booking-request pages answer 404; `/sign-in` and `/sell` render, but sending a code or anything else that reaches the auth endpoints fails on the first database query; `/account`, `/vendor` and `/admin` redirect to sign-in when there is no session cookie (the proxy check) and fail on the session lookup when there is one. The site header shows the signed-out links. |
| `DATABASE_URL_UNPOOLED` | Direct connection string for `drizzle-kit` migrations and the Better Auth CLI. |
| `BETTER_AUTH_SECRET` | At least 32 random characters; generate one (`openssl rand -base64 32`). **Empty in `.env.example` on purpose.** Whenever `DATABASE_URL` is set, `lib/auth.ts` throws at load if this is missing or shorter than 32 characters (in any `NODE_ENV`), so every page and endpoint that uses auth fails with an error naming the variable, never its value. Without `DATABASE_URL` (`next build`, the Better Auth CLI with no env) it is not checked, and an unset value is replaced by a random per-process secret, not Better Auth's public default. Tested in `lib/auth-env.test.ts`. |
| `BETTER_AUTH_URL` | Public base URL; unset or empty falls back to `http://localhost:3003`. |
| `AUTH_RP_ID` | Passkey relying-party id: the bare domain, no scheme or port (`localhost` in development). Passkeys are bound to it, so choose the production domain before real users register passkeys. |
| `RESEND_API_KEY`, `EMAIL_FROM` | Email delivery. Empty key in development prints sign-in codes to the server console; in production the console mailer throws, so email sign-in does not work without a key. |

Then:

```bash
pnpm -F marketplace db:migrate    # apply the committed migrations
pnpm -F marketplace db:seed       # optional, development only (see the warning below)
pnpm dev:marketplace              # http://localhost:3003 (redirects to /en)
```

> **`db:seed` writes demo data to whatever `DATABASE_URL` points at.** Its only production guard is `NODE_ENV=production`; it does not look at the database. A development shell with a production or shared `DATABASE_URL` in `.env.local` would seed that database. Check the variable before running it.

### Migrate-only rule

**This app needs its own database.** Never point `DATABASE_URL` or `DATABASE_URL_UNPOOLED` at Bookable's database (or any other app's): the migrations create tables named `user`, `session`, `account`, `verification` and `bookings`, names another app may already use, and the seed writes demo rows. A separate Neon project or branch is the expected setup.

Schema changes go through generated SQL migrations: `pnpm -F marketplace db:generate` writes a file under `drizzle/`, you read it, and `pnpm -F marketplace db:migrate` applies it. **Never use `drizzle-kit push`**, and there is deliberately no script for it. Migrations stay additive once real data exists. The auth tables are generated by the Better Auth CLI (`pnpm -F marketplace auth:generate`) and are not hand-edited; their CHECK constraints are in the hand-written migration `drizzle/0002_auth_checks.sql`.

### The seed

`pnpm -F marketplace db:seed` (`scripts/seed.ts`) inserts the starter category tree (5 parents, 16 children, English names) and three demo vendors: one approved with an on-site and a remote published listing (plus a draft listing), one pending review, one draft. It inserts only rows that are missing, never updates, deletes or truncates anything, never creates an admin or sets a role, and refuses with exit code 1 when `NODE_ENV=production`. Demo owners are ordinary users on `@example.com` addresses, a reserved domain with no mailboxes. In development you can still sign in as one, because the console mailer prints the code to the server console; that is the way to try the vendor side with seeded data. Image URLs are `https://images.unsplash.com/...` and have not been checked to still resolve.

### How to become admin

There is no web path to admin, no environment list and no seed. The first admin signs in normally, adds a passkey on `/account`, and is then promoted from a terminal:

```bash
pnpm -F marketplace admin:grant you@example.com
pnpm -F marketplace admin:revoke you@example.com
```

`grant` refuses unless the user already exists and already has at least one passkey, never creates a user, and writes an `admin.granted` audit event. After the grant the admin must sign in again **with the passkey**: an email-code session is not accepted by the admin area. `scripts/admin.ts` is the only code that changes `user.role`.

## Tests

```bash
pnpm -F marketplace test          # vitest
pnpm -F @laboratoire/auth test
pnpm -F marketplace typecheck
pnpm -F marketplace lint
pnpm -F marketplace build         # works with no env file
```

Approach: business rules are plain functions with unit tests (price formatting, visibility, vendor and booking status transitions, slugs, locale redirect, auth gate, safe `next`). Everything that touches the database runs against **PGlite** (in-process Postgres) with the real generated migrations applied (`tests/helpers/testDb.ts`), so constraints, foreign keys and `WHERE` clauses are exercised, not mocked. The Better Auth wiring is tested through `auth.api` and `auth.handler` on PGlite with a fake mailer (`lib/auth.integration.test.ts`). `tests/use-server-exports.test.ts` fails if a `"use server"` file exports anything but async functions, a mistake that typecheck, lint and build do not catch. There are no browser tests.

## Not yet verified live

**NOTHING in this app has been run in a browser or against a real Postgres/Neon database.** Behaviour is proven by PGlite tests, typecheck, lint and build only. Unverified, from the build log:

- Passkey sign-in and registration, `lastUsedAt` on passkeys, conditional UI (autofill), and the `/account` passkey list.
- Email delivery through Resend (the mailer is tested against a mock).
- The node-postgres runtime path (`lib/db/client.ts`, a `Pool`), including the `SELECT ... FOR UPDATE` row lock in the throttle store (the concurrency test cannot fail on single-connection PGlite), the pool's idle-client `error` listener against a real dropped connection (tested with a stand-in emitter only), and the development cache that keeps one pool across hot reloads.
- Applying `drizzle/*.sql` to Neon (`db:migrate`), and the seed entry point (`db:seed`).
- The admin CLI entry point (`scripts/admin.ts`) against a real database.
- Cookie attributes, session validation on a live request, origin/CSRF behaviour of server actions and of the Better Auth endpoints.
- All public pages, the site header (rendered once by the locale layout on every page, with the Admin link only for an admin on a passkey session), the category filter form, and `getSession` with a live database.
- Vendor area: `/sell`, `/vendor` (navigation and counts), `/vendor/profile`, `FormData` handling, the redirect after creating a vendor, listing pages, listing forms, the media editor and row actions.
- Form echo after a failed save on every form (listing, media, booking, `/sell`, vendor profile, service areas, category dialog): the whitelists are unit-tested, the remount-with-typed-values behaviour has never been seen in a browser.
- Booking pages, idempotency-key persistence across a failed submit, and the sign-in `?next=` round trip, including the admin passkey notice and the return to `/admin` after a passkey sign-in.
- Admin area: all pages (including the recent audit events on `/admin`), the dialogs, the activate `Switch` (`requestSubmit`), the category delete dialog, and note retention on screen.
- Seed image URLs.

**First thing to run once a database exists** (the plan's Step 3, skipped here because no database exists):

- [ ] `.env.local` filled in, pointing at this app's own database (never Bookable's); `pnpm -F marketplace db:migrate`, then `pnpm -F marketplace db:seed`.
- [ ] `pnpm dev:marketplace`; open `/en`: categories and the seeded approved vendor's two listings show; the pending and draft vendors' do not.
- [ ] Buyer signs in with an email code (code appears in the server console without a Resend key); the session cookie is httpOnly, SameSite set, and marked https-only when served over https.
- [ ] Buyer requests a seeded listing; submit twice and after Back to check the idempotency key; the request appears under `/account/bookings` as pending.
- [ ] Vendor (the approved seeded owner `demo-owner-home@example.com`, signed in with the code printed to the server console) confirms it; the buyer sees "confirmed".
- [ ] First admin: sign in, add a passkey on `/account`, run `admin:grant`, open `/admin` while still on the email-code session (expect the sign-in page with the passkey notice), sign in with the passkey and land on `/admin`; the header then shows "Admin".
- [ ] Admin suspends the vendor: its listings disappear from `/en`, and the buyer can still cancel the confirmed booking.
- [ ] Vendor and category forms (`/sell`, `/vendor/profile` and its service areas, `/admin/categories`): submit an invalid value (for example a reserved slug) and check that every typed value survives.
- [ ] Start with `DATABASE_URL` set and `BETTER_AUTH_SECRET` empty: any page that reads the session should fail with an error naming `BETTER_AUTH_SECRET`.

On `localhost` every browser shares one client IP, so the three sign-ins of this loop (buyer, vendor, admin) share the IP limit of 3 code sends and 3 code checks per minute: wait a minute between accounts or expect a 429.

A Playwright smoke test of this loop is desirable but needs a virtual passkey authenticator set up in the root Playwright config; it belongs to the next spec.

## Known deviations from the spec and plan

- **Auth tables use `timestamp` without time zone**, as generated by the Better Auth CLI. Spec 5.3 asks for `timestamptz` everywhere. Kept because hand-editing the generated tables was ruled out (the same section forbids it, and regenerating would revert edits). Expiry is written and compared in JavaScript, so it is self-consistent. Fixing it later is one additive migration altering column types. Domain tables use `timestamptz`.
- **One-time code length is 8**, not the 6 in the plan. With 6 digits, 3 attempts per code and 5 sends per 15 minutes (15 guesses per 15 minutes) the guess budget was about 1,440 per day against 1,000,000 combinations; 8 digits cuts the chance per guess a hundredfold.
- **Prices are parsed exactly from strings** (digits, optional `.` and at most two decimals; anything else is rejected), not by `Math.round(x * 100)`, which misrounds some inputs and silently accepts extra decimals.
- **Media URLs must be absolute `https://` URLs**, length-bounded; the plan only said "URL". A `javascript:` or `data:` URL stored here would be rendered by the public pages.
- **Forms use native `<form>` with server actions and `useActionState`**, echoing the submitted values back on error. `react-hook-form` and the shadcn `form.tsx` were not installed.
- `createAuth` returns the inferred Better Auth type (so plugin endpoints stay typed on `auth.api`) rather than the signature in the amendment.
- The send-code cap runs in a `hooks.before` hook, not inside `sendVerificationOTP` as the plan had it, so a throttled request cannot overwrite a code the user already received.

## Deferred findings

Review findings that were accepted for later, condensed from the build log. Security-relevant first.

**Security-relevant**

- **IP rate limit falls into one shared bucket behind a multi-hop proxy (fix before launch).** Better Auth keys the limit on the client IP it resolves from the request headers; when no single client IP can be resolved (for example several proxy hops in `x-forwarded-for` with no trusted-proxy setting), all requests share one key, so one visitor's attempts count against everyone. Set `advanced.ipAddress.ipAddressHeaders` (a header the host sets with the single client address) or `advanced.ipAddress.trustedProxies` for the chosen host before launch; that needs the hosting decision.
- `/email-otp/verify-email` has no IP rule.
- Admin last-passkey rule is count-then-delete, so two concurrent removals could leave an admin with none.
- The per-email verify cap (10 per 15 minutes) and send cap (5 per 15 minutes) are keyed on the email alone, so anyone can lock sign-in by email for a victim for the rest of the window. `auth_throttle` rows are never pruned. The send cap counts before validation (a malformed email's 6th call gets a success body instead of a 400). `/email-otp/request-email-change` is not in the send paths; `createAuth` does not enable changing email, so it should be unreachable, but that is by reading, not by test. There is no test comparing the send-code response for an existing and an unknown email.
- Non-atomic read-then-write: vendor status is read and then a service area is written (a narrow race against suspension); concurrent `replaceListingMedia` can hit the one-cover index (`23505`) or exceed 12 rows (add `FOR UPDATE` on the ownership select); category depth and sibling checks are not serialised against concurrent admin edits; an idempotent replay re-runs the visibility and past-date checks before the unique lookup, so a replay after midnight or after hiding the listing returns an error instead of the existing booking; `submitForReview` can write an audit row with an empty actor email if the user row is missing.
- Audit: reject and suspend notes are not kept in audit metadata (lost on reinstate); the audit page hides metadata, so CLI grants read as self-escalation; atomicity of audit-with-change is tested only for `reviewVendor`.
- `tx as unknown as Db` casts remain in a few places (`grantAdmin`'s passkey count, vendor audit writes); the admin vendors page shows owner emails to admins.

**UX**

- Adding a passkey needs a fresh session (the passkey plugin's `freshSessionMiddleware`); on an older session the add fails and `/account` shows the library's raw message instead of telling the user to sign in again.
- Session cookies are never refreshed by activity: sessions are read in server components through `auth.api.getSession`, which cannot set cookies there, and no client code calls the session endpoint, so a user is signed out when the original cookie lifetime ends, even while active.
- `crypto.randomUUID` (the booking form's idempotency key) exists only in a secure context, so over plain http on a LAN address (not `localhost`) the booking form cannot submit.
- `drizzle.config.ts` throws without `DATABASE_URL_UNPOOLED`, even for `db:generate`, which needs no database.
- On `localhost` all sign-ins share one IP, so a manual test with three accounts hits the 3-per-minute code limits (see the note under "Not yet verified live").
- `requireUser` always sends a signed-out user back to `/en/account` after sign-in (a stale cookie loses the original path).
- Refused moderation shows no message (`moderateListingAction` returns void); the admin edit form cannot prefill or clear a category description; stale error state in the category row and form; reorder accepts a partial sibling list; archived listings are reachable only by URL; "Goes live when approved" is shown to suspended vendors; `durationMin` coercion is loose; there is no upper bound on `preferredDate`; price formatting hard-codes English "from" and "On request"; the `locale` argument of the public list queries is unused; vendor logo and cover have empty alt text and the logo loads eagerly; vendor areas are capped at 20 silently; media `<img>` is keyed by URL.
- Seed and public pages use plain `<img>`; no image-host allow-list or CSP has been configured.

**Tests and code robustness**

- No tests for `requireUser`, `requireVendorMember` and `requirePlatformAdmin` decision order (the guards in `lib/authz.ts` are only typechecked), a trailing-slash auth-gate case, a manager/staff `resolveVendorCtx` case, `updateVendorProfile` success, the zero-row branch, `addServiceArea` role refusal, the slug unique-violation mapping for listings, audit rollback atomicity for categories, top-level reorder, an action-level admin gate, or description keep-on-empty; `listings_slug_format`, `listings_price_nonneg` and quote-with-price constraints are untested.
- Two "absent from the recent list" public-query assertions depend on the 48-row limit and test order; the detail allow-list test checks one key only; an order-dependent global audit-count assertion in `admin.test.ts`; the throttle concurrency test cannot fail on single-connection PGlite; RED evidence for some tests was a module-load failure only.
- `tests/use-server-exports.test.ts` is line-based: it misses mid-line or multi-line exports, inline `"use server"` in function bodies and `export *` chains.
- Cosmetic and structure: `dialog.tsx` formatting; `DEFAULT_LOCALE` not typed as `Locale`; the `split("?")` in `proxy.ts` and an untested matcher regex; duplicated `Field` helper; `FormState` loses the `Result` union; `STATUS_TABS` and price-model lists copied by hand from DB enums; `VENDOR_TARGETS` duplicates a Task 3 table; `uniqueViolation` and `fromZod` imported across features; the form key embeds the whole echo JSON; `passkeyLastUsed` is typed with `as const` instead of `satisfies BetterAuthPlugin`; `audit_events` has an `updated_at` although it is append-only; lint prints "React version not specified"; `server-only` is out of order in `package.json`; some actions rely on the service to zod-parse; CLI `main` promises have no `catch`.
- Resolved in the final task: the `.env.example` placeholder secret (it now ships empty, so a copied file does not run with a public value).

## Security checklist

Method: the reusable pre-launch checklist from the author's vault (`jobs/Security-Checklist.md`), based on OWASP ASVS and run against this app on 2026-12-06. This is a list of what was checked and what is a gap; it is not a claim of conformance to any standard.

Reading the marks:

- `pass`: shown by this file itself (no code involved).
- `pass (unit-tested; not verified live)`: a test in this repo or a direct reading of the code proves the behaviour in PGlite or in isolation. Nothing here has been run in a browser or against a real database.
- `pass (config read; CI not observed running)`: the configuration was read and is correct as written, but the pipeline that applies it has not been seen running on this branch.
- `gap`: either not done or no evidence. Each gap says *accepted* (with why) or *fix-before-launch*.
- Evidence paths are relative to `apps/marketplace` unless they start with `packages/`.

Tally: 26 rows. 1 pass, 17 pass (unit-tested; not verified live), 1 pass (config read; CI not observed running), 7 gap, 0 n/a.

| # | Area (ASVS chapter) | Check | Result | Evidence or gap |
| --- | --- | --- | --- | --- |
| 1 | Authentication | No default, seeded or shared credentials reach production. | pass (unit-tested; not verified live) | Password login is disabled (`packages/auth/src/create-auth.ts`, `emailAndPassword.enabled: false`); the seed creates no credentials, no admin, refuses in production (`scripts/seed.test.ts`); `.env.example` ships an empty secret. |
| 2 | Authentication | Sign-in and recovery responses do not reveal whether an account exists (same message; response does not wait on work done only for real accounts). | gap | **fix-before-launch.** The email send is deferred past the response (`defer` in `create-auth.ts`) and a throttled send returns the same body as an allowed one (`lib/auth.integration.test.ts`), but no test compares the response for an existing and an unknown email; the password-reset code endpoints are now disabled paths that answer 404 and store no code (`lib/auth.integration.test.ts`, "password-reset code endpoints"). |
| 3 | Authentication | One-time codes: random from a crypto source, short expiry, single use, stored hashed, attempt-limited. | pass (unit-tested; not verified live) | Stored hashed, 8 digits, and verification capped per email: `lib/auth.integration.test.ts`. Expiry (300 s) and 3 attempts per code are configuration in `create-auth.ts` with no test of expiry or single use; the random source and single-use rule are Better Auth's own and were not verified here. |
| 4 | Authentication | Guess budget computed and written down: guesses per day ÷ code space. Per-account limits AND a daily cap. | gap | **accepted for the demo; add a daily cap before real accounts.** Budget: 5 sends per 15 minutes x 3 attempts per code = 15 guesses per 15 minutes = 1,440 per day, against 10^8 codes, about 0.0014% per day for an attacker who keeps a mailbox targeted (each new code replaces the old one). Per-email limits exist (5 sends, 10 verifications per 15 minutes) and an IP limit; there is no daily cap. |
| 5 | Authentication | Recovery is not weaker than sign-in. If recovery is "email a code", say plainly that the mailbox is the account. | pass (unit-tested; not verified live) | Recovery is the same email code as sign-in. Stated plainly under "Known gaps": a compromised mailbox compromises a non-admin account. Admin access needs a passkey session (`packages/auth/src/session.test.ts`). |
| 6 | Authentication | Highest-privilege roles need a stronger factor for the **current session** (not "the account has one"). Granting that role is out-of-band and logged. | pass (unit-tested; not verified live) | `isPlatformAdmin` (`packages/auth/src/session.test.ts`); session stamped `email_otp` / `passkey` and unknown endpoints refused (`lib/auth.integration.test.ts`, "session stamping hook"); an admin cannot add a passkey from an email-code session; grant is CLI-only and audited (`scripts/admin.test.ts`). `requirePlatformAdmin` in `lib/authz.ts` is typechecked, not unit-tested; the sign-in target it redirects an email-code admin to (passkey notice, `next=/en/admin`) and the notice allow-list are (`lib/sign-in-target.test.ts`). The last-passkey rule is count-then-delete (race, see Deferred findings). |
| 7 | Session management | Session cookie: httpOnly, Secure in production, SameSite set, server-side validated on every request, bounded lifetime, revocable (sign out everywhere). | gap | **fix-before-launch.** Cookie attributes and lifetime are Better Auth defaults that no test or browser run has inspected; `getSession` in `lib/authz.ts` validates server-side (typechecked, not run live); `signOutOtherSessions` exists in `features/account/actions.ts` and no cookie cache is configured, but revocation was never exercised. Check in a browser. |
| 8 | Session management | Secrets (session, HMAC) come from env, are long and random, never logged, never in the client bundle, never read at module load in a way that breaks builds into "allow". | pass (unit-tested; not verified live) | `resolveAuthSecret` (`lib/auth-env.ts`, tested in `lib/auth-env.test.ts`): with `DATABASE_URL` set, a missing, blank or shorter-than-32 `BETTER_AUTH_SECRET` throws at module load in every `NODE_ENV`, and the message names the variable, never the value; without a database an unset secret becomes a random per-process value, so `next build` with no env passes without "default secret" warnings. The Better Auth CLI loads the same file: with no env it generates the schema; with `DATABASE_URL` set and an empty secret it stops with that message (both run on this branch, no database contacted). Not verified: a server start against a real database. The mailer never logs a code in production (`packages/auth/src/mailer.test.ts`). |
| 9 | Authorization | Every mutation and every non-public read checks who is calling, on the server, in that function. | pass (unit-tested; not verified live) | Every exported action in `features/*/actions.ts` starts with `requireUser`, `requireVendorMember` or `requirePlatformAdmin` (read through; account actions go through Better Auth with the caller's headers); every `admin/` and `vendor/` page and the layouts call a guard. The guards themselves are typechecked, not unit-tested. |
| 10 | Authorization | Tenant or owner id is derived from the session and is part of the SQL `WHERE`. A test proves user A cannot touch user B's row. | pass (unit-tested; not verified live) | `lib/authz-core.test.ts` ("never another vendor's"); `features/listings/service.test.ts` (tenant isolation); `features/bookings/service.test.ts` (vendor A / vendor B, buyer A / buyer B); `features/vendors/service.test.ts` (`removeServiceArea`). |
| 11 | Authorization | State changes are guarded writes (`WHERE id AND owner AND status = expected`); zero rows updated is handled. | pass (unit-tested; not verified live) | `features/bookings/service.test.ts` ("a stale transition ... updates nothing and returns ok:false"); `scripts/admin.ts` guarded update; `features/admin/service.test.ts`. Exception: vendor status is read and then a service area written (narrow race, Deferred findings). |
| 12 | Authorization | Client-supplied role, price, owner or status fields are ignored or rejected. | pass (unit-tested; not verified live) | `role` and `authMethod` are `input: false` (`create-auth.ts`); booking and listing schemas carry no vendor, buyer, status or price (`features/bookings/schemas.ts`); booking price is a server-side snapshot (`features/bookings/service.test.ts`). `input: false` itself is not covered by a test. |
| 13 | Validation and business logic | One schema validates on the server for every input, even when the client already did. Lengths bounded. | pass (unit-tested; not verified live) | zod schemas per feature (`features/*/schemas.ts`), re-parsed in the services; tests in `features/*/service.test.ts`. Exception: the passkey rename in `features/account/actions.ts` only trims and does not bound the length itself. |
| 14 | Validation and business logic | Money in integer minor units; double submit creates one record (idempotency key). | pass (unit-tested; not verified live) | `*_minor` integer columns (`lib/db/schema.ts`); exact price parsing (`features/listings/service.test.ts`); same key twice gives one row, different payload refused (`features/bookings/service.test.ts`); unique constraint (`lib/db/schema.test.ts`). Key persistence across a failed submit is unverified live. |
| 15 | Web frontend | Redirect targets after sign-in are same-origin paths only (`//host`, `/\\host`, absolute URLs rejected, tested). | pass (unit-tested; not verified live) | `packages/auth/src/safe-next.test.ts`. The `?next=` round trip through the sign-in page has not been run. |
| 16 | Web frontend | User content is rendered escaped; any HTML email body escapes interpolated values. | pass (unit-tested; not verified live) | By inspection: no `dangerouslySetInnerHTML` in `app/`, `components/` or `features/`, so React escapes output; the sign-in email is plain text only (`packages/auth/src/mailer.ts`); media URLs must be `https://` (`features/listings/service.test.ts`). No rendering test. |
| 17 | API and web service | State-changing requests are protected against cross-site requests (framework action protection or token + SameSite); no state change on GET. | gap | **fix-before-launch.** Relies on Next.js server-action origin checks, Better Auth's origin handling and cookie SameSite, none tested or observed here. By reading, no GET handler changes state. Verify live. |
| 18 | API and web service | Rate limits exist where abuse costs money or access: sign-in, code send, forms that email or write. Storage shared across instances on serverless. | gap | Sign-in and code endpoints are limited per IP (database storage, `lib/auth.integration.test.ts` "IP rate limit") and per email (`lib/throttle.test.ts`). **Fix-before-launch** for booking creation, which writes rows with no rate limit; **accepted** for the signed-in vendor forms at demo scale. No CAPTCHA (accepted, in Known gaps). |
| 19 | Data protection | Only parameterised queries. No secrets or personal data in URLs, logs or error messages. | pass (unit-tested; not verified live) | Drizzle only; the one `sql.raw` is a constant slug pattern (`lib/db/schema.ts`). `?next=` carries a path only. The mailer never logs a code in production (`packages/auth/src/mailer.test.ts`). The development console mailer prints the code and the email to the server console by design. |
| 20 | Data protection | A deletion or anonymisation path exists for personal data, or its absence is a stated gap. | gap | **accepted for the demo; fix-before-launch for real users.** No account deletion or anonymisation (stated in Known gaps); user foreign keys are `restrict` (`lib/db/schema.test.ts`). |
| 21 | Configuration | Secrets only in env / host dashboard; `.env*` ignored by git; secret scan before making a repo public; rotate anything pasted into a chat. | gap | **fix-before-launch.** `.env.local` is ignored (root `.gitignore`, `apps/marketplace/.gitignore`) and `.env.example` holds no secret, but no secret scan was run on this branch. |
| 22 | Configuration | Shared databases: additive migrations only, applied by a reviewed command, never schema push. | pass (unit-tested; not verified live) | No `db:push` script (`package.json`); `db:migrate` applies generated SQL in `drizzle/`; tests apply the same files (`tests/helpers/testDb.ts`). Never applied to a real database. |
| 23 | Configuration | Dependencies with install scripts are allow-listed; lockfile committed and frozen in CI. | pass (config read; CI not observed running) | Install scripts are allow-listed in root `package.json` (`pnpm.onlyBuiltDependencies`: `@heroui/shared-utils`, `esbuild`, `msw`); the lockfile is committed and `.npmrc` sets `prefer-frozen-lockfile=true`. `.github/workflows/ci.yml` runs `pnpm install --frozen-lockfile` and `pnpm check` on every push and pull request. This branch has never been pushed, so that workflow has not run on it. It does not audit install scripts; the allow-list is pnpm's own behaviour. |
| 24 | Logging and error handling | Raw errors logged server-side; clients get generic messages. Privileged actions write an audit record in the same transaction. | pass (unit-tested; not verified live) | Audit rows written inside the transaction (`features/admin/service.test.ts` "audit row and status change commit together"; `scripts/admin.test.ts`). The CLIs (`scripts/admin.ts`, `scripts/seed.ts`) and the `pg` pool's idle-client error listener (`lib/db/client.ts`) print the error message and its code with the configured connection strings and any `postgres://` URL masked (`lib/error-text.test.ts`). Atomicity is tested for `reviewVendor` only; other services use the same pattern by reading. |
| 25 | Secure coding and architecture | Security-sensitive modules are small, pure where possible, unit-tested at their boundaries, and reviewed by someone or something other than their author. | pass (unit-tested; not verified live) | Pure cores with tests: `packages/auth/src/{email,safe-next,throttle,session,mailer}.ts`, `lib/authz-core.ts`, `lib/auth-gate.ts`. Each task was reviewed by a separate reviewer during the build (build log, not in the repo). |
| 26 | Honesty | README states known gaps. No "timing-safe", "secure", "compliant" wording without the evidence to back it. | pass | This file: Known gaps, Not yet verified live, Known deviations, Deferred findings. |

Gaps to close before real users, in order: row 7 and row 17 (one live browser pass), row 2 (response-parity test), row 18 (booking rate limit, and the IP limit's shared bucket behind a proxy, see Deferred findings), row 4 (daily cap), row 21 (secret scan), row 20 (erasure path).
