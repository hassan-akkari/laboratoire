// Plain module (not "use server") so client components can import it.
import type { BookingStatus } from "./status";

export type { FormState } from "@/features/vendors/types";
export type { BookingStatus };

export const STATUS_TABS: readonly BookingStatus[] = [
  "pending",
  "confirmed",
  "completed",
  "declined",
  "cancelled",
];

type Snapshot = {
  id: string;
  status: BookingStatus;
  listingTitle: string;
  priceModel: "fixed" | "range" | "from" | "quote";
  priceFromMinor: number | null;
  priceToMinor: number | null;
  currency: string;
  preferredDate: string;
  preferredTime: string | null;
  vendorTimezone: string;
  notes: string | null;
  contactPhone: string | null;
  createdAt: Date;
};

/** What a vendor needs to fulfil a request; no buyer id, no other buyer data. */
export type VendorBookingRow = Snapshot & { buyerLabel: string };

/** A buyer's own request. */
export type BuyerBookingRow = Snapshot & { vendorName: string };
