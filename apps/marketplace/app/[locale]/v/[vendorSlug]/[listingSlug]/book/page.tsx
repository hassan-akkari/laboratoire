import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { SiteHeader } from "@/components/SiteHeader";
import { getVendorTimezone } from "@/features/bookings/queries";
import { todayInZone } from "@/features/bookings/schemas";
import { getPublicListing } from "@/features/listings/public-queries";
import { getSession } from "@/lib/authz";
import { dbReady, getDb } from "@/lib/db/client";
import { formatPrice } from "@/lib/format";
import { isLocale, localePath } from "@/lib/i18n";
import { BookingForm } from "./BookingForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Request a booking" };

export default async function BookPage({
  params,
}: {
  params: Promise<{ locale: string; vendorSlug: string; listingSlug: string }>;
}) {
  const { locale, vendorSlug, listingSlug } = await params;
  if (!isLocale(locale)) notFound();
  if (!dbReady) notFound();

  const session = await getSession();
  if (!session) {
    // Come back to this form after signing in.
    const here = localePath(locale, `/v/${vendorSlug}/${listingSlug}/book`);
    redirect(`${localePath(locale, "/sign-in")}?next=${encodeURIComponent(here)}`);
  }

  const db = getDb();
  const listing = await getPublicListing(db, vendorSlug, listingSlug);
  if (!listing) notFound();
  const timezone = (await getVendorTimezone(db, vendorSlug)) ?? "UTC";

  return (
    <>
      <SiteHeader locale={locale} />
      <main className="mx-auto flex max-w-xl flex-col gap-6 p-6">
        <header className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">Request a booking</h1>
          <p className="font-medium">{listing.title}</p>
          <p className="text-muted-foreground">
            {listing.vendorName} · {formatPrice(listing, locale)}
          </p>
          <p className="text-sm text-muted-foreground">
            This sends a request. The vendor confirms or declines it; nothing is charged.
          </p>
        </header>
        <BookingForm
          locale={locale}
          listingId={listing.id}
          initialKey={randomUUID()}
          minDate={todayInZone(new Date(), timezone)}
          timezone={timezone}
        />
      </main>
    </>
  );
}
