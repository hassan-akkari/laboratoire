import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getVendorForPanel } from "@/features/vendors/queries";
import { requireVendorMember } from "@/lib/authz";
import { getDb } from "@/lib/db/client";
import { isLocale, localePath } from "@/lib/i18n";
import { StatusBanner } from "./StatusBanner";

export const metadata: Metadata = { title: "Vendor dashboard" };

export default async function VendorHomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const ctx = await requireVendorMember(locale);
  const panel = await getVendorForPanel(getDb(), ctx.vendorId);
  if (!panel) notFound();
  const { vendor } = panel;

  return (
    <main className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold">{vendor.displayName}</h1>
        <p className="text-muted-foreground">/{vendor.slug}</p>
      </header>
      <StatusBanner status={vendor.status} reviewNote={vendor.reviewNote} />
      <Link href={localePath(locale, "/vendor/profile")} className="underline">
        Edit profile
      </Link>
      <Link href={localePath(locale, "/vendor/bookings")} className="underline">
        Booking requests
      </Link>
    </main>
  );
}
