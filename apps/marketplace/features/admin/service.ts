import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { AdminCtx, Result } from "@/lib/authz-core";
import type { Db } from "@/lib/db/client";
import { listings, vendors } from "@/lib/db/schema";
import { writeAudit } from "@/features/vendors/service";
import { canTransitionVendor } from "@/features/vendors/status";

const idSchema = z.uuid();
const toSchema = z.enum(["approved", "rejected", "suspended"]);
const opSchema = z.enum(["remove", "restore"]);
const noteSchema = z.string().trim().max(1000);

const VENDOR_NOT_FOUND = { ok: false, error: "Vendor not found." } as const;
const LISTING_NOT_FOUND = { ok: false, error: "Listing not found." } as const;
const STALE = {
  ok: false,
  error: "The status changed in the meantime. Reload and try again.",
} as const;

export async function reviewVendor(
  db: Db,
  ctx: AdminCtx,
  vendorId: string,
  to: "approved" | "rejected" | "suspended",
  note?: string,
): Promise<Result> {
  const id = idSchema.safeParse(vendorId);
  const target = toSchema.safeParse(to);
  const text = noteSchema.safeParse(note ?? "");
  if (!id.success || !target.success) return { ok: false, error: "Invalid request." };
  if (!text.success) {
    return { ok: false, field: "note", error: "The note must be 1000 characters or fewer." };
  }
  if (target.data !== "approved" && text.data === "") {
    return { ok: false, field: "note", error: "A note is required." };
  }

  return db.transaction(async (tx): Promise<Result> => {
    const [row] = await tx
      .select({ status: vendors.status })
      .from(vendors)
      .where(eq(vendors.id, id.data));
    if (!row) return VENDOR_NOT_FOUND;
    if (!canTransitionVendor(row.status, target.data, "admin")) {
      return { ok: false, error: "That change is not allowed for the vendor's current status." };
    }
    const updated = await tx
      .update(vendors)
      .set({
        status: target.data,
        reviewedBy: ctx.userId,
        reviewedAt: new Date(),
        reviewNote: text.data === "" ? null : text.data,
      })
      .where(and(eq(vendors.id, id.data), eq(vendors.status, row.status)))
      .returning({ id: vendors.id });
    if (updated.length === 0) return STALE;
    await writeAudit(tx, {
      actorId: ctx.userId,
      actorEmail: ctx.email,
      action: `vendor.${target.data}`,
      entityType: "vendor",
      entityId: id.data,
      metadata: { from: row.status, hasNote: text.data !== "" },
    });
    return { ok: true, data: undefined };
  });
}

export async function moderateListing(
  db: Db,
  ctx: AdminCtx,
  listingId: string,
  op: "remove" | "restore",
): Promise<Result> {
  const id = idSchema.safeParse(listingId);
  const action = opSchema.safeParse(op);
  if (!id.success || !action.success) return { ok: false, error: "Invalid request." };

  return db.transaction(async (tx): Promise<Result> => {
    const [row] = await tx
      .select({ status: listings.status })
      .from(listings)
      .where(eq(listings.id, id.data));
    if (!row) return LISTING_NOT_FOUND;
    if (action.data === "remove" && row.status === "removed") {
      return { ok: false, error: "The listing is already removed." };
    }
    if (action.data === "restore" && row.status !== "removed") {
      return { ok: false, error: "Only a removed listing can be restored." };
    }
    const next = action.data === "remove" ? "removed" : "paused";
    const updated = await tx
      .update(listings)
      .set({ status: next })
      .where(and(eq(listings.id, id.data), eq(listings.status, row.status)))
      .returning({ id: listings.id });
    if (updated.length === 0) return STALE;
    await writeAudit(tx, {
      actorId: ctx.userId,
      actorEmail: ctx.email,
      action: action.data === "remove" ? "listing.removed" : "listing.restored",
      entityType: "listing",
      entityId: id.data,
      metadata: { from: row.status, to: next },
    });
    return { ok: true, data: undefined };
  });
}
