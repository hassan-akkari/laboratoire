import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import {
  auditEvents,
  serviceAreas,
  vendorMembers,
  vendors,
} from "@/lib/db/schema";
import { makeUser, makeVendor } from "@/tests/helpers/fixtures";
import { createTestDb } from "@/tests/helpers/testDb";
import type { VendorCtx } from "@/lib/authz-core";
import {
  addServiceArea,
  createVendor,
  removeServiceArea,
  submitForReview,
  updateVendorProfile,
} from "./service";

let db: Db;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDb());
});
afterAll(() => close());

let n = 0;
const input = (over: Record<string, unknown> = {}) => ({
  displayName: "Studio Test",
  slug: `studio-test-${++n}-${Math.random().toString(36).slice(2, 8)}`,
  description: "",
  timezone: "Europe/Zurich",
  locale: "en" as const,
  worksOnSite: false,
  ...over,
});

async function ctxFor(
  role: VendorCtx["role"],
  status: Parameters<typeof makeVendor>[1]["status"] = "draft",
) {
  const owner = await makeUser(db);
  const vendor = await makeVendor(db, { ownerId: owner.id, status });
  if (role === "owner") {
    return { owner, vendor, ctx: { userId: owner.id, vendorId: vendor.id, role } };
  }
  const member = await makeUser(db);
  await db
    .insert(vendorMembers)
    .values({ vendorId: vendor.id, userId: member.id, role });
  return { owner, vendor, ctx: { userId: member.id, vendorId: vendor.id, role } };
}

describe("createVendor", () => {
  it("createVendor creates a draft vendor with the caller as owner", async () => {
    const u = await makeUser(db);
    const res = await createVendor(
      db,
      { userId: u.id },
      input({
        worksOnSite: true,
        area: { country: "CH", city: "Zürich", radiusKm: 20 },
      }),
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const [v] = await db.select().from(vendors).where(eq(vendors.id, res.data.vendorId));
    expect(v.status).toBe("draft");
    const [m] = await db.select().from(vendorMembers).where(eq(vendorMembers.vendorId, v.id));
    expect(m).toMatchObject({ userId: u.id, role: "owner" });
    const [a] = await db.select().from(serviceAreas).where(eq(serviceAreas.vendorId, v.id));
    expect(a).toMatchObject({ city: "Zürich", cityKey: "zurich", country: "CH" });
  });

  it("createVendor refuses a second vendor for the same user", async () => {
    const u = await makeUser(db);
    expect((await createVendor(db, { userId: u.id }, input())).ok).toBe(true);
    const second = await createVendor(db, { userId: u.id }, input());
    expect(second.ok).toBe(false);
  });

  it("createVendor returns field:'slug' when the slug is taken", async () => {
    const a = await makeUser(db);
    const b = await makeUser(db);
    const first = await createVendor(db, { userId: a.id }, input({ slug: "taken-slug" }));
    expect(first.ok).toBe(true);
    const res = await createVendor(db, { userId: b.id }, input({ slug: "taken-slug" }));
    expect(res).toMatchObject({ ok: false, field: "slug" });
  });

  it("createVendor maps a unique-violation race on slug to field:'slug', not a throw", async () => {
    const rival = await makeUser(db);
    const me = await makeUser(db);
    // The pre-check runs first and sees nothing. The rival row then lands in the
    // gap, right before the transaction opens, so the insert hits the unique index.
    const racing = new Proxy(db, {
      get(target, prop, receiver) {
        if (prop === "transaction") {
          return async (...args: Parameters<Db["transaction"]>) => {
            const [v] = await target
              .insert(vendors)
              .values({ slug: "race-slug", displayName: "Rival", timezone: "Europe/Zurich" })
              .returning();
            await target
              .insert(vendorMembers)
              .values({ vendorId: v.id, userId: rival.id, role: "owner" });
            return target.transaction(...args);
          };
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    const res = await createVendor(racing, { userId: me.id }, input({ slug: "race-slug" }));
    expect(res).toMatchObject({ ok: false, field: "slug" });
    const mine = await db.select().from(vendorMembers).where(eq(vendorMembers.userId, me.id));
    expect(mine).toHaveLength(0);
  });

  it("createVendor requires an area when worksOnSite is true", async () => {
    const u = await makeUser(db);
    const res = await createVendor(db, { userId: u.id }, input({ worksOnSite: true }));
    expect(res).toMatchObject({ ok: false, field: "area" });
  });
});

describe("updateVendorProfile", () => {
  it("updateVendorProfile by staff is refused", async () => {
    const { ctx, vendor } = await ctxFor("staff");
    const res = await updateVendorProfile(db, ctx, {
      displayName: "Hacked",
      slug: vendor.slug,
      timezone: "Europe/Zurich",
    });
    expect(res.ok).toBe(false);
    const [v] = await db.select().from(vendors).where(eq(vendors.id, vendor.id));
    expect(v.displayName).toBe("Test Vendor");
  });

  it("updateVendorProfile cannot change the slug of an approved vendor", async () => {
    const { ctx, vendor } = await ctxFor("owner", "approved");
    const res = await updateVendorProfile(db, ctx, {
      displayName: "Renamed",
      slug: "brand-new-slug",
      timezone: "Europe/Zurich",
    });
    expect(res).toMatchObject({ ok: false, field: "slug" });
    const [v] = await db.select().from(vendors).where(eq(vendors.id, vendor.id));
    expect(v.slug).toBe(vendor.slug);
    expect(v.displayName).toBe("Test Vendor");
  });
});

describe("submitForReview", () => {
  it("submitForReview moves draft -> pending_review and writes an audit event", async () => {
    const { ctx, vendor, owner } = await ctxFor("owner", "draft");
    const res = await submitForReview(db, ctx);
    expect(res.ok).toBe(true);
    const [v] = await db.select().from(vendors).where(eq(vendors.id, vendor.id));
    expect(v.status).toBe("pending_review");
    const events = await db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.entityId, vendor.id));
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      action: "vendor.submitted",
      entityType: "vendor",
      actorId: owner.id,
      actorEmail: owner.email,
    });
  });

  it("submitForReview by a manager is refused", async () => {
    const { ctx, vendor } = await ctxFor("manager", "draft");
    const res = await submitForReview(db, ctx);
    expect(res.ok).toBe(false);
    const [v] = await db.select().from(vendors).where(eq(vendors.id, vendor.id));
    expect(v.status).toBe("draft");
  });

  it("submitForReview on an approved vendor changes nothing", async () => {
    const { ctx, vendor } = await ctxFor("owner", "approved");
    const res = await submitForReview(db, ctx);
    expect(res.ok).toBe(false);
    const [v] = await db.select().from(vendors).where(eq(vendors.id, vendor.id));
    expect(v.status).toBe("approved");
    const events = await db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.entityId, vendor.id));
    expect(events).toHaveLength(0);
  });
});

