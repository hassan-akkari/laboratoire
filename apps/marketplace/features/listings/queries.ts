import { and, asc, desc, eq, ne } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import type { Db } from "@/lib/db/client";
import { categories, listingMedia, listings } from "@/lib/db/schema";
import type { ListingWithMedia, VendorListingRow } from "./types";

// Every read is scoped by the vendor id taken from the session context.

const parent = alias(categories, "parent_category");

/** The vendor's listings, newest first, archived ones excluded. */
export async function listVendorListings(
  db: Db,
  vendorId: string,
): Promise<VendorListingRow[]> {
  const rows = await db
    .select({
      id: listings.id,
      title: listings.title,
      slug: listings.slug,
      status: listings.status,
      priceModel: listings.priceModel,
      priceFromMinor: listings.priceFromMinor,
      priceToMinor: listings.priceToMinor,
      currency: listings.currency,
      categoryId: listings.categoryId,
      categoryActive: categories.active,
      parentActive: parent.active,
    })
    .from(listings)
    .innerJoin(categories, eq(categories.id, listings.categoryId))
    .leftJoin(parent, eq(parent.id, categories.parentId))
    .where(and(eq(listings.vendorId, vendorId), ne(listings.status, "archived")))
    .orderBy(desc(listings.createdAt));
  return rows.map(({ parentActive, categoryActive, ...r }) => ({
    ...r,
    categoryActive: categoryActive && parentActive !== false,
  }));
}

export async function getVendorListing(
  db: Db,
  vendorId: string,
  id: string,
): Promise<ListingWithMedia | null> {
  // The id comes from the URL: anything but a UUID would make Postgres raise
  // 22P02 (a 500); it simply matches no listing.
  if (!z.uuid().safeParse(id).success) return null;
  const [row] = await db
    .select({
      listing: listings,
      categoryActive: categories.active,
      parentActive: parent.active,
    })
    .from(listings)
    .innerJoin(categories, eq(categories.id, listings.categoryId))
    .leftJoin(parent, eq(parent.id, categories.parentId))
    .where(and(eq(listings.id, id), eq(listings.vendorId, vendorId)));
  if (!row) return null;
  const media = await db
    .select()
    .from(listingMedia)
    .where(eq(listingMedia.listingId, row.listing.id))
    .orderBy(asc(listingMedia.sortOrder), asc(listingMedia.createdAt));
  return {
    listing: row.listing,
    media,
    categoryActive: row.categoryActive && row.parentActive !== false,
  };
}
