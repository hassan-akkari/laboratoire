import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getVendorForPanel } from "@/features/vendors/queries";
import { vendorCan } from "@/features/vendors/status";
import { requireVendorMember } from "@/lib/authz";
import { getDb } from "@/lib/db/client";
import { isLocale } from "@/lib/i18n";
import { StatusBanner } from "../StatusBanner";
import { ProfileForm } from "./ProfileForm";
import { ServiceAreas } from "./ServiceAreas";

export const metadata: Metadata = { title: "Vendor profile" };

export default async function VendorProfilePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const ctx = await requireVendorMember(locale);
  const panel = await getVendorForPanel(getDb(), ctx.vendorId);
  if (!panel) notFound();
  const { vendor, areas } = panel;

  // The service still enforces roles and status; these flags only shape the UI.
  const canEdit = ctx.role !== "staff" && vendorCan(vendor.status, "editProfile");
  const canSubmit =
    ctx.role === "owner" && (vendor.status === "draft" || vendor.status === "rejected");

  return (
    <main className="flex flex-col gap-8">
      <h1 className="text-2xl font-semibold">Profile</h1>
      <StatusBanner status={vendor.status} reviewNote={vendor.reviewNote} />
      <ProfileForm
        locale={locale}
        profile={{
          displayName: vendor.displayName,
          slug: vendor.slug,
          tagline: vendor.tagline,
          description: vendor.description,
          timezone: vendor.timezone,
          contactEmail: vendor.contactEmail,
          contactPhone: vendor.contactPhone,
          websiteUrl: vendor.websiteUrl,
          instagramUrl: vendor.instagramUrl,
        }}
        timezones={Intl.supportedValuesOf("timeZone")}
        canEdit={canEdit}
        canEditSlug={vendorCan(vendor.status, "editSlug")}
        canSubmit={canSubmit}
      />
      <ServiceAreas locale={locale} areas={areas} canEdit={canEdit} />
    </main>
  );
}
