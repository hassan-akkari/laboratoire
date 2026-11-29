import { describe, expect, it } from "vitest";
import { bookingStatus } from "../../lib/db/schema";
import { canTransitionBooking, type BookingActor } from "./status";

const okB = [
  ["pending", "confirmed", "vendor"],
  ["pending", "declined", "vendor"],
  ["confirmed", "completed", "vendor"],
  ["confirmed", "cancelled", "vendor"],
  ["pending", "cancelled", "buyer"],
  ["confirmed", "cancelled", "buyer"],
];
const actors: BookingActor[] = ["vendor", "buyer"];

describe("canTransitionBooking", () => {
  it("is true only for the listed triples (full cartesian product)", () => {
    let n = 0;
    for (const from of bookingStatus.enumValues)
      for (const to of bookingStatus.enumValues)
        for (const actor of actors) {
          n++;
          const expected = okB.some(([f, t, a]) => f === from && t === to && a === actor);
          expect(canTransitionBooking(from, to, actor), `${from}->${to} ${actor}`).toBe(expected);
        }
    expect(n).toBe(5 * 5 * 2);
  });
});
