import { count, desc, eq, ilike, or, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import {
  auditEvents,
  listings,
  passkey,
  user,
  vendorMembers,
  vendors,
} from "@/lib/db/schema";
import type { VendorStatus } from "@/features/vendors/status";
import type {
  AdminListingRow,
  AdminUserRow,
  AdminVendorRow,
  AuditRow,
} from "./types";

const LIMIT = 200;
const MAX_QUERY = 100;

export async function getAdminCounts(
  db: Db,
): Promise<{ vendorsPending: number; vendors: number; listings: number; users: number }> {
  const [pending] = await db
    .select({ n: count() })
    .from(vendors)
    .where(eq(vendors.status, "pending_review"));
  const [v] = await db.select({ n: count() }).from(vendors);
  const [l] = await db.select({ n: count() }).from(listings);
  const [u] = await db.select({ n: count() }).from(user);
  return { vendorsPending: pending.n, vendors: v.n, listings: l.n, users: u.n };
}

export async function listVendorsForAdmin(
  db: Db,
  status?: VendorStatus,
): Promise<AdminVendorRow[]> {
  const rows = db
    .select({
      id: vendors.id,
      slug: vendors.slug,
      displayName: vendors.displayName,
      status: vendors.status,
      reviewNote: vendors.reviewNote,
      reviewedAt: vendors.reviewedAt,
      createdAt: vendors.createdAt,
      ownerEmail: user.email,
    })
    .from(vendors)
    .leftJoin(
      vendorMembers,
      sql`${vendorMembers.vendorId} = ${vendors.id} AND ${vendorMembers.role} = 'owner'`,
    )
    .leftJoin(user, eq(user.id, vendorMembers.userId));
  return (status ? rows.where(eq(vendors.status, status)) : rows)
    .orderBy(desc(vendors.createdAt))
    .limit(LIMIT);
}

/** Escapes LIKE wildcards so user input matches literally. */
function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export async function searchListingsForAdmin(db: Db, q: string): Promise<AdminListingRow[]> {
  const term = q.trim();
  if (term.length > MAX_QUERY) return [];
  const base = db
    .select({
      id: listings.id,
      title: listings.title,
      slug: listings.slug,
      status: listings.status,
      vendorSlug: vendors.slug,
      vendorName: vendors.displayName,
      createdAt: listings.createdAt,
    })
    .from(listings)
    .innerJoin(vendors, eq(vendors.id, listings.vendorId));
  const pattern = `%${escapeLike(term)}%`;
  const filtered = term
    ? base.where(or(ilike(listings.title, pattern), ilike(vendors.displayName, pattern)))
    : base;
  return filtered.orderBy(desc(listings.createdAt)).limit(LIMIT);
}

export async function listUsersForAdmin(db: Db): Promise<AdminUserRow[]> {
  return db
    .select({
      id: user.id,
      email: user.email,
      role: user.role,
      vendorSlug: vendors.slug,
      createdAt: user.createdAt,
      passkeys: sql<number>`(SELECT count(*)::int FROM ${passkey} WHERE ${passkey.userId} = ${user.id})`,
    })
    .from(user)
    .leftJoin(vendorMembers, eq(vendorMembers.userId, user.id))
    .leftJoin(vendors, eq(vendors.id, vendorMembers.vendorId))
    .orderBy(desc(user.createdAt))
    .limit(LIMIT);
}

export async function listAuditEvents(db: Db, limit: number): Promise<AuditRow[]> {
  const n = Number.isFinite(limit) ? Math.min(Math.max(Math.trunc(limit), 1), LIMIT) : LIMIT;
  return db
    .select({
      id: auditEvents.id,
      actorEmail: auditEvents.actorEmail,
      action: auditEvents.action,
      entityType: auditEvents.entityType,
      entityId: auditEvents.entityId,
      metadata: auditEvents.metadata,
      createdAt: auditEvents.createdAt,
    })
    .from(auditEvents)
    .orderBy(desc(auditEvents.createdAt), desc(auditEvents.id))
    .limit(n);
}
