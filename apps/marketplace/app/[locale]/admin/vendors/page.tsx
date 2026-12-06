import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { listVendorsForAdmin } from "@/features/admin/queries";
import type { VendorStatus } from "@/features/vendors/status";
import { requirePlatformAdmin } from "@/lib/authz";
import { getDb } from "@/lib/db/client";
import { isLocale, localePath } from "@/lib/i18n";
import { VendorReviewActions } from "./VendorReviewActions";

export const metadata: Metadata = { title: "Vendors" };

const STATUSES: VendorStatus[] = ["pending_review", "approved", "suspended", "rejected", "draft"];

export default async function AdminVendorsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ status?: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  await requirePlatformAdmin(locale);
  const { status: raw } = await searchParams;
  const status = STATUSES.find((s) => s === raw);
  const rows = await listVendorsForAdmin(getDb(), status);

  return (
    <main className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Vendors</h1>
      <nav className="flex flex-wrap gap-3 text-sm">
        <Link href={localePath(locale, "/admin/vendors")}>All</Link>
        {STATUSES.map((s) => (
          <Link key={s} href={`${localePath(locale, "/admin/vendors")}?status=${s}`}>
            {s.replace("_", " ")}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No vendors.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {rows.map((v) => (
            <li key={v.id} className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:justify-between">
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium">{v.displayName}</span>
                  <Badge variant="outline">{v.status.replace("_", " ")}</Badge>
                </div>
                <span className="text-sm text-muted-foreground">
                  /{v.slug} · {v.ownerEmail ?? "no owner"}
                </span>
                {v.reviewNote ? <p className="text-sm">Note: {v.reviewNote}</p> : null}
              </div>
              <div className="sm:w-64">
                <VendorReviewActions locale={locale} vendorId={v.id} status={v.status} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
