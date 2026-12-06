import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { BuyerCtx, VendorCtx } from "@/lib/authz-core";
import type { Db } from "@/lib/db/client";
import { bookings, vendorMembers, vendors } from "@/lib/db/schema";
import {
  makeBooking,
  makeCategory,
  makeListing,
  makeUser,
  makeVendor,
} from "@/tests/helpers/fixtures";
import { createTestDb } from "@/tests/helpers/testDb";
import { listBuyerBookings, listVendorBookings } from "./queries";
import { todayInZone } from "./schemas";
import { cancelBookingAsBuyer, createBooking, transitionBookingAsVendor } from "./service";

let db: Db;
let close: () => Promise<void>;
let buyer: BuyerCtx;
let otherBuyer: BuyerCtx;
let va: VendorCtx;
let vb: VendorCtx;
let listingA: { id: string; vendorId: string; categoryId: string };

beforeAll(async () => {
  ({ db, close } = await createTestDb());
  const ub = await makeUser(db);
  const uob = await makeUser(db);
  const ua = await makeUser(db);
  const uvb = await makeUser(db);
  buyer = { userId: ub.id };
  otherBuyer = { userId: uob.id };
  const vendA = await makeVendor(db, { ownerId: ua.id, status: "approved" });
  const vendB = await makeVendor(db, { ownerId: uvb.id, status: "approved" });
  va = { userId: ua.id, vendorId: vendA.id, role: "owner" };
  vb = { userId: uvb.id, vendorId: vendB.id, role: "owner" };
  const cat = await makeCategory(db);
  listingA = await makeListing(db, { vendorId: vendA.id, categoryId: cat.id, status: "published" });
});
afterAll(() => close());

const input = (over: Record<string, unknown> = {}) => ({
  listingId: listingA.id,
  preferredDate: "2099-01-15",
  preferredTime: "10:30",
  notes: "Please call first",
  contactPhone: "+41 79 000 00 00",
  idempotencyKey: randomUUID(),
  ...over,
});

const countFor = async (key: string) =>
  (await db.select().from(bookings).where(eq(bookings.idempotencyKey, key))).length;

const statusOf = async (id: string) =>
  (await db.select({ s: bookings.status }).from(bookings).where(eq(bookings.id, id)))[0].s;

describe("todayInZone", () => {
  it("is the vendor's calendar day at the day boundary", () => {
    const now = new Date("2030-01-14T23:30:00Z");
    expect(todayInZone(now, "Pacific/Auckland")).toBe("2030-01-15");
    expect(todayInZone(now, "America/Los_Angeles")).toBe("2030-01-14");
    expect(todayInZone(now, "UTC")).toBe("2030-01-14");
  });
});

