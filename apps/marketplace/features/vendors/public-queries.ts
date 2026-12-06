import { asc, and, eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { listings, serviceAreas, vendors } from "@/lib/db/schema";
import {
  PUBLIC_LIST_LIMIT,
  publicListingCondition,
  selectPublicCards,
  type PublicListingCard,
} from "@/features/listings/public-queries";
import { isValidSlug } from "@/lib/slug";

/** Explicit allow-list: no contact details, review data, status or ids. */
export type PublicVendor = {
  slug: string;
  displayName: string;
  tagline: string | null;
  description: string | null;
  logoUrl: string | null;
  coverUrl: string | null;
  areas: { country: string; city: string }[];
  listings: PublicListingCard[];
};

/** Approved vendors only; the listing list goes through the public condition. */
export async function getPublicVendor(db: Db, vendorSlug: string): Promise<PublicVendor | null> {
  if (!isValidSlug(vendorSlug)) return null;
  const [vendor] = await db
    .select({
      id: vendors.id,
      slug: vendors.slug,
      displayName: vendors.displayName,
      tagline: vendors.tagline,
      description: vendors.description,
      logoUrl: vendors.logoUrl,
      coverUrl: vendors.coverUrl,
    })
    .from(vendors)
    .where(and(eq(vendors.slug, vendorSlug), eq(vendors.status, "approved")))
    .limit(1);
  if (!vendor) return null;

  const areas = await db
    .select({ country: serviceAreas.country, city: serviceAreas.city })
    .from(serviceAreas)
    .where(eq(serviceAreas.vendorId, vendor.id))
    .orderBy(asc(serviceAreas.country), asc(serviceAreas.city))
    .limit(20);

  const cards = await selectPublicCards(db)
    .where(and(publicListingCondition(), eq(listings.vendorId, vendor.id)))
    .orderBy(asc(listings.title), asc(listings.id))
    .limit(PUBLIC_LIST_LIMIT);

  return {
    slug: vendor.slug,
    displayName: vendor.displayName,
    tagline: vendor.tagline,
    description: vendor.description,
    logoUrl: vendor.logoUrl,
    coverUrl: vendor.coverUrl,
    areas,
    listings: cards,
  };
}
