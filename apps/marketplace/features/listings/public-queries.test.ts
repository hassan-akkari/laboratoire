import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { categories, listings, vendors } from "@/lib/db/schema";
import { getPublicVendor } from "@/features/vendors/public-queries";
import {
  makeCategory,
  makeListing,
  makeMedia,
  makeServiceArea,
  makeUser,
  makeVendor,
} from "@/tests/helpers/fixtures";
import { createTestDb } from "@/tests/helpers/testDb";
import { isPubliclyVisible } from "./visibility";
import {
  getPublicListing,
  listPublicListingsByCategory,
  listRecentPublicListings,
  parentCategory,
  publicListingCondition,
} from "./public-queries";

let db: Db;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDb());
});
afterAll(() => close());

type VStatus = "draft" | "pending_review" | "approved" | "suspended" | "rejected";

async function vendorWith(status: VStatus) {
  const owner = await makeUser(db);
  return makeVendor(db, { ownerId: owner.id, status });
}
const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

describe("public listing visibility (SQL)", () => {
  it("returns only listings that are published AND vendor approved AND category active AND parent active", async () => {
    const approved = await vendorWith("approved");
    const cat = await makeCategory(db);
    const inactiveCat = await makeCategory(db, { active: false });
    const inactiveParent = await makeCategory(db, { active: false });
    const childOfInactive = await makeCategory(db, { parentId: inactiveParent.id });
    const activeParent = await makeCategory(db);
    const childOfActive = await makeCategory(db, { parentId: activeParent.id });

    const good = await makeListing(db, { vendorId: approved.id, categoryId: cat.id, status: "published" });
    const goodChild = await makeListing(db, { vendorId: approved.id, categoryId: childOfActive.id, status: "published" });

    const bad: string[] = [];
    for (const status of ["draft", "paused", "archived", "removed"] as const)
      bad.push((await makeListing(db, { vendorId: approved.id, categoryId: cat.id, status })).id);
    for (const vs of ["draft", "pending_review", "suspended", "rejected"] as const) {
      const v = await vendorWith(vs);
      bad.push((await makeListing(db, { vendorId: v.id, categoryId: cat.id, status: "published" })).id);
    }
    bad.push((await makeListing(db, { vendorId: approved.id, categoryId: inactiveCat.id, status: "published" })).id);
    bad.push((await makeListing(db, { vendorId: approved.id, categoryId: childOfInactive.id, status: "published" })).id);

    const out = ids(await listRecentPublicListings(db, "en", 48));
    expect(out).toContain(good.id);
    expect(out).toContain(goodChild.id);
    for (const id of bad) expect(out).not.toContain(id);
  });

  it("a published listing appears the moment its vendor is approved", async () => {
    const v = await vendorWith("pending_review");
    const cat = await makeCategory(db);
    const l = await makeListing(db, { vendorId: v.id, categoryId: cat.id, status: "published" });
    expect(ids(await listRecentPublicListings(db, "en", 48))).not.toContain(l.id);
    await db.update(vendors).set({ status: "approved" }).where(eq(vendors.id, v.id));
    expect(ids(await listRecentPublicListings(db, "en", 48))).toContain(l.id);
  });

  it("matches isPubliclyVisible row by row", async () => {
    const parents = [null, true, false] as const;
    const fixtures: { id: string; args: Parameters<typeof isPubliclyVisible>[0] }[] = [];
    for (const listingStatus of ["draft", "published", "paused", "archived", "removed"] as const)
      for (const vendorStatus of ["draft", "pending_review", "approved", "suspended", "rejected"] as const)
        for (const categoryActive of [true, false])
          for (const parentActive of parents) {
            const parentRow =
              parentActive === null ? undefined : await makeCategory(db, { active: parentActive });
            const cat = await makeCategory(db, { active: categoryActive, parentId: parentRow?.id });
            const v = await vendorWith(vendorStatus);
            const l = await makeListing(db, { vendorId: v.id, categoryId: cat.id, status: listingStatus });
            fixtures.push({ id: l.id, args: { listingStatus, vendorStatus, categoryActive, parentActive } });
          }
    const rows = await db
      .select({ id: listings.id })
      .from(listings)
      .innerJoin(vendors, eq(vendors.id, listings.vendorId))
      .innerJoin(categories, eq(categories.id, listings.categoryId))
      .leftJoin(parentCategory, eq(parentCategory.id, categories.parentId))
      .where(publicListingCondition());
    const visible = new Set(rows.map((r) => r.id));
    for (const f of fixtures)
      expect(visible.has(f.id), JSON.stringify(f.args)).toBe(isPubliclyVisible(f.args));
    expect(fixtures.some((f) => visible.has(f.id))).toBe(true);
  }, 180_000);
});

