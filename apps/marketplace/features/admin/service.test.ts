import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdminCtx } from "@/lib/authz-core";
import type { Db } from "@/lib/db/client";
import { auditEvents, listings, vendors } from "@/lib/db/schema";
import {
  makeCategory,
  makeListing,
  makePasskey,
  makeUser,
  makeVendor,
} from "@/tests/helpers/fixtures";
import { createTestDb } from "@/tests/helpers/testDb";
import {
  getAdminCounts,
  listAuditEvents,
  listUsersForAdmin,
  listVendorsForAdmin,
  searchListingsForAdmin,
} from "./queries";
import { moderateListing, reviewVendor } from "./service";

let db: Db;
let close: () => Promise<void>;
let ctx: AdminCtx;

const GHOST = "00000000-0000-4000-8000-000000000000";

beforeAll(async () => {
  ({ db, close } = await createTestDb());
  const admin = await makeUser(db, { email: "admin@example.com", role: "admin" });
  ctx = { userId: admin.id, email: admin.email };
});
afterAll(() => close());

async function vendorIn(status: "draft" | "pending_review" | "approved" | "suspended") {
  const owner = await makeUser(db);
  return makeVendor(db, { ownerId: owner.id, status });
}
const vendorRow = async (id: string) =>
  (await db.select().from(vendors).where(eq(vendors.id, id)))[0];
const auditFor = (entityId: string) =>
  db.select().from(auditEvents).where(eq(auditEvents.entityId, entityId));

describe("reviewVendor", () => {
  it("approve: pending_review -> approved, sets reviewed_by, writes audit vendor.approved", async () => {
    const v = await vendorIn("pending_review");
    const res = await reviewVendor(db, ctx, v.id, "approved");
    expect(res.ok).toBe(true);
    const row = await vendorRow(v.id);
    expect(row.status).toBe("approved");
    expect(row.reviewedBy).toBe(ctx.userId);
    expect(row.reviewedAt).toBeInstanceOf(Date);
    const audit = await auditFor(v.id);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      action: "vendor.approved",
      entityType: "vendor",
      actorId: ctx.userId,
      actorEmail: ctx.email,
    });
  });

  it("reject without a note is refused", async () => {
    const v = await vendorIn("pending_review");
    const res = await reviewVendor(db, ctx, v.id, "rejected", "   ");
    expect(res.ok).toBe(false);
    expect((await vendorRow(v.id)).status).toBe("pending_review");
    expect(await auditFor(v.id)).toHaveLength(0);
  });

  it("reject with a note stores the trimmed note", async () => {
    const v = await vendorIn("pending_review");
    const res = await reviewVendor(db, ctx, v.id, "rejected", "  Missing details ");
    expect(res.ok).toBe(true);
    const row = await vendorRow(v.id);
    expect(row.status).toBe("rejected");
    expect(row.reviewNote).toBe("Missing details");
  });

  it("approve on a draft vendor is refused", async () => {
    const v = await vendorIn("draft");
    const res = await reviewVendor(db, ctx, v.id, "approved");
    expect(res.ok).toBe(false);
    expect((await vendorRow(v.id)).status).toBe("draft");
    expect(await auditFor(v.id)).toHaveLength(0);
  });

  it("refuses an unknown vendor, a bad id and an over-long note", async () => {
    expect((await reviewVendor(db, ctx, GHOST, "approved")).ok).toBe(false);
    expect((await reviewVendor(db, ctx, "not-a-uuid", "approved")).ok).toBe(false);
    const v = await vendorIn("pending_review");
    expect((await reviewVendor(db, ctx, v.id, "rejected", "x".repeat(1001))).ok).toBe(false);
    expect((await vendorRow(v.id)).status).toBe("pending_review");
  });

  it("suspend then reinstate returns to approved", async () => {
    const v = await vendorIn("approved");
    expect((await reviewVendor(db, ctx, v.id, "suspended", "Complaint")).ok).toBe(true);
    expect((await vendorRow(v.id)).status).toBe("suspended");
    expect((await reviewVendor(db, ctx, v.id, "approved")).ok).toBe(true);
    expect((await vendorRow(v.id)).status).toBe("approved");
    expect((await auditFor(v.id)).map((a) => a.action).sort()).toEqual([
      "vendor.approved",
      "vendor.suspended",
    ]);
  });

  it("audit row and status change commit together", async () => {
    const v = await vendorIn("pending_review");
    await db.execute(
      `CREATE FUNCTION fail_audit() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'audit blocked'; END; $$ LANGUAGE plpgsql`,
    );
    await db.execute(
      `CREATE TRIGGER fail_audit_trg BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION fail_audit()`,
    );
    try {
      await expect(reviewVendor(db, ctx, v.id, "approved")).rejects.toThrow();
    } finally {
      await db.execute(`DROP TRIGGER fail_audit_trg ON audit_events`);
      await db.execute(`DROP FUNCTION fail_audit()`);
    }
    const row = await vendorRow(v.id);
    expect(row.status).toBe("pending_review");
    expect(row.reviewedBy).toBeNull();
    expect(await auditFor(v.id)).toHaveLength(0);
  });
});

