import { z } from "zod";
import { bookingStatus } from "@/lib/db/schema";

// No vendorId, buyerId, status or price: those never come from a form.

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isRealDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .optional()
    .transform((v) => (v ? v : undefined));

export const createBookingSchema = z.object({
  listingId: z.uuid("Choose a listing."),
  preferredDate: z.string().trim().refine(isRealDate, "Enter a date as YYYY-MM-DD."),
  preferredTime: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : undefined))
    .pipe(
      z
        .string()
        .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a time as HH:mm.")
        .optional(),
    ),
  notes: optionalText(1000, "Use at most 1000 characters."),
  contactPhone: optionalText(30, "Use at most 30 characters."),
  idempotencyKey: z.uuid("Reload the page and try again."),
});

export type CreateBookingInput = z.input<typeof createBookingSchema>;

export const bookingStatusSchema = z.enum(bookingStatus.enumValues);

/** The only moves a vendor can choose; buyer-only and initial states are not offered. */
export const VENDOR_TARGETS = ["confirmed", "declined", "completed", "cancelled"] as const;
export const vendorTargetSchema = z.enum(VENDOR_TARGETS);

/**
 * The calendar day (YYYY-MM-DD) at `now` in an IANA time zone. `now` is a
 * parameter so the day boundary can be tested.
 */
export function todayInZone(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}
