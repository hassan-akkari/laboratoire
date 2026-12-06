import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "@/tests/helpers/testDb";
import { makeUser, makeVendor } from "@/tests/helpers/fixtures";
import type { Db } from "@/lib/db/client";
import { hasRole, resolveVendorCtx } from "./authz-core";

describe("hasRole", () => {
  it("lets a higher role act as a lower one", () => {
    expect(hasRole("manager", "staff")).toBe(true);
    expect(hasRole("owner", "manager")).toBe(true);
    expect(hasRole("staff", "staff")).toBe(true);
  });

  it("refuses a lower role", () => {
    expect(hasRole("staff", "manager")).toBe(false);
    expect(hasRole("manager", "owner")).toBe(false);
  });
});

describe("resolveVendorCtx", () => {
  let db: Db;
  let close: () => Promise<void>;

  beforeAll(async () => {
    ({ db, close } = await createTestDb());
  });
  afterAll(() => close());

  it("returns null for a user with no membership", async () => {
    const loner = await makeUser(db);
    expect(await resolveVendorCtx(db, loner.id)).toBeNull();
  });

  it("returns the vendor of the user, never another vendor's", async () => {
    const userA = await makeUser(db);
    const userB = await makeUser(db);
    const vendorA = await makeVendor(db, { ownerId: userA.id, status: "approved" });
    const vendorB = await makeVendor(db, { ownerId: userB.id, status: "draft" });

    expect(await resolveVendorCtx(db, userA.id)).toEqual({
      userId: userA.id,
      vendorId: vendorA.id,
      role: "owner",
      vendorStatus: "approved",
    });
    expect(await resolveVendorCtx(db, userB.id)).toEqual({
      userId: userB.id,
      vendorId: vendorB.id,
      role: "owner",
      vendorStatus: "draft",
    });
  });
});
