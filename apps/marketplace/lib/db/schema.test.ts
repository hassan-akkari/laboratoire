import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  makeCategory,
  makeListing,
  makeUser,
  makeVendor,
} from "@/tests/helpers/fixtures";
import { createTestDb } from "@/tests/helpers/testDb";
import type { Db } from "./client";
import {
  bookings,
  listingMedia,
  listings,
  reviews,
  session,
  user,
  vendorMembers,
  vendors,
} from "./schema";

let db: Db;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDb());
});
afterAll(async () => {
  await close();
});

/** The insert must fail on exactly the named constraint (not just any error). */
async function expectConstraint(p: PromiseLike<unknown>, constraint: string) {
  await expect(Promise.resolve(p)).rejects.toMatchObject({
    cause: { constraint },
  });
}

async function seedListing() {
  const vendor = await makeVendor(db, { ownerId: (await makeUser(db)).id });
  const category = await makeCategory(db);
  const listing = await makeListing(db, {
    vendorId: vendor.id,
    categoryId: category.id,
  });
  return { vendor, category, listing };
}

const bookingValues = (
  l: { id: string; vendorId: string },
  buyerId: string,
  over: Partial<typeof bookings.$inferInsert> = {},
): typeof bookings.$inferInsert => ({
  listingId: l.id,
  vendorId: l.vendorId,
  buyerId,
  listingTitle: "Test listing",
  priceModel: "fixed",
  priceFromMinor: 5000,
  preferredDate: "2027-01-15",
  idempotencyKey: randomUUID(),
  ...over,
});

describe("database invariants", () => {
  it("rejects an uppercase vendor slug", async () => {
    await expectConstraint(db
        .insert(vendors)
        .values({ slug: "Bad Slug", displayName: "X", timezone: "UTC" }), "vendors_slug_format");
  });

  it("rejects a second owner for the same vendor", async () => {
    const vendor = await makeVendor(db, { ownerId: (await makeUser(db)).id });
    const other = await makeUser(db);
    await expectConstraint(db
        .insert(vendorMembers)
        .values({ vendorId: vendor.id, userId: other.id, role: "owner" }), "vendor_members_one_owner");
  });

  it("rejects a second vendor for the same user", async () => {
    const ownerId = (await makeUser(db)).id;
    await makeVendor(db, { ownerId });
    await expectConstraint(makeVendor(db, { ownerId }), "vendor_members_one_vendor_per_user");
  });

  it("rejects price_to below price_from", async () => {
    const { vendor, category } = await seedListing();
    await expectConstraint(db.insert(listings).values({
        vendorId: vendor.id,
        categoryId: category.id,
        title: "Range",
        slug: "range",
        delivery: "remote",
        priceModel: "range",
        priceFromMinor: 5000,
        priceToMinor: 4000,
      }), "listings_price_order");
  });

  it("rejects a null price unless price_model is quote", async () => {
    const { vendor, category } = await seedListing();
    await expectConstraint(db.insert(listings).values({
        vendorId: vendor.id,
        categoryId: category.id,
        title: "Fixed",
        slug: "fixed-null",
        delivery: "remote",
        priceModel: "fixed",
        priceFromMinor: null,
      }), "listings_price_quote_null");
  });

  it("accepts quote with null prices", async () => {
    const { vendor, category } = await seedListing();
    const [row] = await db
      .insert(listings)
      .values({
        vendorId: vendor.id,
        categoryId: category.id,
        title: "Quote",
        slug: "quote",
        delivery: "remote",
        priceModel: "quote",
      })
      .returning();
    expect(row.priceFromMinor).toBeNull();
  });

  it("rejects two cover images on one listing", async () => {
    const { listing } = await seedListing();
    await db
      .insert(listingMedia)
      .values({ listingId: listing.id, url: "https://x/1.jpg", isCover: true });
    await expectConstraint(db.insert(listingMedia).values({
        listingId: listing.id,
        url: "https://x/2.jpg",
        isCover: true,
      }), "listing_media_one_cover");
  });

  it("rejects a second booking with the same buyer + idempotency key", async () => {
    const { listing } = await seedListing();
    const values = bookingValues(listing, (await makeUser(db)).id);
    await db.insert(bookings).values(values);
    await expectConstraint(db.insert(bookings).values({ ...values }), "bookings_idempotency_uq");
  });

  it("rejects rating 6", async () => {
    const { listing } = await seedListing();
    const [booking] = await db
      .insert(bookings)
      .values(bookingValues(listing, (await makeUser(db)).id))
      .returning();
    await expectConstraint(db.insert(reviews).values({
        bookingId: booking.id,
        listingId: listing.id,
        vendorId: listing.vendorId,
        authorId: booking.buyerId,
        rating: 6,
      }), "reviews_rating_range");
  });
});

describe("user references", () => {
  it("rejects a membership for a user that does not exist", async () => {
    await expectConstraint(
      makeVendor(db, { ownerId: randomUUID() }),
      "vendor_members_user_id_user_id_fk",
    );
  });

  it("refuses to delete a user who owns a vendor", async () => {
    const owner = await makeUser(db);
    await makeVendor(db, { ownerId: owner.id });
    await expectConstraint(
      db.delete(user).where(eq(user.id, owner.id)),
      "vendor_members_user_id_user_id_fk",
    );
  });

  it("refuses to delete a user who has a booking", async () => {
    const { listing } = await seedListing();
    const buyer = await makeUser(db);
    await db.insert(bookings).values(bookingValues(listing, buyer.id));
    await expectConstraint(
      db.delete(user).where(eq(user.id, buyer.id)),
      "bookings_buyer_id_user_id_fk",
    );
  });

  it("rejects a role other than user or admin", async () => {
    await expectConstraint(
      db.insert(user).values({
        name: "",
        email: `root-${randomUUID()}@example.com`,
        role: "root" as never,
      }),
      "user_role_check",
    );
  });

  it("rejects a session auth method other than email_otp or passkey", async () => {
    const u = await makeUser(db);
    await expectConstraint(
      db.insert(session).values({
        userId: u.id,
        token: randomUUID(),
        expiresAt: new Date(Date.now() + 60_000),
        updatedAt: new Date(),
        authMethod: "password" as never,
      }),
      "session_auth_method_check",
    );
  });
});
