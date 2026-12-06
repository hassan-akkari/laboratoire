import { and, desc, eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { bookings, user, vendors } from "@/lib/db/schema";
import type { BookingStatus } from "./status";
import type { BuyerBookingRow, VendorBookingRow } from "./types";

// The id comes from the session context in the pages, never from a URL or form.

const LIMIT = 100;

const snapshot = {
  id: bookings.id,
  status: bookings.status,
  listingTitle: bookings.listingTitle,
  priceModel: bookings.priceModel,
  priceFromMinor: bookings.priceFromMinor,
  priceToMinor: bookings.priceToMinor,
  currency: bookings.currency,
  preferredDate: bookings.preferredDate,
  preferredTime: bookings.preferredTime,
  vendorTimezone: vendors.timezone,
  notes: bookings.notes,
  contactPhone: bookings.contactPhone,
  createdAt: bookings.createdAt,
};

export async function listVendorBookings(
  db: Db,
  vendorId: string,
  status?: BookingStatus,
): Promise<VendorBookingRow[]> {
  const rows = await db
    .select({ ...snapshot, buyerName: user.name, buyerEmail: user.email })
    .from(bookings)
    .innerJoin(vendors, eq(vendors.id, bookings.vendorId))
    .innerJoin(user, eq(user.id, bookings.buyerId))
    .where(and(eq(bookings.vendorId, vendorId), status ? eq(bookings.status, status) : undefined))
    .orderBy(desc(bookings.createdAt), desc(bookings.id))
    .limit(LIMIT);
  return rows.map(({ buyerName, buyerEmail, ...rest }) => ({
    ...rest,
    buyerLabel: buyerName.trim() || buyerEmail,
  }));
}

export async function listBuyerBookings(db: Db, buyerId: string): Promise<BuyerBookingRow[]> {
  return db
    .select({ ...snapshot, vendorName: vendors.displayName })
    .from(bookings)
    .innerJoin(vendors, eq(vendors.id, bookings.vendorId))
    .where(eq(bookings.buyerId, buyerId))
    .orderBy(desc(bookings.createdAt), desc(bookings.id))
    .limit(LIMIT);
}

/** The vendor's IANA time zone, for the date hint on the request form. */
export async function getVendorTimezone(db: Db, vendorSlug: string): Promise<string | null> {
  const [row] = await db
    .select({ timezone: vendors.timezone })
    .from(vendors)
    .where(eq(vendors.slug, vendorSlug))
    .limit(1);
  return row?.timezone ?? null;
}
