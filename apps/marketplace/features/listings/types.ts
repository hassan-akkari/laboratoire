// Plain module (not "use server") so client components can import the types.
import type { Listing, ListingMedia } from "@/lib/db/schema";

export type { FormState } from "@/features/vendors/types";

/** The only targets a vendor can choose; "removed" is moderation-only. */
export const VENDOR_STATUS_TARGETS = ["draft", "published", "paused", "archived"] as const;
export type VendorStatusTarget = (typeof VENDOR_STATUS_TARGETS)[number];

export type VendorListingRow = {
  id: string;
  title: string;
  slug: string;
  status: Listing["status"];
  priceModel: Listing["priceModel"];
  priceFromMinor: number | null;
  priceToMinor: number | null;
  currency: string;
  categoryId: string;
  /** False when the category or its parent has been switched off. */
  categoryActive: boolean;
};

export type ListingWithMedia = {
  listing: Listing;
  media: ListingMedia[];
  categoryActive: boolean;
};