describe("service areas", () => {
  it("removeServiceArea cannot remove another vendor's area", async () => {
    const mine = await ctxFor("owner");
    const other = await ctxFor("owner");
    const added = await addServiceArea(db, other.ctx, { country: "CH", city: "Bern" });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const res = await removeServiceArea(db, mine.ctx, added.data.id);
    expect(res.ok).toBe(false);
    const rows = await db.select().from(serviceAreas).where(eq(serviceAreas.id, added.data.id));
    expect(rows).toHaveLength(1);
  });

  it("addServiceArea on a suspended vendor is refused", async () => {
    const { ctx, vendor } = await ctxFor("owner", "suspended");
    const res = await addServiceArea(db, ctx, { country: "CH", city: "Bern" });
    expect(res.ok).toBe(false);
    const rows = await db.select().from(serviceAreas).where(eq(serviceAreas.vendorId, vendor.id));
    expect(rows).toHaveLength(0);
  });

  it("removeServiceArea on a suspended vendor is refused", async () => {
    const { ctx, vendor } = await ctxFor("owner", "approved");
    const added = await addServiceArea(db, ctx, { country: "CH", city: "Bern" });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    await db.update(vendors).set({ status: "suspended" }).where(eq(vendors.id, vendor.id));
    const res = await removeServiceArea(db, ctx, added.data.id);
    expect(res.ok).toBe(false);
    const rows = await db.select().from(serviceAreas).where(eq(serviceAreas.vendorId, vendor.id));
    expect(rows).toHaveLength(1);
  });
});