describe("city filter", () => {
  it("'zurich', 'Zürich' and ' ZURICH ' all match a vendor area entered as 'Zürich'", async () => {
    const v = await vendorWith("approved");
    await makeServiceArea(db, { vendorId: v.id, city: "Zürich" });
    const cat = await makeCategory(db);
    const l = await makeListing(db, { vendorId: v.id, categoryId: cat.id, status: "published" });
    for (const city of ["zurich", "Zürich", " ZURICH "]) {
      const out = await listPublicListingsByCategory(db, "en", cat.slug, { country: "CH", city });
      expect(ids(out ?? []), city).toEqual([l.id]);
    }
  });

  it("excludes an onsite listing whose vendor has no area in that city", async () => {
    const v = await vendorWith("approved");
    await makeServiceArea(db, { vendorId: v.id, city: "Bern" });
    const cat = await makeCategory(db);
    await makeListing(db, { vendorId: v.id, categoryId: cat.id, status: "published", delivery: "onsite" });
    const out = await listPublicListingsByCategory(db, "en", cat.slug, { country: "CH", city: "Zurich" });
    expect(out).toEqual([]);
  });

  it("includes remote and both listings regardless of area", async () => {
    const v = await vendorWith("approved");
    const cat = await makeCategory(db);
    const remote = await makeListing(db, { vendorId: v.id, categoryId: cat.id, status: "published", delivery: "remote" });
    const both = await makeListing(db, { vendorId: v.id, categoryId: cat.id, status: "published", delivery: "both" });
    const onsite = await makeListing(db, { vendorId: v.id, categoryId: cat.id, status: "published", delivery: "onsite" });
    const out = ids((await listPublicListingsByCategory(db, "en", cat.slug, { country: "CH", city: "Zurich" })) ?? []);
    expect(out.sort()).toEqual([remote.id, both.id].sort());
    expect(out).not.toContain(onsite.id);
  });
});

describe("categories", () => {
  it("a parent category page aggregates its children's listings", async () => {
    const v = await vendorWith("approved");
    const parent = await makeCategory(db);
    const c1 = await makeCategory(db, { parentId: parent.id });
    const c2 = await makeCategory(db, { parentId: parent.id });
    const inactiveChild = await makeCategory(db, { parentId: parent.id, active: false });
    const other = await makeCategory(db);
    const l1 = await makeListing(db, { vendorId: v.id, categoryId: c1.id, status: "published" });
    const l2 = await makeListing(db, { vendorId: v.id, categoryId: c2.id, status: "published" });
    const hidden = await makeListing(db, { vendorId: v.id, categoryId: inactiveChild.id, status: "published" });
    const elsewhere = await makeListing(db, { vendorId: v.id, categoryId: other.id, status: "published" });
    const out = ids((await listPublicListingsByCategory(db, "en", parent.slug, {})) ?? []);
    expect(out.sort()).toEqual([l1.id, l2.id].sort());
    expect(out).not.toContain(hidden.id);
    expect(out).not.toContain(elsewhere.id);
  });

  it("returns null for unknown, malformed or inactive categories", async () => {
    const inactive = await makeCategory(db, { active: false });
    const offParent = await makeCategory(db, { active: false });
    const childOfOff = await makeCategory(db, { parentId: offParent.id });
    expect(await listPublicListingsByCategory(db, "en", inactive.slug, {})).toBeNull();
    expect(await listPublicListingsByCategory(db, "en", childOfOff.slug, {})).toBeNull();
    expect(await listPublicListingsByCategory(db, "en", "no-such-category", {})).toBeNull();
    expect(await listPublicListingsByCategory(db, "en", "NOT A SLUG!", {})).toBeNull();
  });
});

describe("detail and vendor pages", () => {
  it("getPublicListing returns null for a suspended vendor's listing", async () => {
    const v = await vendorWith("suspended");
    const cat = await makeCategory(db);
    const l = await makeListing(db, { vendorId: v.id, categoryId: cat.id, status: "published" });
    expect(await getPublicListing(db, v.slug, l.slug)).toBeNull();
  });

  it("getPublicListing returns an allow-listed detail with media and visible siblings only", async () => {
    const v = await vendorWith("approved");
    const cat = await makeCategory(db);
    const l = await makeListing(db, { vendorId: v.id, categoryId: cat.id, status: "published" });
    const sibling = await makeListing(db, { vendorId: v.id, categoryId: cat.id, status: "published" });
    const draft = await makeListing(db, { vendorId: v.id, categoryId: cat.id, status: "draft" });
    await makeMedia(db, { listingId: l.id, url: "https://example.com/a.jpg", alt: "A", isCover: true });
    const d = await getPublicListing(db, v.slug, l.slug);
    expect(d?.id).toBe(l.id);
    expect(d?.media.map((m) => m.url)).toEqual(["https://example.com/a.jpg"]);
    expect(ids(d?.moreFromVendor ?? [])).toEqual([sibling.id]);
    expect(Object.keys(d ?? {})).not.toContain("reviewNote");
    expect(await getPublicListing(db, v.slug, draft.slug)).toBeNull();
    expect(await getPublicListing(db, "Bad Slug", l.slug)).toBeNull();
  });

  it("getPublicVendor returns null for a draft vendor", async () => {
    const v = await vendorWith("draft");
    expect(await getPublicVendor(db, v.slug)).toBeNull();
  });

  it("getPublicVendor lists only the vendor's visible listings and no private fields", async () => {
    const v = await vendorWith("approved");
    const cat = await makeCategory(db);
    const off = await makeCategory(db, { active: false });
    const live = await makeListing(db, { vendorId: v.id, categoryId: cat.id, status: "published" });
    const hiddenCat = await makeListing(db, { vendorId: v.id, categoryId: off.id, status: "published" });
    const paused = await makeListing(db, { vendorId: v.id, categoryId: cat.id, status: "paused" });
    const pv = await getPublicVendor(db, v.slug);
    expect(ids(pv?.listings ?? [])).toEqual([live.id]);
    expect(ids(pv?.listings ?? [])).not.toContain(hiddenCat.id);
    expect(ids(pv?.listings ?? [])).not.toContain(paused.id);
    const keys = Object.keys(pv ?? {});
    for (const k of ["reviewNote", "reviewedBy", "contactEmail", "status", "id"]) expect(keys).not.toContain(k);
  });
});
