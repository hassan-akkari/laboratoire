import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { listPasskeys } from "@/features/account/queries";
import { auth } from "@/lib/auth";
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

  // Interim session check; the shared guards (lib/authz.ts) replace it in the authorization task.
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    const self = localePath(locale, "/account");
    redirect(`${localePath(locale, "/sign-in")}?next=${encodeURIComponent(self)}`);
  }

  const passkeys = await listPasskeys(getDb(), session.user.id);
  const isAdmin = session.user.role === "admin";

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-8 p-6">
      <header>
        <h1 className="text-2xl font-semibold">Account</h1>
        <p className="text-muted-foreground">{session.user.email}</p>
      </header>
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
