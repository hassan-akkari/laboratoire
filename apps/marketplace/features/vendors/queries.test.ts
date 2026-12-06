import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { bookings } from "@/lib/db/schema";
import {
  makeBooking,
  makeCategory,
  makeListing,
  makeUser,
  makeVendor,
} from "@/tests/helpers/fixtures";
import { createTestDb } from "@/tests/helpers/testDb";
import { getVendorCounts } from "./queries";

let db: Db;
let close: () => Promise<void>;
let vendorA: string;
let vendorB: string;
let empty: string;

beforeAll(async () => {
  ({ db, close } = await createTestDb());
  const buyer = await makeUser(db);
  vendorA = (await makeVendor(db, { ownerId: (await makeUser(db)).id, status: "approved" })).id;
  vendorB = (await makeVendor(db, { ownerId: (await makeUser(db)).id, status: "approved" })).id;
  empty = (await makeVendor(db, { ownerId: (await makeUser(db)).id })).id;
  const categoryId = (await makeCategory(db)).id;

  const listing = (vendorId: string, status: "draft" | "published" | "paused" | "removed" | "archived") =>
    makeListing(db, { vendorId, categoryId, status });

  // Vendor A: 2 published, 1 draft, 1 paused, 1 archived; 2 pending bookings, 1 confirmed.
  const a1 = await listing(vendorA, "published");
  await listing(vendorA, "published");
  await listing(vendorA, "draft");
  await listing(vendorA, "paused");
  await listing(vendorA, "archived");
  await makeBooking(db, { listingId: a1.id, vendorId: vendorA, buyerId: buyer.id });
  await makeBooking(db, { listingId: a1.id, vendorId: vendorA, buyerId: buyer.id });
  const confirmed = await makeBooking(db, { listingId: a1.id, vendorId: vendorA, buyerId: buyer.id });
  await db.update(bookings).set({ status: "confirmed" }).where(eq(bookings.id, confirmed.id));

  // Vendor B: rows that must never show up in A's counts.
  const b1 = await listing(vendorB, "published");
  await listing(vendorB, "removed");
  await makeBooking(db, { listingId: b1.id, vendorId: vendorB, buyerId: buyer.id });
});
afterAll(() => close());

describe("getVendorCounts", () => {
  it("counts the vendor's listings by status and its pending booking requests", async () => {
    expect(await getVendorCounts(db, vendorA)).toEqual({
      listings: { draft: 1, published: 2, paused: 1, removed: 0, archived: 1 },
      pendingBookings: 2,
    });
  });

  it("never counts another vendor's rows", async () => {
    expect(await getVendorCounts(db, vendorB)).toEqual({
      listings: { draft: 0, published: 1, paused: 0, removed: 1, archived: 0 },
      pendingBookings: 1,
    });
  });

  it("returns zeros for a vendor with nothing yet", async () => {
    expect(await getVendorCounts(db, empty)).toEqual({
      listings: { draft: 0, published: 0, paused: 0, removed: 0, archived: 0 },
      pendingBookings: 0,
    });
  });
});
