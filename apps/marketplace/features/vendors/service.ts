import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { BuyerCtx, Result, VendorCtx } from "@/lib/authz-core";
import { hasRole } from "@/lib/authz-core";
import type { Db } from "@/lib/db/client";
import {
  auditEvents,
  serviceAreas,
  user,
  vendorMembers,
  vendors,
} from "@/lib/db/schema";
import { cityKey } from "@/lib/slug";
import { hasMembership, slugTaken } from "./queries";
import {
  createVendorSchema,
  fromZod,
  serviceAreaSchema,
  updateVendorSchema,
  type CreateVendorInput,
  type ServiceAreaInput,
  type UpdateVendorInput,
} from "./schemas";
import { canTransitionVendor, vendorCan } from "./status";

const SLUG_TAKEN = {
  ok: false,
  field: "slug",
  error: "That address is already taken.",
} as const;
const NOT_ALLOWED = { ok: false, error: "You are not allowed to do that." } as const;
const STATUS_LOCKED = {
  ok: false,
  error: "Service areas cannot be changed in the current status.",
} as const;
const ALREADY_VENDOR = { ok: false, error: "You already have a vendor account." } as const;

/** Postgres unique violation (23505), possibly wrapped by the driver layer. */
export function uniqueViolation(e: unknown): { constraint: string } | null {
  let cur: unknown = e;
  for (let depth = 0; cur && depth < 4; depth++) {
    const err = cur as { code?: string; constraint?: string; cause?: unknown };
    if (err.code === "23505") return { constraint: err.constraint ?? "" };
    cur = err.cause;
  }
  return null;
}

/** Anything that can insert: a `Db` or a Drizzle transaction. */
export type AuditWriter = Pick<Db, "insert">;

async function canEditVendor(db: Db, vendorId: string): Promise<boolean> {
  const [row] = await db
    .select({ status: vendors.status })
    .from(vendors)
    .where(eq(vendors.id, vendorId));
  return !!row && vendorCan(row.status, "editProfile");
}

/** Audit rows are written with the transaction of the change they record. */
export async function writeAudit(
  tx: AuditWriter,
  e: {
    actorId: string;
    actorEmail: string;
    action: string;
    entityType: string;
    entityId: string;
    metadata?: unknown;
  },
): Promise<void> {
  await tx.insert(auditEvents).values({
    actorId: e.actorId,
    actorEmail: e.actorEmail,
    action: e.action,
    entityType: e.entityType,
    entityId: e.entityId,
    metadata: e.metadata ?? {},
  });
}

export async function createVendor(
  db: Db,
  ctx: BuyerCtx,
  input: CreateVendorInput,
): Promise<Result<{ vendorId: string; slug: string }>> {
  const parsed = createVendorSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const v = parsed.data;

  if (await hasMembership(db, ctx.userId)) return ALREADY_VENDOR;
  if (await slugTaken(db, v.slug)) return SLUG_TAKEN;

  try {
    const vendorId = await db.transaction(async (tx) => {
      const [vendor] = await tx
        .insert(vendors)
        .values({
          slug: v.slug,
          displayName: v.displayName,
          description: v.description || null,
          timezone: v.timezone,
          locale: v.locale,
          status: "draft",
        })
        .returning({ id: vendors.id });
      await tx
        .insert(vendorMembers)
        .values({ vendorId: vendor.id, userId: ctx.userId, role: "owner" });
      if (v.worksOnSite && v.area) {
        await tx.insert(serviceAreas).values({
          vendorId: vendor.id,
          country: v.area.country,
          city: v.area.city,
          cityKey: cityKey(v.area.city),
          postalCode: v.area.postalCode ?? null,
          radiusKm: v.area.radiusKm ?? null,
        });
      }
      return vendor.id;
    });
    return { ok: true, data: { vendorId, slug: v.slug } };
  } catch (e) {
    const violation = uniqueViolation(e);
    if (!violation) throw e;
    return violation.constraint.includes("slug") ? SLUG_TAKEN : ALREADY_VENDOR;
  }
}