describe("moderateListing", () => {
  async function listingIn(status: "published" | "removed" | "draft") {
    const v = await vendorIn("approved");
    const c = await makeCategory(db);
    return makeListing(db, { vendorId: v.id, categoryId: c.id, status });
  }
  const listingStatus = async (id: string) =>
    (await db.select().from(listings).where(eq(listings.id, id)))[0].status;

  it("restore puts a removed listing on 'paused', never 'published'", async () => {
    const l = await listingIn("removed");
    expect((await moderateListing(db, ctx, l.id, "restore")).ok).toBe(true);
    expect(await listingStatus(l.id)).toBe("paused");
    expect((await auditFor(l.id))[0].action).toBe("listing.restored");
  });

  it("remove works from any status and audits; restore of a non-removed listing is refused", async () => {
    const l = await listingIn("published");
    expect((await moderateListing(db, ctx, l.id, "restore")).ok).toBe(false);
    expect(await listingStatus(l.id)).toBe("published");
    expect((await moderateListing(db, ctx, l.id, "remove")).ok).toBe(true);
    expect(await listingStatus(l.id)).toBe("removed");
    expect((await moderateListing(db, ctx, l.id, "remove")).ok).toBe(false);
    expect((await auditFor(l.id)).map((a) => a.action)).toEqual(["listing.removed"]);
    expect((await moderateListing(db, ctx, GHOST, "remove")).ok).toBe(false);
    expect((await moderateListing(db, ctx, l.id, "bogus" as "remove")).ok).toBe(false);
  });
});

describe("admin queries", () => {
  it("counts, lists and searches", async () => {
    const before = await getAdminCounts(db);
    const v = await vendorIn("pending_review");
    const c = await makeCategory(db);
    const l = await makeListing(db, { vendorId: v.id, categoryId: c.id, status: "published" });
    await db.update(listings).set({ title: "100%_Special\\Cut" }).where(eq(listings.id, l.id));
    const after = await getAdminCounts(db);
    expect(after.vendorsPending).toBe(before.vendorsPending + 1);
    expect(after.vendors).toBe(before.vendors + 1);
    expect(after.listings).toBe(before.listings + 1);
    expect(after.users).toBe(before.users + 1);

    const pending = await listVendorsForAdmin(db, "pending_review");
    expect(pending.some((r) => r.id === v.id)).toBe(true);
    expect(pending.every((r) => r.status === "pending_review")).toBe(true);

    expect((await searchListingsForAdmin(db, " 100%_Special\\Cut ")).map((r) => r.id)).toEqual([l.id]);
    expect((await searchListingsForAdmin(db, "%")).map((r) => r.id)).toEqual([l.id]);
    expect(await searchListingsForAdmin(db, "10_")).toEqual([]);
    expect(await searchListingsForAdmin(db, "S%l")).toEqual([]);
    expect(await searchListingsForAdmin(db, "x".repeat(101))).toEqual([]);
  });

  it("users list has an explicit column set; audit list is capped and newest first", async () => {
    const u = await makeUser(db);
    await makePasskey(db, { userId: u.id });
    const rows = await listUsersForAdmin(db);
    const mine = rows.find((r) => r.id === u.id)!;
    expect(mine.passkeys).toBe(1);
    expect(Object.keys(mine).sort()).toEqual(
      ["createdAt", "email", "id", "passkeys", "role", "vendorSlug"].sort(),
    );
    const v = await vendorIn("pending_review");
    await reviewVendor(db, ctx, v.id, "approved");
    const events = await listAuditEvents(db, 100000);
    expect(events.length).toBeLessThanOrEqual(200);
    expect(events[0].entityId).toBe(v.id);
  });

  it("the overview's 10 most recent audit events are the newest ten, newest first", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 12; i++) {
      const v = await vendorIn("pending_review");
      await reviewVendor(db, ctx, v.id, "approved");
      ids.push(v.id);
    }
    const recent = await listAuditEvents(db, 10);
    expect(recent.map((e) => e.entityId)).toEqual(ids.slice(-10).reverse());
  });
});