describe("createBooking", () => {
  it("creates a pending booking with vendor_id taken from the listing and a price snapshot", async () => {
    const res = await createBooking(db, buyer, input());
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const [row] = await db.select().from(bookings).where(eq(bookings.id, res.data.bookingId));
    expect(row.status).toBe("pending");
    expect(row.vendorId).toBe(va.vendorId);
    expect(row.buyerId).toBe(buyer.userId);
    expect(row.listingTitle).toBe("Test listing");
    expect(row.priceModel).toBe("fixed");
    expect(row.priceFromMinor).toBe(5000);
    expect(row.currency).toBe("EUR");
    expect(row.preferredDate).toBe("2099-01-15");
    expect(row.notes).toBe("Please call first");
  });

  it("the same idempotency key twice yields one row and the same bookingId both times", async () => {
    const i = input();
    const r1 = await createBooking(db, buyer, i);
    const r2 = await createBooking(db, buyer, i);
    expect(r1.ok && r2.ok).toBe(true);
    if (r1.ok && r2.ok) expect(r2.data.bookingId).toBe(r1.data.bookingId);
    expect(await countFor(i.idempotencyKey)).toBe(1);
  });

  it("same key with a different date is refused and leaves the stored booking unchanged", async () => {
    const i = input();
    const r1 = await createBooking(db, buyer, i);
    expect(r1.ok).toBe(true);
    const r2 = await createBooking(db, buyer, { ...i, preferredDate: "2099-02-20" });
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.error).toMatch(/already used/i);
    const rows = await db.select().from(bookings).where(eq(bookings.idempotencyKey, i.idempotencyKey));
    expect(rows).toHaveLength(1);
    expect(rows[0].preferredDate).toBe("2099-01-15");
    const r3 = await createBooking(db, buyer, { ...i, preferredTime: "" });
    expect(r3.ok).toBe(false);
  });

  it("never hands one buyer another buyer's booking for the same key", async () => {
    const i = input();
    const r1 = await createBooking(db, buyer, i);
    const r2 = await createBooking(db, otherBuyer, i);
    expect(r1.ok && r2.ok).toBe(true);
    // The key is unique per buyer, so the second buyer gets their own row.
    if (r1.ok && r2.ok) expect(r2.data.bookingId).not.toBe(r1.data.bookingId);
    expect(await countFor(i.idempotencyKey)).toBe(2);
    if (r1.ok) {
      const mine = await listBuyerBookings(db, otherBuyer.userId);
      expect(mine.some((b) => b.id === r1.data.bookingId)).toBe(false);
    }
  });

  it("refuses a listing that is not publicly visible", async () => {
    const owner = await makeUser(db);
    const cat = await makeCategory(db);
    const inactiveCat = await makeCategory(db, { active: false });
    const suspended = await makeVendor(db, { ownerId: owner.id, status: "suspended" });
    const draft = await makeListing(db, { vendorId: va.vendorId, categoryId: cat.id, status: "draft" });
    const susp = await makeListing(db, { vendorId: suspended.id, categoryId: cat.id, status: "published" });
    const inact = await makeListing(db, {
      vendorId: va.vendorId,
      categoryId: inactiveCat.id,
      status: "published",
    });
    for (const l of [draft, susp, inact]) {
      const i = input({ listingId: l.id });
      const res = await createBooking(db, buyer, i);
      expect(res.ok).toBe(false);
      expect(await countFor(i.idempotencyKey)).toBe(0);
    }
  });

  it("refuses when the buyer is a member of the listing's vendor", async () => {
    const i = input();
    expect((await createBooking(db, { userId: va.userId }, i)).ok).toBe(false);
    expect(await countFor(i.idempotencyKey)).toBe(0);
    const staff = await makeUser(db);
    await db.insert(vendorMembers).values({ vendorId: va.vendorId, userId: staff.id, role: "staff" });
    const j = input();
    expect((await createBooking(db, { userId: staff.id }, j)).ok).toBe(false);
    expect(await countFor(j.idempotencyKey)).toBe(0);
  });

  it("refuses a date before today in the vendor's timezone", async () => {
    const owner = await makeUser(db);
    const v = await makeVendor(db, { ownerId: owner.id, status: "approved" });
    const cat = await makeCategory(db);
    const l = await makeListing(db, { vendorId: v.id, categoryId: cat.id, status: "published" });
    const now = new Date("2030-01-14T23:30:00Z");

    await db.update(vendors).set({ timezone: "Pacific/Auckland" }).where(eq(vendors.id, v.id));
    const past = input({ listingId: l.id, preferredDate: "2030-01-14" });
    const r1 = await createBooking(db, buyer, past, now);
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.field).toBe("preferredDate");
    expect(await countFor(past.idempotencyKey)).toBe(0);
    const today = input({ listingId: l.id, preferredDate: "2030-01-15" });
    expect((await createBooking(db, buyer, today, now)).ok).toBe(true);

    await db.update(vendors).set({ timezone: "America/Los_Angeles" }).where(eq(vendors.id, v.id));
    const sameDay = input({ listingId: l.id, preferredDate: "2030-01-14" });
    expect((await createBooking(db, buyer, sameDay, now)).ok).toBe(true);
  });
});

