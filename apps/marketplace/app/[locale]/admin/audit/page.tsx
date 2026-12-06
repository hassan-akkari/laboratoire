import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { listAuditEvents } from "@/features/admin/queries";
import { requirePlatformAdmin } from "@/lib/authz";
import { getDb } from "@/lib/db/client";
import { isLocale } from "@/lib/i18n";
import { AuditTable } from "../AuditTable";

export const metadata: Metadata = { title: "Audit log" };

export default async function AdminAuditPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  await requirePlatformAdmin(locale);
  const rows = await listAuditEvents(getDb(), 200);

  return (
    <main className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Audit log</h1>
      <p className="text-sm text-muted-foreground">The 200 most recent events, newest first.</p>
      <AuditTable rows={rows} />
    </main>
  );
}
