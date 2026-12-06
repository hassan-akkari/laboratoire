import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { VendorCtx } from "@/lib/authz-core";
import type { Db } from "@/lib/db/client";
import { bookings, listingMedia, listings, vendors } from "@/lib/db/schema";
import {
  makeBooking,
  makeCategory,
  makeListing,
  makeUser,
  makeVendor,
} from "@/tests/helpers/fixtures";
import { createTestDb } from "@/tests/helpers/testDb";
import { parseMinor } from "./price";
import { getVendorListing, listVendorListings } from "./queries";
import {
  createListing,
  replaceListingMedia,
  setListingStatus,
  updateListing,
} from "./service";

let db: Db;
let close: () => Promise<void>;
let a: VendorCtx;
let b: VendorCtx;
let leafId: string;

beforeAll(async () => {
  ({ db, close } = await createTestDb());
  const ua = await makeUser(db);
  const ub = await makeUser(db);
  const va = await makeVendor(db, { ownerId: ua.id, status: "approved" });
  const vb = await makeVendor(db, { ownerId: ub.id, status: "approved" });
  a = { userId: ua.id, vendorId: va.id, role: "owner" };
  b = { userId: ub.id, vendorId: vb.id, role: "owner" };
  leafId = (await makeCategory(db)).id;
});
afterAll(() => close());

let n = 0;
const input = (over: Record<string, unknown> = {}) => ({
  title: "Pipe repair",
  slug: `pipe-repair-${++n}-${Math.random().toString(36).slice(2, 6)}`,
  summary: "",
  description: "",
  categoryId: leafId,
  priceModel: "fixed" as const,
  priceFrom: "45.50",
  priceTo: "",
  currency: "EUR",
  delivery: "onsite" as const,
  ...over,
});

async function created(ctx: VendorCtx = a, over: Record<string, unknown> = {}) {
  const res = await createListing(db, ctx, input(over));
  if (!res.ok) throw new Error(res.error);
  return res.data.id;
}
const row = async (id: string) =>
  (await db.select().from(listings).where(eq(listings.id, id)))[0];
const mediaRows = (id: string) =>
  db.select().from(listingMedia).where(eq(listingMedia.listingId, id));
const setVendorStatus = (id: string, status: "approved" | "suspended") =>
  db.update(vendors).set({ status }).where(eq(vendors.id, id));

const media = (over: Record<string, unknown>[] = [{ isCover: true }]) =>
  over.map((o, i) => ({ url: `https://cdn.example.com/${i}.jpg`, alt: "", ...o })) as {
    url: string;
    alt: string;
    isCover: boolean;
  }[];

describe("price parsing", () => {
  it("converts '45.50' to 4550 minor units", async () => {
    expect(parseMinor("45.50")).toBe(4550);
    expect(parseMinor("45.5")).toBe(4550);
    expect(parseMinor("45")).toBe(4500);
    expect(parseMinor("0.07")).toBe(7);
    for (const bad of ["1.005", "1e3", "-1", "", "4,5", "1.", ".5", "abc"]) {
      expect(parseMinor(bad), bad).toBeNull();
    }
    const id = await created(a, { priceFrom: "45.50" });
    expect((await row(id)).priceFromMinor).toBe(4550);
  });

  it("rejects a price with three decimals on the field", async () => {
    const res = await createListing(db, a, input({ priceFrom: "1.005" }));
    expect(res).toMatchObject({ ok: false, field: "priceFrom" });
  });
});

describe("tenant isolation", () => {
  it("vendor A cannot update, publish, archive or edit media of vendor B's listing", async () => {
    const id = await created(b);
    const before = await row(id);

    const upd = await updateListing(db, a, id, input({ title: "Hijacked" }));
    const pub = await setListingStatus(db, a, id, "published");
    const arc = await setListingStatus(db, a, id, "archived");
    const med = await replaceListingMedia(db, a, id, media());

    for (const r of [upd, pub, arc, med]) expect(r.ok).toBe(false);
    expect(await row(id)).toEqual(before);
    expect(await mediaRows(id)).toHaveLength(0);
  });
});

