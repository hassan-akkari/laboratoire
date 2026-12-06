import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { listLeafCategories } from "@/features/categories/queries";
import { getVendorForPanel } from "@/features/vendors/queries";
import { vendorCan } from "@/features/vendors/status";
import { requireVendorMember } from "@/lib/authz";
import { getDb } from "@/lib/db/client";
import { isLocale } from "@/lib/i18n";
import { EMPTY_LISTING } from "@/features/listings/formState";
import { ListingForm } from "../ListingForm";

export const metadata: Metadata = { title: "New listing" };

export default async function NewListingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const ctx = await requireVendorMember(locale, "manager");
  const db = getDb();
  const panel = await getVendorForPanel(db, ctx.vendorId);
  if (!panel) notFound();
  const categories = await listLeafCategories(db, locale);

  return (
    <main className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">New listing</h1>
      <ListingForm
        locale={locale}
        values={EMPTY_LISTING}
        categories={categories}
        canEdit={vendorCan(panel.vendor.status, "manageListings")}
      />
    </main>
  );
}
