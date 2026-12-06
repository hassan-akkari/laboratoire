import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { listAuditEvents } from "@/features/admin/queries";
import { requirePlatformAdmin } from "@/lib/authz";
import { getDb } from "@/lib/db/client";
import { isLocale } from "@/lib/i18n";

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
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b">
              <th className="py-2 pr-4">When (UTC)</th>
              <th className="py-2 pr-4">Actor</th>
              <th className="py-2 pr-4">Action</th>
              <th className="py-2">Entity</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id} className="border-b">
                <td className="py-2 pr-4">{e.createdAt.toISOString().replace("T", " ").slice(0, 19)}</td>
                <td className="py-2 pr-4">{e.actorEmail}</td>
                <td className="py-2 pr-4">{e.action}</td>
                <td className="py-2 font-mono text-xs">
                  {e.entityType} {e.entityId}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