export async function updateVendorProfile(
  db: Db,
  ctx: VendorCtx,
  input: UpdateVendorInput,
): Promise<Result> {
  if (!hasRole(ctx.role, "manager")) return NOT_ALLOWED;
  const parsed = updateVendorSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const v = parsed.data;

  const [current] = await db
    .select({ status: vendors.status, slug: vendors.slug })
    .from(vendors)
    .where(eq(vendors.id, ctx.vendorId));
  if (!current) return { ok: false, error: "Vendor not found." };
  if (!vendorCan(current.status, "editProfile")) {
    return { ok: false, error: "The profile cannot be edited in its current status." };
  }
  const slugChanged = v.slug !== current.slug;
  if (slugChanged && !vendorCan(current.status, "editSlug")) {
    return { ok: false, field: "slug", error: "The address can no longer be changed." };
  }
  if (slugChanged && (await slugTaken(db, v.slug))) return SLUG_TAKEN;

  try {
    const updated = await db
      .update(vendors)
      .set({
        displayName: v.displayName,
        slug: v.slug,
        tagline: v.tagline ?? null,
        description: v.description || null,
        timezone: v.timezone,
        contactEmail: v.contactEmail ?? null,
        contactPhone: v.contactPhone ?? null,
        websiteUrl: v.websiteUrl ?? null,
        instagramUrl: v.instagramUrl ?? null,
      })
      .where(and(eq(vendors.id, ctx.vendorId), eq(vendors.status, current.status)))
      .returning({ id: vendors.id });
    if (updated.length === 0) {
      return { ok: false, error: "The vendor changed while you were editing. Reload and retry." };
    }
    return { ok: true, data: undefined };
  } catch (e) {
    if (uniqueViolation(e)) return SLUG_TAKEN;
    throw e;
  }
}

export async function submitForReview(db: Db, ctx: VendorCtx): Promise<Result> {
  if (!hasRole(ctx.role, "owner")) return NOT_ALLOWED;

  return db.transaction(async (tx): Promise<Result> => {
    const [vendor] = await tx
      .select({ status: vendors.status })
      .from(vendors)
      .where(eq(vendors.id, ctx.vendorId));
    if (!vendor || !canTransitionVendor(vendor.status, "pending_review", "vendor")) {
      return { ok: false, error: "This vendor cannot be submitted for review." };
    }
    const moved = await tx
      .update(vendors)
      .set({ status: "pending_review" })
      .where(and(eq(vendors.id, ctx.vendorId), eq(vendors.status, vendor.status)))
      .returning({ id: vendors.id });
    if (moved.length === 0) {
      return { ok: false, error: "The vendor status changed. Reload and retry." };
    }
    const [actor] = await tx
      .select({ email: user.email })
      .from(user)
      .where(eq(user.id, ctx.userId));
    await writeAudit(tx, {
      actorId: ctx.userId,
      actorEmail: actor?.email ?? "",
      action: "vendor.submitted",
      entityType: "vendor",
      entityId: ctx.vendorId,
      metadata: { from: vendor.status, to: "pending_review" },
    });
    return { ok: true, data: undefined };
  });
}

export async function addServiceArea(
  db: Db,
  ctx: VendorCtx,
  input: ServiceAreaInput,
): Promise<Result<{ id: string }>> {
  if (!hasRole(ctx.role, "manager")) return NOT_ALLOWED;
  const parsed = serviceAreaSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const a = parsed.data;
  if (!(await canEditVendor(db, ctx.vendorId))) return STATUS_LOCKED;
  const [row] = await db
    .insert(serviceAreas)
    .values({
      vendorId: ctx.vendorId,
      country: a.country,
      city: a.city,
      cityKey: cityKey(a.city),
      postalCode: a.postalCode ?? null,
      radiusKm: a.radiusKm ?? null,
    })
    .returning({ id: serviceAreas.id });
  return { ok: true, data: { id: row.id } };
}

export async function removeServiceArea(
  db: Db,
  ctx: VendorCtx,
  areaId: string,
): Promise<Result> {
  if (!hasRole(ctx.role, "manager")) return NOT_ALLOWED;
  if (!z.uuid().safeParse(areaId).success) return { ok: false, error: "Area not found." };
  if (!(await canEditVendor(db, ctx.vendorId))) return STATUS_LOCKED;
  const removed = await db
    .delete(serviceAreas)
    .where(and(eq(serviceAreas.id, areaId), eq(serviceAreas.vendorId, ctx.vendorId)))
    .returning({ id: serviceAreas.id });
  if (removed.length === 0) return { ok: false, error: "Area not found." };
  return { ok: true, data: undefined };
}
