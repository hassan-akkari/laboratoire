import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAdminCounts, listAuditEvents } from "@/features/admin/queries";
import { requirePlatformAdmin } from "@/lib/authz";
import { getDb } from "@/lib/db/client";
import { isLocale, localePath } from "@/lib/i18n";
import { AuditTable } from "./AuditTable";

export const metadata: Metadata = { title: "Admin" };

const RECENT_AUDIT = 10;

export default async function AdminHomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  await requirePlatformAdmin(locale);
  const db = getDb();
  const [counts, recent] = await Promise.all([
    getAdminCounts(db),
    listAuditEvents(db, RECENT_AUDIT),
  ]);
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
      <section className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-lg font-semibold">Recent audit events</h2>
          <Link href={localePath(locale, "/admin/audit")} className="text-sm underline">
            Full audit log
          </Link>
        </div>
        <AuditTable rows={recent} />
      </section>
    </main>
  );
}
