import { isPlatformAdmin } from "@laboratoire/auth";
import Link from "next/link";
import { connection } from "next/server";
import { getSession } from "@/lib/authz";
import { resolveVendorCtx } from "@/lib/authz-core";
import { dbReady, getDb } from "@/lib/db/client";
import { localePath, t, type Locale } from "@/lib/i18n";

/** Rendered once, by the locale layout, above every page. */
export async function SiteHeader({ locale }: { locale: Locale }) {
  // Always rendered per request: the links depend on who is signed in, so no
  // page under this header may be prerendered, with or without a database.
  await connection();
  // Without a database there is no session to read; show the signed-out header.
  const session = dbReady ? await getSession() : null;
  const vendor = session ? await resolveVendorCtx(getDb(), session.user.id) : null;
  // Only role admin on a passkey session; an admin on an email-code session is
  // sent to sign in with the passkey when they open /admin (lib/authz.ts).
  const admin = isPlatformAdmin(session);

  return (
    <header className="border-b">
      <nav className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 p-4">
        <Link href={localePath(locale, "/")} className="font-semibold">
          {t(locale, "app.name")}
        </Link>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <Link href={localePath(locale, "/sell")} className="underline">
            Sell on {t(locale, "app.name")}
          </Link>
          {vendor ? (
            <Link href={localePath(locale, "/vendor")} className="underline">
              Vendor panel
            </Link>
          ) : null}
          {admin ? (
            <Link href={localePath(locale, "/admin")} className="underline">
              Admin
            </Link>
          ) : null}
          {session ? (
            <Link href={localePath(locale, "/account")} className="underline">
              Account
            </Link>
          ) : (
            <Link href={localePath(locale, "/sign-in")} className="underline">
              {t(locale, "nav.signIn")}
            </Link>
          )}
        </div>
      </nav>
    </header>
  );
}
