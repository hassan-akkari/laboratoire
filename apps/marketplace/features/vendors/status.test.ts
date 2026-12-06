import { describe, expect, it } from "vitest";
import { vendorStatus } from "../../lib/db/schema";
import { canTransitionVendor, vendorCan, type VendorActor, type VendorCapability } from "./status";

const ok = [
  ["draft", "pending_review", "vendor"],
  ["rejected", "pending_review", "vendor"],
  ["pending_review", "approved", "admin"],
  ["pending_review", "rejected", "admin"],
  ["approved", "suspended", "admin"],
  ["suspended", "approved", "admin"],
];
const actors: VendorActor[] = ["vendor", "admin"];

describe("canTransitionVendor", () => {
  it("is true only for the listed triples (full cartesian product)", () => {
    let n = 0;
    for (const from of vendorStatus.enumValues)
      for (const to of vendorStatus.enumValues)
        for (const actor of actors) {
          n++;
          const expected = ok.some(([f, t, a]) => f === from && t === to && a === actor);
          expect(canTransitionVendor(from, to, actor), `${from}->${to} ${actor}`).toBe(expected);
        }
    expect(n).toBe(5 * 5 * 2);
  });
});

const table: Record<VendorCapability, string[]> = {
  editProfile: ["draft", "pending_review", "rejected", "approved"],
  manageListings: ["draft", "pending_review", "rejected", "approved"],
  editSlug: ["draft", "pending_review", "rejected"],
  actOnBookings: ["approved", "suspended"],
  receiveRequests: ["approved"],
};

describe("vendorCan", () => {
  it("matches the status table for every status x capability", () => {
    for (const status of vendorStatus.enumValues)
      for (const cap of Object.keys(table) as VendorCapability[])
        expect(vendorCan(status, cap), `${status}/${cap}`).toBe(table[cap].includes(status));
  });
  it("pins key cells", () => {
    expect(vendorCan("suspended", "actOnBookings")).toBe(true);
    expect(vendorCan("suspended", "manageListings")).toBe(false);
    expect(vendorCan("suspended", "receiveRequests")).toBe(false);
    expect(vendorCan("approved", "editSlug")).toBe(false);
    expect(vendorCan("draft", "editSlug")).toBe(true);
    expect(vendorCan("draft", "receiveRequests")).toBe(false);
  });
});
