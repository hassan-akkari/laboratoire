import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getVendorCounts, getVendorForPanel } from "@/features/vendors/queries";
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
  const db = getDb();
  // Both reads are scoped by the vendor id from the session context.
  const panel = await getVendorForPanel(db, ctx.vendorId);
  if (!panel) notFound();
  const counts = await getVendorCounts(db, ctx.vendorId);
  const { vendor } = panel;

  const tiles = [
    { label: "Published listings", value: counts.listings.published, href: "/vendor/listings" },
    { label: "Draft listings", value: counts.listings.draft, href: "/vendor/listings" },
    { label: "Paused listings", value: counts.listings.paused, href: "/vendor/listings" },
    { label: "Removed by our team", value: counts.listings.removed, href: "/vendor/listings" },
    {
      label: "Pending booking requests",
      value: counts.pendingBookings,
      href: "/vendor/bookings?status=pending",
    },
  ];

  return (
    <main className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold">{vendor.displayName}</h1>
        <p className="text-muted-foreground">/{vendor.slug}</p>
      </header>
      <StatusBanner status={vendor.status} reviewNote={vendor.reviewNote} />
      <dl className="grid gap-4 sm:grid-cols-3">
        {tiles.map((c) => (
          <div key={c.label} className="rounded-lg border p-4">
            <dt className="text-sm text-muted-foreground">
              <Link href={localePath(locale, c.href)} className="underline">
                {c.label}
              </Link>
            </dt>
            <dd className="text-2xl font-semibold">{c.value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-muted-foreground">
        Archived listings ({counts.listings.archived}) are not shown in the listings page.
      </p>
    </main>
  );
}
