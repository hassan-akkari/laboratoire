import type { bookingStatus } from "../../lib/db/schema";

export type BookingStatus = (typeof bookingStatus.enumValues)[number];
export type BookingActor = "vendor" | "buyer";

const TRANSITIONS: readonly (readonly [BookingStatus, BookingStatus, BookingActor])[] = [
  ["pending", "confirmed", "vendor"],
  ["pending", "declined", "vendor"],
  ["confirmed", "completed", "vendor"],
  ["confirmed", "cancelled", "vendor"],
  ["pending", "cancelled", "buyer"],
  ["confirmed", "cancelled", "buyer"],
];

export function canTransitionBooking(
  from: BookingStatus,
  to: BookingStatus,
  actor: BookingActor,
): boolean {
  return TRANSITIONS.some(([f, t, a]) => f === from && t === to && a === actor);
}
