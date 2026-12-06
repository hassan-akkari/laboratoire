import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { PublicListingCard } from "@/features/listings/public-queries";
import { formatPrice } from "@/lib/format";
import { localePath, type Locale } from "@/lib/i18n";

/** All text is rendered as plain React text; the image URL is a stored https URL. */
export function ListingCard({
  listing,
  locale,
  eager = false,
}: {
  listing: PublicListingCard;
  locale: Locale;
  eager?: boolean;
}) {
  return (
    <Card className="overflow-hidden">
      {listing.coverUrl ? (
        <img
          src={listing.coverUrl}
          alt={listing.coverAlt ?? ""}
          width={640}
          height={400}
          loading={eager ? "eager" : "lazy"}
          className="aspect-[8/5] w-full object-cover"
        />
      ) : null}
      <CardHeader>
        <CardTitle>
          <Link
            href={localePath(locale, `/v/${listing.vendorSlug}/${listing.slug}`)}
            className="underline"
          >
            {listing.title}
          </Link>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-1 text-sm">
        <Link
          href={localePath(locale, `/v/${listing.vendorSlug}`)}
          className="text-muted-foreground underline"
        >
          {listing.vendorName}
        </Link>
        {listing.summary ? <p>{listing.summary}</p> : null}
        <p className="font-medium">{formatPrice(listing, locale)}</p>
      </CardContent>
    </Card>
  );
}
