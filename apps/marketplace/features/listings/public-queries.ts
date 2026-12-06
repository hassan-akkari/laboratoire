import { alias } from "drizzle-orm/pg-core";
import { and, asc, desc, eq, inArray, ne, or, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import {
  categories,
  listingMedia,
  listings,
  serviceAreas,
  vendors,
} from "@/lib/db/schema";
import type { Locale } from "@/lib/i18n";
import { cityKey, isValidSlug } from "@/lib/slug";

export const PUBLIC_LIST_LIMIT = 48;
const MORE_FROM_VENDOR_LIMIT = 4;
const MAX_CITY_LENGTH = 80;

/** Parent of the listing's category; joined by every public query. */
export const parentCategory = alias(categories, "parent_category");

/**
 * The SQL form of `isPubliclyVisible`: listing published, vendor approved,
 * category active, parent (if any) not inactive. Queries using it must join
 * vendors, categories and `parentCategory` (left join).
 */
export function publicListingCondition(): SQL {
  return and(
    eq(listings.status, "published"),
    eq(vendors.status, "approved"),
    eq(categories.active, true),
    sql`${parentCategory.active} IS DISTINCT FROM false`,
  ) as SQL;
}

/** Explicit allow-list: nothing else is ever selected for a public card. */
export type PublicListingCard = {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  priceModel: (typeof listings.$inferSelect)["priceModel"];
  priceFromMinor: number | null;
  priceToMinor: number | null;
  currency: string;
  delivery: (typeof listings.$inferSelect)["delivery"];
  vendorSlug: string;
  vendorName: string;
  coverUrl: string | null;
  coverAlt: string | null;
};

export type PublicListingMedia = { url: string; alt: string | null; isCover: boolean };

export type PublicListingDetail = {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  description: string | null;
  priceModel: PublicListingCard["priceModel"];
  priceFromMinor: number | null;
  priceToMinor: number | null;
  currency: string;
  delivery: PublicListingCard["delivery"];
  durationMin: number | null;
  vendorSlug: string;
  vendorName: string;
  media: PublicListingMedia[];
  moreFromVendor: PublicListingCard[];
};

const cardColumns = {
  id: listings.id,
  slug: listings.slug,
  title: listings.title,
  summary: listings.summary,
  priceModel: listings.priceModel,
  priceFromMinor: listings.priceFromMinor,
  priceToMinor: listings.priceToMinor,
  currency: listings.currency,
  delivery: listings.delivery,
  vendorSlug: vendors.slug,
  vendorName: vendors.displayName,
  coverUrl: listingMedia.url,
  coverAlt: listingMedia.alt,
};

/** Card query with every join the public condition needs. Caller adds where/order/limit. */
export function selectPublicCards(db: Db) {
  return db
    .select(cardColumns)
    .from(listings)
    .innerJoin(vendors, eq(vendors.id, listings.vendorId))
    .innerJoin(categories, eq(categories.id, listings.categoryId))
    .leftJoin(parentCategory, eq(parentCategory.id, categories.parentId))
    .leftJoin(
      listingMedia,
      and(eq(listingMedia.listingId, listings.id), eq(listingMedia.isCover, true)),
    );
}

const newestFirst = [desc(listings.createdAt), asc(listings.id)] as const;

export async function listRecentPublicListings(
  db: Db,
  _locale: Locale,
  limit: number,
): Promise<PublicListingCard[]> {
  const n = Math.min(Math.max(Math.trunc(limit) || 0, 1), PUBLIC_LIST_LIMIT);
  return selectPublicCards(db)
    .where(publicListingCondition())
    .orderBy(...newestFirst)
    .limit(n);
}

/**
 * Country is exactly two letters (stored upper-case); city is bounded and goes
 * through the same `cityKey` normalisation used when service areas are saved.
 */
function areaFilter(opts: { country?: string; city?: string }): SQL | undefined {
  const country =
    opts.country && /^[A-Za-z]{2}$/.test(opts.country) ? opts.country.toUpperCase() : undefined;
  const rawCity = opts.city && opts.city.length <= MAX_CITY_LENGTH ? opts.city : undefined;
  const key = rawCity ? cityKey(rawCity) : undefined;
  if (!country && !key) return undefined;
  const area = sql`exists (select 1 from ${serviceAreas} where ${and(
    eq(serviceAreas.vendorId, listings.vendorId),
    country ? eq(serviceAreas.country, country) : undefined,
    key ? eq(serviceAreas.cityKey, key) : undefined,
  )})`;
  return or(inArray(listings.delivery, ["remote", "both"]), area);
}

export async function listPublicListingsByCategory(
  db: Db,
  _locale: Locale,
  categorySlug: string,
  opts: { country?: string; city?: string },
): Promise<PublicListingCard[] | null> {
  if (!isValidSlug(categorySlug)) return null;
  const [cat] = await db
    .select({ id: categories.id, active: categories.active, parentActive: parentCategory.active })
    .from(categories)
    .leftJoin(parentCategory, eq(parentCategory.id, categories.parentId))
    .where(eq(categories.slug, categorySlug))
    .limit(1);
  if (!cat || !cat.active || cat.parentActive === false) return null;

  return selectPublicCards(db)
    .where(
      and(
        publicListingCondition(),
        or(eq(categories.id, cat.id), eq(categories.parentId, cat.id)),
        areaFilter(opts),
      ),
    )
    .orderBy(...newestFirst)
    .limit(PUBLIC_LIST_LIMIT);
}

export async function getPublicListing(
  db: Db,
  vendorSlug: string,
  listingSlug: string,
): Promise<PublicListingDetail | null> {
  if (!isValidSlug(vendorSlug) || !isValidSlug(listingSlug)) return null;
  const [row] = await db
    .select({
      id: listings.id,
      slug: listings.slug,
      title: listings.title,
      summary: listings.summary,
      description: listings.description,
      priceModel: listings.priceModel,
      priceFromMinor: listings.priceFromMinor,
      priceToMinor: listings.priceToMinor,
      currency: listings.currency,
      delivery: listings.delivery,
      durationMin: listings.durationMin,
      vendorSlug: vendors.slug,
      vendorName: vendors.displayName,
    })
    .from(listings)
    .innerJoin(vendors, eq(vendors.id, listings.vendorId))
    .innerJoin(categories, eq(categories.id, listings.categoryId))
    .leftJoin(parentCategory, eq(parentCategory.id, categories.parentId))
    .where(
      and(publicListingCondition(), eq(vendors.slug, vendorSlug), eq(listings.slug, listingSlug)),
    )
    .limit(1);
  if (!row) return null;

  const media = await db
    .select({ url: listingMedia.url, alt: listingMedia.alt, isCover: listingMedia.isCover })
    .from(listingMedia)
    .where(eq(listingMedia.listingId, row.id))
    .orderBy(desc(listingMedia.isCover), asc(listingMedia.sortOrder), asc(listingMedia.id))
    .limit(20);

  const moreFromVendor = await selectPublicCards(db)
    .where(
      and(publicListingCondition(), eq(vendors.slug, vendorSlug), ne(listings.id, row.id)),
    )
    .orderBy(...newestFirst)
    .limit(MORE_FROM_VENDOR_LIMIT);

  return { ...row, media, moreFromVendor };
}
