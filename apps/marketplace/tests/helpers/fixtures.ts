import { randomUUID } from "node:crypto";
import type { Db } from "@/lib/db/client";
import {
  categories,
  listings,
  vendorMembers,
  vendors,
  type Category,
  type Listing,
  type Vendor,
} from "@/lib/db/schema";

// `makeUser` arrives with the auth task; until then user ids are random uuids.

const uniq = () => randomUUID().slice(0, 8);

type VendorStatus = Vendor["status"];
type ListingStatus = Listing["status"];
type Delivery = Listing["delivery"];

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
