import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { BuyerCtx, Result, VendorCtx } from "@/lib/authz-core";
import { hasRole } from "@/lib/authz-core";
import type { Db } from "@/lib/db/client";
import { bookings, categories, listings, vendorMembers, vendors } from "@/lib/db/schema";
import { parentCategory, publicListingCondition } from "@/features/listings/public-queries";
import { fromZod } from "@/features/vendors/schemas";
import { uniqueViolation } from "@/features/vendors/service";
import { vendorCan } from "@/features/vendors/status";
import { bookingStatusSchema, createBookingSchema, todayInZone, type CreateBookingInput } from "./schemas";
import { canTransitionBooking, type BookingStatus } from "./status";

// Tenant isolation: vendor_id comes from the listing row, buyer_id from the
// session context, and every transition is one guarded UPDATE scoped by the
// caller's own id and the status it expects.

const NOT_AVAILABLE = { ok: false, error: "This listing is not available for requests." } as const;
const OWN_LISTING = { ok: false, error: "You cannot book your own listing." } as const;
const NOT_ALLOWED = { ok: false, error: "You are not allowed to do that." } as const;
const CHANGED = {
  ok: false,
  error: "This booking changed or cannot make that move. Reload and try again.",
} as const;
const KEY_REUSED = {
  ok: false,
  error: "This form was already used. Reload the page and try again.",
} as const;
const PAST_DATE = {
  ok: false,
  field: "preferredDate",
  error: "Choose today or a later date.",
} as const;

export async function createBooking(
  db: Db,
  ctx: BuyerCtx,
  input: CreateBookingInput,
  now: Date = new Date(),
): Promise<Result<{ bookingId: string }>> {
  const parsed = createBookingSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const d = parsed.data;

  try {
    return await db.transaction(async (tx): Promise<Result<{ bookingId: string }>> => {
      const [l] = await tx
        .select({
          vendorId: listings.vendorId,
          title: listings.title,
          priceModel: listings.priceModel,
          priceFromMinor: listings.priceFromMinor,
          priceToMinor: listings.priceToMinor,
          currency: listings.currency,
          vendorStatus: vendors.status,
          timezone: vendors.timezone,
        })
        .from(listings)
        .innerJoin(vendors, eq(vendors.id, listings.vendorId))
        .innerJoin(categories, eq(categories.id, listings.categoryId))
        .leftJoin(parentCategory, eq(parentCategory.id, categories.parentId))
        .where(and(publicListingCondition(), eq(listings.id, d.listingId)))
        .limit(1);
      if (!l || !vendorCan(l.vendorStatus, "receiveRequests")) return NOT_AVAILABLE;

      const [member] = await tx
        .select({ userId: vendorMembers.userId })
        .from(vendorMembers)
        .where(and(eq(vendorMembers.vendorId, l.vendorId), eq(vendorMembers.userId, ctx.userId)))
        .limit(1);
      if (member) return OWN_LISTING;

      // ISO dates compare correctly as strings.
      if (d.preferredDate < todayInZone(now, l.timezone)) return PAST_DATE;

      const [row] = await tx
        .insert(bookings)
        .values({
          listingId: d.listingId,
          vendorId: l.vendorId,
          buyerId: ctx.userId,
          listingTitle: l.title,
          priceModel: l.priceModel,
          priceFromMinor: l.priceFromMinor,
          priceToMinor: l.priceToMinor,
          currency: l.currency,
          preferredDate: d.preferredDate,
          preferredTime: d.preferredTime ?? null,
          notes: d.notes ?? null,
          contactPhone: d.contactPhone ?? null,
          idempotencyKey: d.idempotencyKey,
        })
        .returning({ id: bookings.id });
      return { ok: true, data: { bookingId: row.id } };
    });
  } catch (e) {
    if (uniqueViolation(e)?.constraint === "bookings_idempotency_uq") {
      // A failed statement aborts the transaction, so look the row up after it.
      // Scoped to this buyer: another buyer's booking id is never returned.
      const [existing] = await db
        .select({
          id: bookings.id,
          listingId: bookings.listingId,
          preferredDate: bookings.preferredDate,
          preferredTime: bookings.preferredTime,
        })
        .from(bookings)
        .where(and(eq(bookings.buyerId, ctx.userId), eq(bookings.idempotencyKey, d.idempotencyKey)))
        .limit(1);
      if (existing) {
        // A true retry repeats the same request. A reused key with different
        // content (e.g. a cached form) must not silently drop the new request.
        const sameRequest =
          existing.listingId === d.listingId &&
          existing.preferredDate === d.preferredDate &&
          (existing.preferredTime?.slice(0, 5) ?? null) === (d.preferredTime ?? null);
        return sameRequest ? { ok: true, data: { bookingId: existing.id } } : KEY_REUSED;
      }
      return CHANGED;
    }
    throw e;
  }
}

/** Reads the current status, checks the move with the shared rule, then updates guarded by that status. */
async function guardedMove(
  db: Db,
  scope: { vendorId: string } | { buyerId: string },
  bookingId: string,
  to: BookingStatus,
  actor: "vendor" | "buyer",
): Promise<Result> {
  if (!z.uuid().safeParse(bookingId).success) return CHANGED;
  const owner =
    "vendorId" in scope
      ? eq(bookings.vendorId, scope.vendorId)
      : eq(bookings.buyerId, scope.buyerId);
  const [current] = await db
    .select({ status: bookings.status })
    .from(bookings)
    .where(and(eq(bookings.id, bookingId), owner))
    .limit(1);
  if (!current || !canTransitionBooking(current.status, to, actor)) return CHANGED;

  const updated = await db
    .update(bookings)
    .set({ status: to })
    .where(and(eq(bookings.id, bookingId), owner, eq(bookings.status, current.status)))
    .returning({ id: bookings.id });
  return updated.length === 1 ? { ok: true, data: undefined } : CHANGED;
}

export async function transitionBookingAsVendor(
  db: Db,
  ctx: VendorCtx,
  bookingId: string,
  to: BookingStatus,
): Promise<Result> {
  if (!hasRole(ctx.role, "staff")) return NOT_ALLOWED;
  const target = bookingStatusSchema.safeParse(to);
  if (!target.success) return CHANGED;
  // Status is read from the database: a suspended vendor can still act on
  // existing bookings, a draft or rejected one cannot.
  const [v] = await db
    .select({ status: vendors.status })
    .from(vendors)
    .where(eq(vendors.id, ctx.vendorId));
  if (!v || !vendorCan(v.status, "actOnBookings")) return NOT_ALLOWED;
  return guardedMove(db, { vendorId: ctx.vendorId }, bookingId, target.data, "vendor");
}

export async function cancelBookingAsBuyer(
  db: Db,
  ctx: BuyerCtx,
  bookingId: string,
): Promise<Result> {
  return guardedMove(db, { buyerId: ctx.userId }, bookingId, "cancelled", "buyer");
}
