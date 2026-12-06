import { count, eq, inArray, isNull, max } from "drizzle-orm";
import type { AdminCtx, Result } from "@/lib/authz-core";
import type { Db } from "@/lib/db/client";
import { categories, categoryTranslations, listings } from "@/lib/db/schema";
import { DEFAULT_LOCALE } from "@/lib/i18n";
import { writeAudit } from "@/features/vendors/service";
import {
  categorySchema,
  fromZod,
  idListSchema,
  idSchema,
  type CategoryInput,
} from "./schemas";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const SLUG_TAKEN = {
  ok: false,
  field: "slug",
  error: "That slug is already used by another category.",
} as const;
const NOT_FOUND = { ok: false, error: "Category not found." } as const;
const TOO_DEEP = {
  ok: false,
  field: "parentId",
  error: "Categories can only be two levels deep.",
} as const;

/** Postgres error code, possibly wrapped by the driver layer. */
function pgCode(e: unknown): string | null {
  let cur: unknown = e;
  for (let depth = 0; cur && depth < 4; depth++) {
    const err = cur as { code?: string; cause?: unknown };
    if (typeof err.code === "string") return err.code;
    cur = err.cause;
  }
  return null;
}

function audit(
  tx: Tx,
  ctx: AdminCtx,
  action: string,
  entityId: string,
  metadata?: unknown,
) {
  return writeAudit(tx, {
    actorId: ctx.userId,
    actorEmail: ctx.email,
    action,
    entityType: "category",
    entityId,
    metadata,
  });
}

/** A parent must exist and be top-level; `selfId` (when updating) must be childless to get one. */
async function checkParent(
  tx: Tx,
  parentId: string,
  selfId?: string,
): Promise<Result | null> {
  if (parentId === selfId) return TOO_DEEP;
  const [parent] = await tx
    .select({ parentId: categories.parentId })
    .from(categories)
    .where(eq(categories.id, parentId));
  if (!parent) return { ok: false, field: "parentId", error: "Parent category not found." };
  if (parent.parentId !== null) return TOO_DEEP;
  const [used] = await tx
    .select({ n: count() })
    .from(listings)
    .where(eq(listings.categoryId, parentId));
  if (used.n > 0) {
    return {
      ok: false,
      field: "parentId",
      error: "Listings use that category, so it cannot have subcategories.",
    };
  }
  if (selfId) {
    const [kids] = await tx
      .select({ n: count() })
      .from(categories)
      .where(eq(categories.parentId, selfId));
    if (kids.n > 0) return TOO_DEEP;
  }
  return null;
}

async function upsertName(
  tx: Tx,
  categoryId: string,
  name: string,
  description: string | undefined,
  keepDescription = false,
) {
  await tx
    .insert(categoryTranslations)
    .values({ categoryId, locale: DEFAULT_LOCALE, name, description: description ?? null })
    .onConflictDoUpdate({
      target: [categoryTranslations.categoryId, categoryTranslations.locale],
      set: {
        name,
        ...(keepDescription && description === undefined ? {} : { description: description ?? null }),
        updatedAt: new Date(),
      },
    });
}

export async function createCategory(
  db: Db,
  ctx: AdminCtx,
  input: CategoryInput,
): Promise<Result<{ id: string }>> {
  const parsed = categorySchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const v = parsed.data;

  try {
    return await db.transaction(async (tx): Promise<Result<{ id: string }>> => {
      if (v.parentId) {
        const refused = await checkParent(tx, v.parentId);
        if (refused && !refused.ok) return refused;
      }
      const siblings = v.parentId
        ? eq(categories.parentId, v.parentId)
        : isNull(categories.parentId);
      const [last] = await tx
        .select({ top: max(categories.sortOrder) })
        .from(categories)
        .where(siblings);
      const [row] = await tx
        .insert(categories)
        .values({
          slug: v.slug,
          icon: v.icon ?? null,
          parentId: v.parentId ?? null,
          sortOrder: (last?.top ?? -1) + 1,
        })
        .returning({ id: categories.id });
      await upsertName(tx, row.id, v.name, v.description);
      await audit(tx, ctx, "category.created", row.id, { slug: v.slug, parentId: v.parentId ?? null });
      return { ok: true, data: { id: row.id } };
    });
  } catch (e) {
    if (pgCode(e) === "23505") return SLUG_TAKEN;
    throw e;
  }
}