describe("getVendorListing", () => {
  it("returns the vendor's own listing and null for another vendor's", async () => {
    const id = await created(a);
    expect((await getVendorListing(db, a.vendorId, id))?.listing.id).toBe(id);
    expect(await getVendorListing(db, b.vendorId, id)).toBeNull();
  });

  it("returns null for a non-UUID id from the URL instead of a database error", async () => {
    for (const bad of ["not-a-uuid", "1", "", "' OR 1=1 --", `${crypto.randomUUID()}x`]) {
      await expect(getVendorListing(db, a.vendorId, bad)).resolves.toBeNull();
    }
  });
});

describe("roles and vendor status", () => {
  it("staff cannot create or edit listings", async () => {
    const staff: VendorCtx = { ...a, role: "staff" };
    const id = await created(a);
    const before = await row(id);
    expect((await createListing(db, staff, input())).ok).toBe(false);
    expect((await updateListing(db, staff, id, input({ title: "Nope" }))).ok).toBe(false);
    expect((await setListingStatus(db, staff, id, "published")).ok).toBe(false);
    expect((await replaceListingMedia(db, staff, id, media())).ok).toBe(false);
    expect(await row(id)).toEqual(before);
  });

  it("refuses any change while the vendor is suspended", async () => {
    const id = await created(a);
    const before = await row(id);
    await setVendorStatus(a.vendorId, "suspended");
    try {
      expect((await createListing(db, a, input())).ok).toBe(false);
      expect((await updateListing(db, a, id, input({ title: "Nope" }))).ok).toBe(false);
      expect((await setListingStatus(db, a, id, "published")).ok).toBe(false);
      expect((await replaceListingMedia(db, a, id, media())).ok).toBe(false);
      expect(await row(id)).toEqual(before);
    } finally {
      await setVendorStatus(a.vendorId, "approved");
    }
  });

  it("fails closed when the vendor row is missing", async () => {
    const ghost: VendorCtx = { ...a, vendorId: "00000000-0000-4000-8000-000000000000" };
    expect((await createListing(db, ghost, input())).ok).toBe(false);
  });
});

describe("categories", () => {
  it("refuses a non-leaf or inactive category", async () => {
    const parent = await makeCategory(db);
    await makeCategory(db, { parentId: parent.id });
    const inactive = await makeCategory(db, { active: false });
    const nonLeaf = await createListing(db, a, input({ categoryId: parent.id }));
    const off = await createListing(db, a, input({ categoryId: inactive.id }));
    expect(nonLeaf).toMatchObject({ ok: false, field: "categoryId" });
    expect(off).toMatchObject({ ok: false, field: "categoryId" });
    const id = await created(a);
    expect((await updateListing(db, a, id, input({ categoryId: parent.id }))).ok).toBe(false);
    expect((await row(id)).categoryId).toBe(leafId);
  });
});

describe("status", () => {
  it("a vendor cannot move a listing out of 'removed'", async () => {
    const listing = await makeListing(db, {
      vendorId: a.vendorId,
      categoryId: leafId,
      status: "removed",
    });
    for (const to of ["draft", "published", "paused", "archived"] as const) {
      expect((await setListingStatus(db, a, listing.id, to)).ok).toBe(false);
    }
    expect((await updateListing(db, a, listing.id, input({ title: "Edited" }))).ok).toBe(false);
    const live = await created(a);
    expect((await setListingStatus(db, a, live, "removed" as never)).ok).toBe(false);
    expect((await row(listing.id)).status).toBe("removed");
    expect((await row(listing.id)).title).toBe("Test listing");
    expect((await row(live)).status).toBe("draft");
  });

  it("archiving keeps the row and its bookings; the slug stays taken", async () => {
    const listing = await makeListing(db, { vendorId: a.vendorId, categoryId: leafId });
    const buyer = await makeUser(db);
    const booking = await makeBooking(db, {
      listingId: listing.id,
      vendorId: a.vendorId,
      buyerId: buyer.id,
    });
    expect((await setListingStatus(db, a, listing.id, "archived")).ok).toBe(true);
    expect((await row(listing.id)).status).toBe("archived");
    expect(await db.select().from(bookings).where(eq(bookings.id, booking.id))).toHaveLength(1);
    expect((await listVendorListings(db, a.vendorId)).some((r) => r.id === listing.id)).toBe(
      false,
    );
    const again = await createListing(db, a, input({ slug: listing.slug }));
    expect(again).toMatchObject({ ok: false, field: "slug" });
  });

  it("moves draft to published and then to paused", async () => {
    const id = await created(a);
    expect((await setListingStatus(db, a, id, "published")).ok).toBe(true);
    expect((await row(id)).status).toBe("published");
    expect((await setListingStatus(db, a, id, "paused")).ok).toBe(true);
    expect((await row(id)).status).toBe("paused");
  });
});

