# Security

## Secrets
- No credentials live in this repository. Each app ships an `.env.example` with placeholder values
  (`apps/docs`, `apps/web-next`, `apps/booking-service`); real values live in git-ignored `.env.local`
  files and in each Vercel project's environment settings.
- Variable names are listed in [`docs/PROJECT_BRAIN.md`](docs/PROJECT_BRAIN.md#environments).

## Live surfaces
- `itshassan.it` (`apps/docs`): static pages, no login.
- `admin.itshassan.it` (`apps/web-next`): admin area behind an iron-session sealed cookie
  (`ADMIN_SESSION_SECRET`, bcrypt-hashed password). The Cal.com webhook is checked by HMAC
  (`CAL_WEBHOOK_SECRET`), and public APIs accept allow-listed origins only.
- `bookable.itshassan.it` (`apps/booking-service`): public catalogue and booking requests; its admin
  area uses its own iron-session secret.
- The booking demo parked in `apps/web-next/app/(booking-demo)/` is **MVP only** (in-memory orders,
  unencrypted cookie). It is not meant for real users.

## Database
- The Neon Postgres database is shared between apps (table prefixes keep them apart).
  Schema changes go through `db:generate` → review the SQL → `db:migrate`. Never `db:push`.

## Reporting
Please do not open a public issue for a vulnerability. Use GitHub's
[private vulnerability reporting](https://github.com/hassan-akkari/laboratoire/security/advisories/new)
or write through [itshassan.it](https://itshassan.it). If a secret was ever exposed, it is rotated first.
