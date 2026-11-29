import type { vendorStatus } from "../../lib/db/schema";

export type VendorStatus = (typeof vendorStatus.enumValues)[number];
export type VendorActor = "vendor" | "admin";
export type VendorCapability =
  | "editProfile"
  | "editSlug"
  | "manageListings"
  | "actOnBookings"
  | "receiveRequests";

const TRANSITIONS: readonly (readonly [VendorStatus, VendorStatus, VendorActor])[] = [
  ["draft", "pending_review", "vendor"],
  ["rejected", "pending_review", "vendor"],
  ["pending_review", "approved", "admin"],
  ["pending_review", "rejected", "admin"],
  ["approved", "suspended", "admin"],
  ["suspended", "approved", "admin"],
];

export function canTransitionVendor(
  from: VendorStatus,
  to: VendorStatus,
  actor: VendorActor,
): boolean {
  return TRANSITIONS.some(([f, t, a]) => f === from && t === to && a === actor);
}

const CAPABILITIES: Record<VendorCapability, readonly VendorStatus[]> = {
  editProfile: ["draft", "pending_review", "rejected", "approved"],
  manageListings: ["draft", "pending_review", "rejected", "approved"],
  editSlug: ["draft", "pending_review", "rejected"],
  actOnBookings: ["approved", "suspended"],
  receiveRequests: ["approved"],
};

export function vendorCan(status: VendorStatus, cap: VendorCapability): boolean {
  return CAPABILITIES[cap].includes(status);
}
