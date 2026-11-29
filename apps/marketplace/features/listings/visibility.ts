import type { listingStatus } from "../../lib/db/schema";
import type { VendorStatus } from "../vendors/status";

export type ListingStatus = (typeof listingStatus.enumValues)[number];

export function isPubliclyVisible(x: {
  listingStatus: ListingStatus;
  vendorStatus: VendorStatus;
  categoryActive: boolean;
  parentActive: boolean | null;
}): boolean {
  return (
    x.listingStatus === "published" &&
    x.vendorStatus === "approved" &&
    x.categoryActive &&
    x.parentActive !== false
  );
}