describe("transitions", () => {
  const fresh = async (status: "pending" | "confirmed" | "completed" = "pending") => {
    const b = await makeBooking(db, {
      listingId: listingA.id,
      vendorId: va.vendorId,
      buyerId: buyer.userId,
    });
    if (status !== "pending") {
      await db.update(bookings).set({ status }).where(eq(bookings.id, b.id));
    }
    return b.id;
  };

  it("vendor A cannot transition vendor B's booking", async () => {
    const id = await fresh();
    const res = await transitionBookingAsVendor(db, vb, id, "confirmed");
    expect(res.ok).toBe(false);
    expect(await statusOf(id)).toBe("pending");
  });

  it("a malformed booking id returns ok:false instead of throwing", async () => {
    expect((await transitionBookingAsVendor(db, va, "not-a-uuid", "confirmed")).ok).toBe(false);
    expect((await cancelBookingAsBuyer(db, buyer, "not-a-uuid")).ok).toBe(false);
  });

  it("buyer A cannot cancel buyer B's booking", async () => {
    const id = await fresh();
    const res = await cancelBookingAsBuyer(db, otherBuyer, id);
    expect(res.ok).toBe(false);
    expect(await statusOf(id)).toBe("pending");
  });

  it("vendor: pending->confirmed ok; pending->completed refused; completed->cancelled refused", async () => {
    const id = await fresh();
    expect((await transitionBookingAsVendor(db, va, id, "completed")).ok).toBe(false);
    expect(await statusOf(id)).toBe("pending");
    expect((await transitionBookingAsVendor(db, va, id, "confirmed")).ok).toBe(true);
    expect(await statusOf(id)).toBe("confirmed");
    const done = await fresh("completed");
    expect((await transitionBookingAsVendor(db, va, done, "cancelled")).ok).toBe(false);
    expect(await statusOf(done)).toBe("completed");
  });

  it("a stale transition (status already changed) updates nothing and returns ok:false", async () => {
    const id = await fresh();
    expect((await transitionBookingAsVendor(db, va, id, "declined")).ok).toBe(true);
    const res = await transitionBookingAsVendor(db, va, id, "confirmed");
    expect(res.ok).toBe(false);
    expect(await statusOf(id)).toBe("declined");
    expect((await cancelBookingAsBuyer(db, buyer, id)).ok).toBe(false);
    expect(await statusOf(id)).toBe("declined");
  });

  it("a suspended vendor can still confirm, decline, complete and cancel existing bookings", async () => {
    const owner = await makeUser(db);
    const v = await makeVendor(db, { ownerId: owner.id, status: "approved" });
    const cat = await makeCategory(db);
    const l = await makeListing(db, { vendorId: v.id, categoryId: cat.id, status: "published" });
    const ctx: VendorCtx = { userId: owner.id, vendorId: v.id, role: "owner" };
    const mk = async () =>
      (await makeBooking(db, { listingId: l.id, vendorId: v.id, buyerId: buyer.userId })).id;
    const p1 = await mk();
    const p2 = await mk();
    const p3 = await mk();
    await db.update(vendors).set({ status: "suspended" }).where(eq(vendors.id, v.id));
    expect((await transitionBookingAsVendor(db, ctx, p1, "confirmed")).ok).toBe(true);
    expect((await transitionBookingAsVendor(db, ctx, p1, "completed")).ok).toBe(true);
    expect((await transitionBookingAsVendor(db, ctx, p2, "declined")).ok).toBe(true);
    expect((await transitionBookingAsVendor(db, ctx, p3, "confirmed")).ok).toBe(true);
    expect((await transitionBookingAsVendor(db, ctx, p3, "cancelled")).ok).toBe(true);
    expect(await statusOf(p1)).toBe("completed");
    expect(await statusOf(p2)).toBe("declined");
    expect(await statusOf(p3)).toBe("cancelled");
  });

  it("a buyer can cancel a confirmed booking of a suspended vendor", async () => {
    const owner = await makeUser(db);
    const v = await makeVendor(db, { ownerId: owner.id, status: "suspended" });
    const cat = await makeCategory(db);
    const l = await makeListing(db, { vendorId: v.id, categoryId: cat.id, status: "published" });
    const b = await makeBooking(db, { listingId: l.id, vendorId: v.id, buyerId: buyer.userId });
    await db.update(bookings).set({ status: "confirmed" }).where(eq(bookings.id, b.id));
    expect((await cancelBookingAsBuyer(db, buyer, b.id)).ok).toBe(true);
    expect(await statusOf(b.id)).toBe("cancelled");
  });

  it("staff can transition bookings", async () => {
    const staffUser = await makeUser(db);
    await db
      .insert(vendorMembers)
      .values({ vendorId: va.vendorId, userId: staffUser.id, role: "staff" });
    const staff: VendorCtx = { userId: staffUser.id, vendorId: va.vendorId, role: "staff" };
    const id = await fresh();
    expect((await transitionBookingAsVendor(db, staff, id, "confirmed")).ok).toBe(true);
    expect(await statusOf(id)).toBe("confirmed");
  });
});

describe("lists", () => {
  it("scopes by vendor and buyer and filters by status", async () => {
    const uv = await makeUser(db);
    const v = await makeVendor(db, { ownerId: uv.id, status: "approved" });
    const cat = await makeCategory(db);
    const l = await makeListing(db, { vendorId: v.id, categoryId: cat.id, status: "published" });
    const b = await makeUser(db, { email: "buyer-list@example.com" });
    const first = await makeBooking(db, { listingId: l.id, vendorId: v.id, buyerId: b.id });
    const second = await makeBooking(db, { listingId: l.id, vendorId: v.id, buyerId: b.id });
    await db.update(bookings).set({ status: "confirmed" }).where(eq(bookings.id, first.id));
    const all = await listVendorBookings(db, v.id);
    expect(all.map((r) => r.id).sort()).toEqual([first.id, second.id].sort());
    expect(all[0].buyerLabel).toBe("buyer-list@example.com");
    expect((await listVendorBookings(db, v.id, "confirmed")).map((r) => r.id)).toEqual([first.id]);
    expect((await listVendorBookings(db, vb.vendorId)).some((r) => r.id === first.id)).toBe(false);
    expect((await listBuyerBookings(db, b.id)).length).toBe(2);
  });
});
