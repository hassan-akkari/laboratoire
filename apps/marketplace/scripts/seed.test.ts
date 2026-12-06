import type { PgTable } from "drizzle-orm/pg-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  getPublicListing,
  listPublicListingsByCategory,
  listRecentPublicListings,
} from "@/features/listings/public-queries";
import { getPublicVendor } from "@/features/vendors/public-queries";
import type { Db } from "@/lib/db/client";
import {
  auditEvents,
  bookings,
  categories,
  categoryTranslations,
  listingMedia,
  listings,
  serviceAreas,
  user,
  vendorMembers,
  vendors,
} from "@/lib/db/schema";
import { createTestDb } from "@/tests/helpers/testDb";
import { DEMO_VENDORS, seed, seedRefusal } from "./seed";

type AnyTable = PgTable;
let db: Db;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDb());
});
afterAll(() => close());

async function counts() {
  const n = async (t: AnyTable) => (await db.select().from(t)).length;
  return {
    user: await n(user),
    vendors: await n(vendors),
    members: await n(vendorMembers),
    categories: await n(categories),
    translations: await n(categoryTranslations),
    listings: await n(listings),
    media: await n(listingMedia),
    areas: await n(serviceAreas),
    audit: await n(auditEvents),
    bookings: await n(bookings),
  };
}

describe("seed", () => {
  it("running it twice yields the same row counts", async () => {
    await seed(db);
    const first = await counts();
    await seed(db);
    expect(await counts()).toEqual(first);
    // 5 parents + 16 children, each with an English name
    expect(first.categories).toBe(21);
    expect(first.translations).toBe(first.categories);
    expect(first.vendors).toBe(3);
    expect(first.user).toBe(3);
  });

  it("never creates an admin and writes no audit or booking rows", async () => {
    await seed(db);
    const users = await db.select().from(user);
    expect(users.every((u) => u.role === "user")).toBe(true);
    expect(users.filter((u) => u.role === "admin")).toHaveLength(0);
    expect(users.every((u) => u.email.endsWith("@example.com"))).toBe(true);
    const c = await counts();
    expect(c.audit).toBe(0);
    expect(c.bookings).toBe(0);
  });

  it("makes the approved vendor's published listings public and nothing from the others", async () => {
    await seed(db);
    const approved = DEMO_VENDORS.find((v) => v.status === "approved")!;
    const publishedSlugs = approved.listings
      .filter((l) => l.status === "published")
      .map((l) => l.slug);
    expect(publishedSlugs.length).toBeGreaterThanOrEqual(2);
    expect(approved.listings.some((l) => l.delivery === "onsite")).toBe(true);
    expect(approved.listings.some((l) => l.delivery === "remote")).toBe(true);

    const recent = await listRecentPublicListings(db, "en", 48);
    expect(recent.map((l) => l.slug).sort()).toEqual([...publishedSlugs].sort());
    expect(recent.every((l) => l.vendorSlug === approved.slug)).toBe(true);
    expect(recent.every((l) => l.coverUrl?.startsWith("https://images.unsplash.com/"))).toBe(true);

    for (const slug of publishedSlugs) {
      expect(await getPublicListing(db, approved.slug, slug)).not.toBeNull();
    }
    expect(await getPublicVendor(db, approved.slug)).not.toBeNull();

    for (const v of DEMO_VENDORS.filter((x) => x.status !== "approved")) {
      expect(await getPublicVendor(db, v.slug)).toBeNull();
      for (const l of v.listings) {
        expect(await getPublicListing(db, v.slug, l.slug)).toBeNull();
      }
    }
    // the approved vendor's draft listing is not public either
    expect(await getPublicListing(db, approved.slug, "draft-demo-listing")).toBeNull();

    // the category page returns the on-site listing
    const plumbing = await listPublicListingsByCategory(db, "en", "plumbing", {});
    expect(plumbing?.length).toBeGreaterThan(0);
  });

  it("covers three different parents and the three vendor states", () => {
    expect(DEMO_VENDORS.map((v) => v.status).sort()).toEqual(["approved", "draft", "pending_review"]);
    expect(new Set(DEMO_VENDORS.map((v) => v.parent)).size).toBe(3);
  });
});

describe("seedRefusal", () => {
  it("refuses in production only", () => {
    expect(seedRefusal("production")).toMatch(/production/i);
    expect(seedRefusal("development")).toBeNull();
    expect(seedRefusal("test")).toBeNull();
    expect(seedRefusal(undefined)).toBeNull();
  });
});
