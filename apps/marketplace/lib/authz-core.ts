import { eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { vendorMembers, vendors, type Vendor } from "@/lib/db/schema";

// No next/* imports here: this file is unit-tested against PGlite.

export type VendorRole = "owner" | "manager" | "staff";
export type VendorStatus = Vendor["status"];

export type VendorCtx = { userId: string; vendorId: string; role: VendorRole };
export type AdminCtx = { userId: string; email: string };
export type BuyerCtx = { userId: string };
export type Result<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string; field?: string };

export const ROLE_RANK: Record<VendorRole, number> = {
  staff: 1,
  manager: 2,
  owner: 3,
};

export function hasRole(role: VendorRole, min: VendorRole): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[min];
}

/**
 * The vendor a user belongs to, resolved from the user id alone (never from
 * request input). One vendor per user is a DB constraint.
 */
export async function resolveVendorCtx(
  db: Db,
  userId: string,
): Promise<(VendorCtx & { vendorStatus: VendorStatus }) | null> {
  const [row] = await db
    .select({
      vendorId: vendorMembers.vendorId,
      role: vendorMembers.role,
      vendorStatus: vendors.status,
    })
    .from(vendorMembers)
    .innerJoin(vendors, eq(vendors.id, vendorMembers.vendorId))
    .where(eq(vendorMembers.userId, userId))
    .limit(1);
  return row ? { userId, ...row } : null;
}
