import Link from "next/link";
import { notFound } from "next/navigation";
import { ListingCard } from "@/components/ListingCard";
import { buttonVariants } from "@/components/ui/button";
import { SiteHeader } from "@/components/SiteHeader";
import { getPublicListing } from "@/features/listings/public-queries";
import { dbReady, getDb } from "@/lib/db/client";
import { formatPrice } from "@/lib/format";
import { isLocale, localePath } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const DELIVERY_LABEL = { onsite: "On site", remote: "Remote", both: "On site or remote" } as const;

export default async function ListingPage({
  params,
}: {
  params: Promise<{ locale: string; vendorSlug: string; listingSlug: string }>;
}) {
  const { locale, vendorSlug, listingSlug } = await params;
  if (!isLocale(locale)) notFound();
  if (!dbReady) notFound();
  const listing = await getPublicListing(getDb(), vendorSlug, listingSlug);
  if (!listing) notFound();

  return (
    <>
      <SiteHeader locale={locale} />
      <main className="mx-auto flex max-w-4xl flex-col gap-6 p-6">
        {listing.media.length > 0 ? (
          <ul className="grid gap-3 sm:grid-cols-2">
            {listing.media.map((m) => (
              <li key={m.url}>
                <img
                  src={m.url}
                  alt={m.alt ?? ""}
                  width={800}
                  height={500}
                  loading={m.isCover ? "eager" : "lazy"}
                  className="aspect-[8/5] w-full rounded-md object-cover"
                />
              </li>
            ))}
          </ul>
        ) : null}
        <header className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">{listing.title}</h1>
          <Link
            href={localePath(locale, `/v/${listing.vendorSlug}`)}
            className="text-muted-foreground underline"
          >
            {listing.vendorName}
          </Link>
        </header>
        <p className="text-lg font-medium">{formatPrice(listing, locale)}</p>
        <p className="text-sm text-muted-foreground">
          {DELIVERY_LABEL[listing.delivery]}
          {listing.durationMin ? ` · ${listing.durationMin} min` : ""}
        </p>
        <Link
          href={localePath(locale, `/v/${listing.vendorSlug}/${listing.slug}/book`)}
          className={cn(buttonVariants(), "self-start")}
        >
          Request a booking
        </Link>
        {listing.summary ? <p>{listing.summary}</p> : null}
        {listing.description ? <p className="whitespace-pre-line">{listing.description}</p> : null}
        {listing.moreFromVendor.length > 0 ? (
          <section className="flex flex-col gap-4">
            <h2 className="text-xl font-semibold">More from {listing.vendorName}</h2>
            <ul className="grid gap-4 sm:grid-cols-2">
              {listing.moreFromVendor.map((l) => (
                <li key={l.id}>
                  <ListingCard listing={l} locale={locale} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </main>
    </>
  );
}
