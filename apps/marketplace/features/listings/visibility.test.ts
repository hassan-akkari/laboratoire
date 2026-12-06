import { describe, expect, it } from "vitest";
import { isPubliclyVisible } from "./visibility";

const good = {
  listingStatus: "published",
  vendorStatus: "approved",
  categoryActive: true,
  parentActive: true,
} as const;

describe("isPubliclyVisible", () => {
  it("is true when everything is live", () => {
    expect(isPubliclyVisible(good)).toBe(true);
  });
  it("treats a null parent as active", () => {
    expect(isPubliclyVisible({ ...good, parentActive: null })).toBe(true);
  });
  it("is false when the listing is not published", () => {
    for (const s of ["draft", "paused", "removed", "archived"] as const)
      expect(isPubliclyVisible({ ...good, listingStatus: s })).toBe(false);
  });
  it("is false when the vendor is not approved", () => {
    for (const s of ["draft", "pending_review", "rejected", "suspended"] as const)
      expect(isPubliclyVisible({ ...good, vendorStatus: s })).toBe(false);
  });
  it("is false when the category is inactive", () => {
    expect(isPubliclyVisible({ ...good, categoryActive: false })).toBe(false);
  });
  it("is false when the parent category is inactive", () => {
    expect(isPubliclyVisible({ ...good, parentActive: false })).toBe(false);
  });
});
