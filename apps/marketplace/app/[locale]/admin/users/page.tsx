import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { listUsersForAdmin } from "@/features/admin/queries";
import { requirePlatformAdmin } from "@/lib/authz";
import { getDb } from "@/lib/db/client";
import { isLocale } from "@/lib/i18n";

export const metadata: Metadata = { title: "Users" };

export default async function AdminUsersPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  await requirePlatformAdmin(locale);
  const rows = await listUsersForAdmin(getDb());

  return (
    <main className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Users</h1>
      <p className="text-sm text-muted-foreground">
        Admin access is granted from the command line only.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b">
              <th className="py-2 pr-4">Email</th>
              <th className="py-2 pr-4">Role</th>
              <th className="py-2 pr-4">Vendor</th>
              <th className="py-2 pr-4">Passkeys</th>
              <th className="py-2">Joined</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.id} className="border-b">
                <td className="py-2 pr-4">{u.email}</td>
                <td className="py-2 pr-4">
                  <Badge variant={u.role === "admin" ? "default" : "outline"}>{u.role}</Badge>
                </td>
                <td className="py-2 pr-4">{u.vendorSlug ? `/${u.vendorSlug}` : "-"}</td>
                <td className="py-2 pr-4">{u.passkeys}</td>
                <td className="py-2">{u.createdAt.toISOString().slice(0, 10)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
