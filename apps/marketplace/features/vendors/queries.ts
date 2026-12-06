import { asc, eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { serviceAreas, vendorMembers, vendors } from "@/lib/db/schema";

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
