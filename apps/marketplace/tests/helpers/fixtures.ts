import { randomUUID } from "node:crypto";
import type { Db } from "@/lib/db/client";
import { cityKey } from "@/lib/slug";
import {
  bookings,
  categories,
  listingMedia,
  listings,
  passkey,
  serviceAreas,
  user,
  vendorMembers,
  vendors,
  type Category,
  type Listing,
  type Vendor,
} from "@/lib/db/schema";

const uniq = () => randomUUID().slice(0, 8);

type VendorStatus = Vendor["status"];
type ListingStatus = Listing["status"];
type Delivery = Listing["delivery"];
type User = typeof user.$inferSelect;

/** Inserts an auth user (email-verified, as after a first email-code sign-in). */
export async function makeUser(
  db: Db,
  { email, role = "user" }: { email?: string; role?: User["role"] } = {},
): Promise<User> {
  const [row] = await db
    .insert(user)
    .values({
      name: "",
      email: email ?? `user-${uniq()}@example.com`,
      emailVerified: true,
      role,
    })
    .returning();
  return row;
}

/** Inserts a vendor plus its owner membership row. */
export async function makeVendor(
  db: Db,
  { ownerId, status = "draft" }: { ownerId: string; status?: VendorStatus },
): Promise<Vendor> {
  const [vendor] = await db
    .insert(vendors)
    .values({
      slug: `vendor-${uniq()}`,
      displayName: "Test Vendor",
      timezone: "Europe/Zurich",
      status,
    })
    .returning();
  await db
    .insert(vendorMembers)
    .values({ vendorId: vendor.id, userId: ownerId, role: "owner" });
  return vendor;
}

export async function makeCategory(
  db: Db,
  { parentId, active = true }: { parentId?: string; active?: boolean } = {},
): Promise<Category> {
  const [category] = await db
    .insert(categories)
    .values({ slug: `category-${uniq()}`, parentId, active })
    .returning();
  return category;
}

export async function makeListing(
  db: Db,
  {
    vendorId,
    categoryId,
    status = "draft",
    delivery = "onsite",
  }: {
    vendorId: string;
    categoryId: string;
    status?: ListingStatus;
    delivery?: Delivery;
  },
): Promise<Listing> {
  const [listing] = await db
    .insert(listings)
    .values({
      vendorId,
      categoryId,
      title: "Test listing",
      slug: `listing-${uniq()}`,
      status,
      delivery,
      priceModel: "fixed",
      priceFromMinor: 5000,
    })
    .returning();
  return listing;
}

export async function makeBooking(
  db: Db,
  { listingId, vendorId, buyerId }: { listingId: string; vendorId: string; buyerId: string },
) {
  const [booking] = await db
    .insert(bookings)
    .values({
      listingId,
      vendorId,
      buyerId,
      listingTitle: "Test listing",
      priceModel: "fixed",
      priceFromMinor: 5000,
      preferredDate: "2030-01-15",
      idempotencyKey: `key-${uniq()}`,
    })
    .returning();
  return booking;
}

/** Inserts a service area; `cityKey` is derived the way the service does it. */
export async function makeServiceArea(
  db: Db,
  { vendorId, country = "CH", city }: { vendorId: string; country?: string; city: string },
) {
  const [area] = await db
    .insert(serviceAreas)
    .values({ vendorId, country, city, cityKey: cityKey(city) })
    .returning();
  return area;
}

export async function makeMedia(
  db: Db,
  {
    listingId,
    url,
    alt = null,
    isCover = false,
    sortOrder = 0,
  }: { listingId: string; url: string; alt?: string | null; isCover?: boolean; sortOrder?: number },
) {
  const [m] = await db
    .insert(listingMedia)
    .values({ listingId, url, alt, isCover, sortOrder })
    .returning();
  return m;
}

/** Inserts a passkey row for a user (key material is a dummy value). */
export async function makePasskey(db: Db, { userId }: { userId: string }) {
  const [row] = await db
    .insert(passkey)
    .values({
      userId,
      name: "test key",
      publicKey: `pk-${uniq()}`,
      credentialID: `cred-${uniq()}`,
      counter: 0,
      deviceType: "singleDevice",
      backedUp: false,
      createdAt: new Date(),
    })
    .returning();
  return row;
}
