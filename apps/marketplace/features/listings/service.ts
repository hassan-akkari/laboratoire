import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import type { Result, VendorCtx } from "@/lib/authz-core";
import { hasRole } from "@/lib/authz-core";
import type { Db } from "@/lib/db/client";
import { categories, listingMedia, listings, vendors } from "@/lib/db/schema";
import { isLeaf } from "@/features/categories/queries";
import { uniqueViolation } from "@/features/vendors/service";
import { fromZod } from "@/features/vendors/schemas";
import { vendorCan } from "@/features/vendors/status";
import {
  listingSchema,
  mediaListSchema,
  statusTargetSchema,
  type ListingData,
  type ListingInput,
  type MediaInput,
} from "./schemas";
import type { VendorStatusTarget } from "./types";

// Tenant isolation: every statement is scoped by ctx.vendorId. A listing id
// from a URL or form is only ever used together with that vendor id, and the
// vendor's status is read from the database, never taken from the caller.

const NOT_ALLOWED = { ok: false, error: "You are not allowed to do that." } as const;
const LOCKED = {
  ok: false,
  error: "Listings cannot be changed in the current vendor status.",
} as const;
const NOT_FOUND = { ok: false, error: "Listing not found." } as const;
const REMOVED = { ok: false, error: "This listing was removed and cannot be changed." } as const;
const CHANGED = {
  ok: false,
  error: "The listing changed while you were editing. Reload and retry.",
} as const;
const SLUG_TAKEN = {
  ok: false,
  field: "slug",
  error: "You already have a listing with that address.",
} as const;
const BAD_CATEGORY = {
  ok: false,
  field: "categoryId",
  error: "Choose an active category with no sub-categories.",
} as const;

/** Anything that can select: a `Db` or a Drizzle transaction. */
type Reader = Pick<Db, "select">;

type Refusal = Extract<Result, { ok: false }>;

async function gate(db: Reader, ctx: VendorCtx): Promise<Refusal | null> {
  if (!hasRole(ctx.role, "manager")) return NOT_ALLOWED;
  const [v] = await db
    .select({ status: vendors.status })
    .from(vendors)
    .where(eq(vendors.id, ctx.vendorId));
  if (!v || !vendorCan(v.status, "manageListings")) return LOCKED;
  return null;
}

async function categoryUsable(db: Db, categoryId: string): Promise<boolean> {
  const [cat] = await db
    .select({ active: categories.active, parentId: categories.parentId })
    .from(categories)
    .where(eq(categories.id, categoryId));
  if (!cat || !cat.active) return false;
  if (cat.parentId) {
    const [p] = await db
      .select({ active: categories.active })
      .from(categories)
      .where(eq(categories.id, cat.parentId));
    if (!p?.active) return false;
  }
  return isLeaf(db, categoryId);
}

function columns(d: ListingData) {
  return {
    categoryId: d.categoryId,
    title: d.title,
    slug: d.slug,
    summary: d.summary || null,
    description: d.description || null,
    priceModel: d.priceModel,
    priceFromMinor: d.priceFromMinor,
    priceToMinor: d.priceToMinor,
    currency: d.currency,
    delivery: d.delivery,
    durationMin: d.durationMin ?? null,
  };
}