export async function updateCategory(
  db: Db,
  ctx: AdminCtx,
  id: string,
  input: CategoryInput,
): Promise<Result> {
  if (!idSchema.safeParse(id).success) return NOT_FOUND;
  const parsed = categorySchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const v = parsed.data;

  try {
    return await db.transaction(async (tx): Promise<Result> => {
      const [current] = await tx
        .select({ parentId: categories.parentId })
        .from(categories)
        .where(eq(categories.id, id));
      if (!current) return NOT_FOUND;
      const parentChanged = (v.parentId ?? null) !== current.parentId;
      if (parentChanged && v.parentId) {
        const refused = await checkParent(tx, v.parentId, id);
        if (refused && !refused.ok) return refused;
      }
      const updated = await tx
        .update(categories)
        .set({
          slug: v.slug,
          icon: v.icon ?? null,
          ...(parentChanged ? { parentId: v.parentId ?? null } : {}),
        })
        .where(eq(categories.id, id))
        .returning({ id: categories.id });
      if (updated.length === 0) return NOT_FOUND;
      await upsertName(tx, id, v.name, v.description, true);
      await audit(tx, ctx, "category.updated", id, { slug: v.slug, parentId: v.parentId ?? null });
      return { ok: true, data: undefined };
    });
  } catch (e) {
    if (pgCode(e) === "23505") return SLUG_TAKEN;
    throw e;
  }
}

export async function setCategoryActive(
  db: Db,
  ctx: AdminCtx,
  id: string,
  active: boolean,
): Promise<Result> {
  if (!idSchema.safeParse(id).success) return NOT_FOUND;
  return db.transaction(async (tx): Promise<Result> => {
    const updated = await tx
      .update(categories)
      .set({ active })
      .where(eq(categories.id, id))
      .returning({ id: categories.id });
    if (updated.length === 0) return NOT_FOUND;
    await audit(tx, ctx, active ? "category.activated" : "category.deactivated", id);
    return { ok: true, data: undefined };
  });
}

/** `orderedIds` must be a duplicate-free list of siblings (same parent). */
export async function reorderCategories(
  db: Db,
  ctx: AdminCtx,
  orderedIds: string[],
): Promise<Result> {
  const parsed = idListSchema.safeParse(orderedIds);
  if (!parsed.success) return { ok: false, error: "Nothing to reorder." };
  const ids = parsed.data;
  if (new Set(ids).size !== ids.length) {
    return { ok: false, error: "The same category appears twice." };
  }

  return db.transaction(async (tx): Promise<Result> => {
    const rows = await tx
      .select({ id: categories.id, parentId: categories.parentId })
      .from(categories)
      .where(inArray(categories.id, ids));
    if (rows.length !== ids.length) return NOT_FOUND;
    const parentId = rows[0].parentId;
    if (rows.some((r) => r.parentId !== parentId)) {
      return { ok: false, error: "Categories must share the same parent to be reordered." };
    }
    for (const [index, categoryId] of ids.entries()) {
      const moved = await tx
        .update(categories)
        .set({ sortOrder: index })
        .where(eq(categories.id, categoryId))
        .returning({ id: categories.id });
      if (moved.length === 0) return NOT_FOUND;
    }
    await audit(tx, ctx, "category.reordered", parentId ?? "root", { orderedIds: ids });
    return { ok: true, data: undefined };
  });
}

export async function deleteCategory(db: Db, ctx: AdminCtx, id: string): Promise<Result> {
  if (!idSchema.safeParse(id).success) return NOT_FOUND;
  try {
    return await db.transaction(async (tx): Promise<Result> => {
      const [exists] = await tx
        .select({ slug: categories.slug })
        .from(categories)
        .where(eq(categories.id, id));
      if (!exists) return NOT_FOUND;
      const [kids] = await tx
        .select({ n: count() })
        .from(categories)
        .where(eq(categories.parentId, id));
      if (kids.n > 0) {
        return { ok: false, error: "Remove or move the subcategories first." };
      }
      const [used] = await tx
        .select({ n: count() })
        .from(listings)
        .where(eq(listings.categoryId, id));
      if (used.n > 0) {
        return { ok: false, error: "Listings use this category. Move them first." };
      }
      const removed = await tx
        .delete(categories)
        .where(eq(categories.id, id))
        .returning({ id: categories.id });
      if (removed.length === 0) return NOT_FOUND;
      await audit(tx, ctx, "category.deleted", id, { slug: exists.slug });
      return { ok: true, data: undefined };
    });
  } catch (e) {
    if (pgCode(e) === "23503") {
      return { ok: false, error: "This category is still in use." };
    }
    throw e;
  }
}