describe("media", () => {
  it("replaceListingMedia with two covers is refused", async () => {
    const id = await created(a);
    expect((await replaceListingMedia(db, a, id, media([{ isCover: true }]))).ok).toBe(true);
    const res = await replaceListingMedia(
      db,
      a,
      id,
      media([{ isCover: true }, { isCover: true }]),
    );
    expect(res.ok).toBe(false);
    expect(await mediaRows(id)).toHaveLength(1);
  });

  it("refuses non-https URLs, no cover, and more than 12 items", async () => {
    const id = await created(a);
    for (const url of [
      "javascript:alert(1)",
      "data:text/html,x",
      "http://x.example/a.jpg",
      "/a.jpg",
    ]) {
      const res = await replaceListingMedia(db, a, id, [{ url, alt: "", isCover: true }]);
      expect(res.ok, url).toBe(false);
    }
    expect((await replaceListingMedia(db, a, id, media([{ isCover: false }]))).ok).toBe(false);
    const many = media(Array.from({ length: 13 }, (_, i) => ({ isCover: i === 0 })));
    expect((await replaceListingMedia(db, a, id, many)).ok).toBe(false);
    expect(await mediaRows(id)).toHaveLength(0);
  });

  it("replaces the set and keeps the given order", async () => {
    const id = await created(a);
    await replaceListingMedia(db, a, id, media([{ isCover: true }, { isCover: false }]));
    await replaceListingMedia(db, a, id, media([{ isCover: false }, { isCover: true }]));
    const rows = await mediaRows(id);
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.isCover)?.sortOrder).toBe(1);
    expect((await replaceListingMedia(db, a, id, [])).ok).toBe(true);
    expect(await mediaRows(id)).toHaveLength(0);
  });
});

describe("slug", () => {
  it("duplicate slug within the vendor returns field:'slug'; the same slug under another vendor is fine", async () => {
    const slug = `shared-slug-${Math.random().toString(36).slice(2, 6)}`;
    expect((await createListing(db, a, input({ slug }))).ok).toBe(true);
    expect(await createListing(db, a, input({ slug }))).toMatchObject({
      ok: false,
      field: "slug",
    });
    expect((await createListing(db, b, input({ slug }))).ok).toBe(true);
    const other = await created(a);
    expect(await updateListing(db, a, other, input({ slug }))).toMatchObject({
      ok: false,
      field: "slug",
    });
  });
});

describe("price rules", () => {
  it("quote clears prices; range requires an ordered upper bound", async () => {
    const q = await created(a, { priceModel: "quote", priceFrom: "", priceTo: "" });
    expect(await row(q)).toMatchObject({ priceFromMinor: null, priceToMinor: null });
    const bad = await createListing(
      db,
      a,
      input({ priceModel: "range", priceFrom: "50", priceTo: "40" }),
    );
    expect(bad).toMatchObject({ ok: false, field: "priceTo" });
    const ok = await created(a, { priceModel: "range", priceFrom: "50", priceTo: "80.25" });
    expect(await row(ok)).toMatchObject({ priceFromMinor: 5000, priceToMinor: 8025 });
    const fixed = await created(a, { priceModel: "fixed", priceFrom: "10", priceTo: "99" });
    expect((await row(fixed)).priceToMinor).toBeNull();
  });
});
