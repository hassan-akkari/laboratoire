import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { listVendorListings } from "@/features/listings/queries";
import { isPubliclyVisible } from "@/features/listings/visibility";
import { getVendorForPanel } from "@/features/vendors/queries";
import { vendorCan } from "@/features/vendors/status";
import { requireVendorMember } from "@/lib/authz";
import { getDb } from "@/lib/db/client";
import { formatPrice } from "@/lib/format";
import { isLocale, localePath } from "@/lib/i18n";
import { ListingRowActions } from "./ListingRowActions";

export const metadata: Metadata = { title: "Listings" };

export default async function VendorListingsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const ctx = await requireVendorMember(locale);
  const db = getDb();
  const panel = await getVendorForPanel(db, ctx.vendorId);
  if (!panel) notFound();
  const rows = await listVendorListings(db, ctx.vendorId);

  // The service still enforces roles and status; this only shapes the UI.
  const canEdit = ctx.role !== "staff" && vendorCan(panel.vendor.status, "manageListings");

  return (
    <main className="flex flex-col gap-6">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Listings</h1>
        {canEdit ? (
          <Link href={localePath(locale, "/vendor/listings/new")} className="underline">
            New listing
          </Link>
        ) : null}
      </header>
      {rows.length === 0 ? (
        <p className="text-muted-foreground">You have no listings yet.</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-md border">
          {rows.map((r) => {
            const visible = isPubliclyVisible({
              listingStatus: r.status,
              vendorStatus: panel.vendor.status,
              categoryActive: r.categoryActive,
              parentActive: null,
            });
            return (
              <li key={r.id} className="flex flex-col gap-2 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={localePath(locale, `/vendor/listings/${r.id}`)}
                    className="font-medium underline"
                  >
                    {r.title}
                  </Link>
                  <Badge variant={r.status === "published" ? "default" : "secondary"}>
                    {r.status}
                  </Badge>
                  <span className="text-sm text-muted-foreground">{formatPrice(r, locale)}</span>
                </div>
                {!r.categoryActive ? (
                  <p className="text-sm text-muted-foreground">
                    Category inactive: this listing is hidden until you choose another category.
                  </p>
                ) : null}
                {r.status === "published" && r.categoryActive && !visible ? (
                  <p className="text-sm text-muted-foreground">
                    Goes live when your business is approved
                  </p>
                ) : null}
                <ListingRowActions
                  locale={locale}
                  listingId={r.id}
                  status={r.status}
                  canEdit={canEdit}
                />
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
