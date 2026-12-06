import Link from "next/link";
import { getSession } from "@/lib/authz";
import { resolveVendorCtx } from "@/lib/authz-core";
import { dbReady, getDb } from "@/lib/db/client";
import { localePath, t, type Locale } from "@/lib/i18n";

export async function SiteHeader({ locale }: { locale: Locale }) {
  // Without a database there is no session to read; show the signed-out header.
  const session = dbReady ? await getSession() : null;
  const vendor = session ? await resolveVendorCtx(getDb(), session.user.id) : null;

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
