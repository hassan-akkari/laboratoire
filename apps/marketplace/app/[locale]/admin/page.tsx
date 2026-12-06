import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getAdminCounts } from "@/features/admin/queries";
import { requirePlatformAdmin } from "@/lib/authz";
import { getDb } from "@/lib/db/client";
import { isLocale } from "@/lib/i18n";

export const metadata: Metadata = { title: "Admin" };

export default async function AdminHomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  await requirePlatformAdmin(locale);
  const counts = await getAdminCounts(getDb());
  const tiles = [
    { label: "Vendors awaiting review", value: counts.vendorsPending },
    { label: "Vendors", value: counts.vendors },
    { label: "Listings", value: counts.listings },
    { label: "Users", value: counts.users },
  ];
  return (
    <main className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Admin</h1>
      <dl className="grid gap-4 sm:grid-cols-4">
        {tiles.map((c) => (
          <div key={c.label} className="rounded-lg border p-4">
            <dt className="text-sm text-muted-foreground">{c.label}</dt>
            <dd className="text-2xl font-semibold">{c.value}</dd>
          </div>
        ))}
      </dl>
    </main>
  );
}
