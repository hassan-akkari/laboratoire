import { and, asc, count, eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import {
  bookings,
  listingStatus,
  listings,
  serviceAreas,
  vendorMembers,
  vendors,
  type Listing,
} from "@/lib/db/schema";

export type VendorCounts = {
  listings: Record<Listing["status"], number>;
  pendingBookings: number;
};

/** Overview counts for the vendor panel. `vendorId` comes from the session context. */
export async function getVendorCounts(db: Db, vendorId: string): Promise<VendorCounts> {
  const byStatus = await db
    .select({ status: listings.status, n: count() })
    .from(listings)
    .where(eq(listings.vendorId, vendorId))
    .groupBy(listings.status);
  const [pending] = await db
    .select({ n: count() })
    .from(bookings)
    .where(and(eq(bookings.vendorId, vendorId), eq(bookings.status, "pending")));

  const counts = Object.fromEntries(listingStatus.enumValues.map((s) => [s, 0])) as Record<
    Listing["status"],
    number
  >;
  for (const r of byStatus) counts[r.status] = r.n;
  return { listings: counts, pendingBookings: pending?.n ?? 0 };
}

export async function getVendorForPanel(db: Db, vendorId: string) {
  const [vendor] = await db.select().from(vendors).where(eq(vendors.id, vendorId));
  if (!vendor) return null;
  const areas = await db
    .select()
    .from(serviceAreas)
    .where(eq(serviceAreas.vendorId, vendorId))
    .orderBy(asc(serviceAreas.createdAt));
  return { vendor, areas };
}

export async function slugTaken(db: Db, slug: string): Promise<boolean> {
  const rows = await db
    .select({ id: vendors.id })
    .from(vendors)
    .where(eq(vendors.slug, slug))
    .limit(1);
  return rows.length > 0;
}

export async function hasMembership(db: Db, userId: string): Promise<boolean> {
  const rows = await db
    .select({ id: vendorMembers.id })
    .from(vendorMembers)
    .where(eq(vendorMembers.userId, userId))
    .limit(1);
  return rows.length > 0;
}
