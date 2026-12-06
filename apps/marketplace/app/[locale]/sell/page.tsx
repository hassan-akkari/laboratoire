import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { getSession } from "@/lib/authz";
import { resolveVendorCtx } from "@/lib/authz-core";
import { getDb } from "@/lib/db/client";
import { isLocale, localePath } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { CreateVendorForm } from "./CreateVendorForm";

export const metadata: Metadata = { title: "Sell on the marketplace" };

export default async function SellPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();

  const session = await getSession();

  if (!session) {
    // Return here after sign-in, not to the account area.
    const next = encodeURIComponent(localePath(locale, "/sell"));
    return (
      <main className="mx-auto flex max-w-xl flex-col gap-4 p-6">
        <h1 className="text-2xl font-semibold">Sell on the marketplace</h1>
        <p className="text-muted-foreground">
          Create a vendor account, describe your business and the area you
          serve, then submit it for review. Sign in to get started.
        </p>
        <Link
          href={`${localePath(locale, "/sign-in")}?next=${next}`}
          className={cn(buttonVariants(), "self-start")}
        >
          Sign in to continue
        </Link>
      </main>
    );
  }

  const existing = await resolveVendorCtx(getDb(), session.user.id);
  if (existing) redirect(localePath(locale, "/vendor"));

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-6 p-6">
      <header>
        <h1 className="text-2xl font-semibold">Create your vendor account</h1>
        <p className="text-muted-foreground">
          You can edit everything later. Nothing is public until it is reviewed.
        </p>
      </header>
      <CreateVendorForm locale={locale} timezones={Intl.supportedValuesOf("timeZone")} />
    </main>
  );
}
