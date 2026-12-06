import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { listPasskeys } from "@/features/account/queries";
import { requireUser } from "@/lib/authz";
import { getDb } from "@/lib/db/client";
import { isLocale, localePath } from "@/lib/i18n";
import { PasskeyList } from "./PasskeyList";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();

  const session = await requireUser(locale);

  const passkeys = await listPasskeys(getDb(), session.user.id);
  const isAdmin = session.user.role === "admin";

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-8 p-6">
      <header>
        <h1 className="text-2xl font-semibold">Account</h1>
        <p className="text-muted-foreground">{session.user.email}</p>
      </header>
      <Link href={localePath(locale, "/account/bookings")} className="underline">
        My booking requests
      </Link>
      <PasskeyList
        passkeys={passkeys}
        // Mirrors the server rules in createAuth so the UI explains them; the server still enforces.
        canAdd={!isAdmin || session.session.authMethod === "passkey"}
        canRemoveLast={!isAdmin}
        signedOutPath={localePath(locale, "/")}
      />
    </main>
  );
}
