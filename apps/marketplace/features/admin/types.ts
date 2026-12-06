// Plain module (not "use server") so client components can import the types.

import type { Listing, Vendor } from "@/lib/db/schema";

export type AdminVendorRow = {
  id: string;
  slug: string;
  displayName: string;
  status: Vendor["status"];
  reviewNote: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
  ownerEmail: string | null;
};

export type AdminListingRow = {
  id: string;
  title: string;
  slug: string;
  status: Listing["status"];
  vendorSlug: string;
  vendorName: string;
  createdAt: Date;
};

export type AdminUserRow = {
  id: string;
  email: string;
  role: "user" | "admin";
  vendorSlug: string | null;
  createdAt: Date;
  passkeys: number;
};

export type AuditRow = {
  id: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata: unknown;
  createdAt: Date;
};

export type ReviewFormState = {
  ok: boolean;
  error?: string;
  field?: string;
  /** The note the admin typed, handed back on a failed submit. */
  note?: string;
} | null;
