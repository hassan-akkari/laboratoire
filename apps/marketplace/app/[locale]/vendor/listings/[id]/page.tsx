import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { listLeafCategories } from "@/features/categories/queries";
import { getVendorListing } from "@/features/listings/queries";
import { isPubliclyVisible } from "@/features/listings/visibility";
import { getVendorForPanel } from "@/features/vendors/queries";
import { vendorCan } from "@/features/vendors/status";
import { requireVendorMember } from "@/lib/authz";
import { getDb } from "@/lib/db/client";
import { isLocale } from "@/lib/i18n";
import { ListingForm } from "../ListingForm";
import { ListingRowActions } from "../ListingRowActions";
import { MediaEditor } from "../MediaEditor";

export const metadata: Metadata = { title: "Edit listing" };

function minorToDecimal(minor: number | null): string {
  if (minor === null) return "";
  const whole = Math.floor(minor / 100);
  const cents = String(minor % 100).padStart(2, "0");
  return `${whole}.${cents}`;
}

export default async function EditListingPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  if (!isLocale(locale)) notFound();
  const ctx = await requireVendorMember(locale);
  const db = getDb();
  const panel = await getVendorForPanel(db, ctx.vendorId);
  // The URL id is only ever looked up together with the session's vendor id.
  const found = await getVendorListing(db, ctx.vendorId, id);
  if (!panel || !found) notFound();
  const { listing, media, categoryActive } = found;
  const categories = await listLeafCategories(db, locale);

  const canEdit =
    ctx.role !== "staff" &&
    listing.status !== "removed" &&
    vendorCan(panel.vendor.status, "manageListings");
  const visible = isPubliclyVisible({
    listingStatus: listing.status,
    vendorStatus: panel.vendor.status,
    categoryActive,
    parentActive: null,
  });

  return (
    <main className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold">{listing.title}</h1>
          <Badge variant={listing.status === "published" ? "default" : "secondary"}>
            {listing.status}
          </Badge>
        </div>
        {!categoryActive ? (
          <p className="text-sm text-muted-foreground">
            Category inactive: this listing is hidden until you choose another category.
          </p>
        ) : null}
        {listing.status === "published" && categoryActive && !visible ? (
          <p className="text-sm text-muted-foreground">Goes live when your business is approved</p>
        ) : null}
        {listing.status === "removed" ? (
          <p className="text-sm text-muted-foreground">
            This listing was removed by our team and cannot be changed.
          </p>
        ) : null}
        <ListingRowActions
          locale={locale}
          listingId={listing.id}
          status={listing.status}
          canEdit={canEdit}
        />
      </header>
      <ListingForm
        locale={locale}
        listingId={listing.id}
        categories={categories}
        canEdit={canEdit}
        values={{
          title: listing.title,
          slug: listing.slug,
          summary: listing.summary ?? "",
          description: listing.description ?? "",
          categoryId: listing.categoryId,
          priceModel: listing.priceModel,
          priceFrom: minorToDecimal(listing.priceFromMinor),
          priceTo: minorToDecimal(listing.priceToMinor),
          currency: listing.currency,
          delivery: listing.delivery,
          durationMin: listing.durationMin === null ? "" : String(listing.durationMin),
        }}
      />
      <section className="flex flex-col gap-4 border-t pt-6">
        <h2 className="text-lg font-semibold">Images</h2>
        <MediaEditor locale={locale} listingId={listing.id} media={media} canEdit={canEdit} />
      </section>
    </main>
  );
}