async function slugInUse(db: Db, vendorId: string, slug: string, exceptId?: string) {
  const rows = await db
    .select({ id: listings.id })
    .from(listings)
    .where(
      and(
        eq(listings.vendorId, vendorId),
        eq(listings.slug, slug),
        exceptId ? ne(listings.id, exceptId) : undefined,
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export async function createListing(
  db: Db,
  ctx: VendorCtx,
  input: ListingInput,
): Promise<Result<{ id: string }>> {
  const refused = await gate(db, ctx);
  if (refused) return refused;
  const parsed = listingSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const d = parsed.data;
  if (!(await categoryUsable(db, d.categoryId))) return BAD_CATEGORY;
  if (await slugInUse(db, ctx.vendorId, d.slug)) return SLUG_TAKEN;

  try {
    const [row] = await db
      .insert(listings)
      .values({ ...columns(d), vendorId: ctx.vendorId, kind: "service", status: "draft" })
      .returning({ id: listings.id });
    return { ok: true, data: { id: row.id } };
  } catch (e) {
    if (uniqueViolation(e)) return SLUG_TAKEN;
    throw e;
  }
}

export async function updateListing(
  db: Db,
  ctx: VendorCtx,
  id: string,
  input: ListingInput,
): Promise<Result> {
  const refused = await gate(db, ctx);
  if (refused) return refused;
  if (!z.uuid().safeParse(id).success) return NOT_FOUND;
  const parsed = listingSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const d = parsed.data;

  const [current] = await db
    .select({ status: listings.status })
    .from(listings)
    .where(and(eq(listings.id, id), eq(listings.vendorId, ctx.vendorId)));
  if (!current) return NOT_FOUND;
  if (current.status === "removed") return REMOVED;
  if (!(await categoryUsable(db, d.categoryId))) return BAD_CATEGORY;
  if (await slugInUse(db, ctx.vendorId, d.slug, id)) return SLUG_TAKEN;

  try {
    const updated = await db
      .update(listings)
      .set(columns(d))
      .where(
        and(
          eq(listings.id, id),
          eq(listings.vendorId, ctx.vendorId),
          eq(listings.status, current.status),
        ),
      )
      .returning({ id: listings.id });
    if (updated.length === 0) return CHANGED;
    return { ok: true, data: undefined };
  } catch (e) {
    if (uniqueViolation(e)) return SLUG_TAKEN;
    throw e;
  }
}

export async function setListingStatus(
  db: Db,
  ctx: VendorCtx,
  id: string,
  to: VendorStatusTarget,
): Promise<Result> {
  const refused = await gate(db, ctx);
  if (refused) return refused;
  if (!z.uuid().safeParse(id).success) return NOT_FOUND;
  const target = statusTargetSchema.safeParse(to);
  if (!target.success) return { ok: false, error: "That status is not available." };

  const [current] = await db
    .select({ status: listings.status })
    .from(listings)
    .where(and(eq(listings.id, id), eq(listings.vendorId, ctx.vendorId)));
  if (!current) return NOT_FOUND;
  if (current.status === "removed") return REMOVED;
  if (current.status === target.data) {
    return { ok: false, error: "The listing already has that status." };
  }

  const moved = await db
    .update(listings)
    .set({ status: target.data })
    .where(
      and(
        eq(listings.id, id),
        eq(listings.vendorId, ctx.vendorId),
        eq(listings.status, current.status),
      ),
    )
    .returning({ id: listings.id });
  if (moved.length === 0) return CHANGED;
  return { ok: true, data: undefined };
}

export async function replaceListingMedia(
  db: Db,
  ctx: VendorCtx,
  id: string,
  media: MediaInput[],
): Promise<Result> {
  if (!hasRole(ctx.role, "manager")) return NOT_ALLOWED;
  if (!z.uuid().safeParse(id).success) return NOT_FOUND;
  const parsed = mediaListSchema.safeParse(media);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: issue?.message ?? "Check the images and try again.", field: "media" };
  }

  return db.transaction(async (tx): Promise<Result> => {
    const refused = await gate(tx, ctx);
    if (refused) return refused;
    const [own] = await tx
      .select({ status: listings.status })
      .from(listings)
      .where(and(eq(listings.id, id), eq(listings.vendorId, ctx.vendorId)));
    if (!own) return NOT_FOUND;
    if (own.status === "removed") return REMOVED;

    await tx.delete(listingMedia).where(eq(listingMedia.listingId, id));
    if (parsed.data.length > 0) {
      await tx.insert(listingMedia).values(
        parsed.data.map((m, i) => ({
          listingId: id,
          url: m.url,
          alt: m.alt || null,
          sortOrder: i,
          isCover: m.isCover,
        })),
      );
    }
    return { ok: true, data: undefined };
  });
}
