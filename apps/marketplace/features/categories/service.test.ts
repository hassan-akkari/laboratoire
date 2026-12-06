import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdminCtx } from "@/lib/authz-core";
import type { Db } from "@/lib/db/client";
import {
  auditEvents,
  categories,
  categoryTranslations,
} from "@/lib/db/schema";
import type { Locale } from "@/lib/i18n";
import {
  makeListing,
  makeUser,
  makeVendor,
} from "@/tests/helpers/fixtures";
import { createTestDb } from "@/tests/helpers/testDb";
import { getCategoryTree, isLeaf, listLeafCategories } from "./queries";
import {
  createCategory,
  deleteCategory,
  reorderCategories,
  setCategoryActive,
  updateCategory,
} from "./service";

let db: Db;
let close: () => Promise<void>;
let ctx: AdminCtx;

const GHOST = "00000000-0000-4000-8000-000000000000";

beforeAll(async () => {
  ({ db, close } = await createTestDb());
  const admin = await makeUser(db, { email: "admin@example.com", role: "admin" });
  ctx = { userId: admin.id, email: admin.email };
});
afterAll(() => close());

let n = 0;
const input = (over: Record<string, unknown> = {}) => ({
  slug: `cat-${++n}-${Math.random().toString(36).slice(2, 7)}`,
  name: `Category ${n}`,
  description: "",
  icon: "",
  ...over,
});

async function created(over: Record<string, unknown> = {}): Promise<string> {
  const res = await createCategory(db, ctx, input(over));
  if (!res.ok) throw new Error(res.error);
  return res.data.id;
}

const auditFor = (entityId: string) =>
  db.select().from(auditEvents).where(eq(auditEvents.entityId, entityId));

const auditCount = async () => (await db.select().from(auditEvents)).length;

describe("categories", () => {
  it("refuses a child of a child (depth 3)", async () => {
    const parent = await created();
    const child = await created({ parentId: parent });
    const res = await createCategory(db, ctx, input({ parentId: child }));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.field).toBe("parentId");
    // moving a parent that already has children under another parent is depth 3 too
    const other = await created();
    const moved = await updateCategory(db, ctx, parent, input({ parentId: other }));
    expect(moved.ok).toBe(false);
  });

  it("refuses delete when the category has listings", async () => {
    const cat = await created();
    const owner = await makeUser(db);
    const vendor = await makeVendor(db, { ownerId: owner.id });
    await makeListing(db, { vendorId: vendor.id, categoryId: cat });
    const res = await deleteCategory(db, ctx, cat);
    expect(res.ok).toBe(false);
    const rows = await db.select().from(categories).where(eq(categories.id, cat));
    expect(rows).toHaveLength(1);
    expect(await auditFor(cat)).toHaveLength(1); // only the create event
  });

  it("refuses delete when the category has children", async () => {
    const parent = await created();
    await created({ parentId: parent });
    const res = await deleteCategory(db, ctx, parent);
    expect(res.ok).toBe(false);
    const rows = await db.select().from(categories).where(eq(categories.id, parent));
    expect(rows).toHaveLength(1);
    expect(await auditFor(parent)).toHaveLength(1);
  });

  it("getCategoryTree(activeOnly) hides an inactive parent together with its children", async () => {
    const parent = await created({ name: "Hidden parent" });
    await created({ parentId: parent, name: "Hidden child" });
    const shown = await created({ name: "Shown parent" });
    await created({ parentId: shown, name: "Shown child" });
    expect((await setCategoryActive(db, ctx, parent, false)).ok).toBe(true);

    const all = await getCategoryTree(db, "en");
    expect(all.some((c) => c.id === parent && !c.active)).toBe(true);

    const text = JSON.stringify(await getCategoryTree(db, "en", { activeOnly: true }));
    expect(text).not.toContain("Hidden parent");
    expect(text).not.toContain("Hidden child");
    expect(text).toContain("Shown parent");
    expect(text).toContain("Shown child");
  });

  it("listLeafCategories excludes parents that have children", async () => {
    const parent = await created({ name: "Home" });
    const leaf = await created({ parentId: parent, name: "Plumbing" });
    const inactiveLeaf = await created({ parentId: parent, name: "Gone" });
    await setCategoryActive(db, ctx, inactiveLeaf, false);
    const solo = await created({ name: "Solo" });

    const leaves = await listLeafCategories(db, "en");
    const ids = leaves.map((l) => l.id);
    expect(ids).toContain(leaf);
    expect(ids).toContain(solo);
    expect(ids).not.toContain(parent);
    expect(ids).not.toContain(inactiveLeaf);
    expect(leaves.find((l) => l.id === leaf)?.label).toBe("Home › Plumbing");
    expect(await isLeaf(db, leaf)).toBe(true);
    expect(await isLeaf(db, parent)).toBe(false);
  });

  it("every mutation writes exactly one audit event with the admin's email", async () => {
    const parent = await created();
    const a = await created({ parentId: parent });
    const b = await created({ parentId: parent });
    expect(await auditFor(a)).toHaveLength(1);

    const upd = await updateCategory(db, ctx, a, input({ parentId: parent, name: "Renamed" }));
    expect(upd.ok).toBe(true);
    expect(await auditFor(a)).toHaveLength(2);

    expect((await setCategoryActive(db, ctx, a, false)).ok).toBe(true);
    expect(await auditFor(a)).toHaveLength(3);

    const before = await auditCount();
    expect((await reorderCategories(db, ctx, [b, a])).ok).toBe(true);
    expect((await auditCount()) - before).toBe(1);
    const siblings = await db
      .select({ id: categories.id, sortOrder: categories.sortOrder })
      .from(categories)
      .where(eq(categories.parentId, parent));
    expect(siblings.find((r) => r.id === b)?.sortOrder).toBe(0);
    expect(siblings.find((r) => r.id === a)?.sortOrder).toBe(1);

    const beforeDelete = await auditCount();
    expect((await deleteCategory(db, ctx, a)).ok).toBe(true);
    expect((await auditCount()) - beforeDelete).toBe(1);

    const events = await auditFor(a);
    expect(events.map((e) => e.action).sort()).toEqual([
      "category.created",
      "category.deactivated",
      "category.deleted",
      "category.updated",
    ]);
    expect(
      events.every((e) => e.actorEmail === "admin@example.com" && e.actorId === ctx.userId),
    ).toBe(true);
  });

  it("falls back to the 'en' name when a translation for the locale is missing", async () => {
    const id = await created({ name: "English name" });
    const tree = await getCategoryTree(db, "fr" as Locale);
    expect(tree.find((c) => c.id === id)?.name).toBe("English name");
    await db
      .insert(categoryTranslations)
      .values({ categoryId: id, locale: "fr", name: "Nom francais" });
    const tree2 = await getCategoryTree(db, "fr" as Locale);
    expect(tree2.find((c) => c.id === id)?.name).toBe("Nom francais");
  });
});

describe("categories guards", () => {
  it("maps a duplicate slug to a slug field error and writes no audit row", async () => {
    const first = input();
    expect((await createCategory(db, ctx, first)).ok).toBe(true);
    const events = await auditCount();
    const res = await createCategory(db, ctx, input({ slug: first.slug }));
    expect(res).toMatchObject({ ok: false, field: "slug" });
    expect(await auditCount()).toBe(events);
  });

  it("returns ok:false for unknown ids without writing audit", async () => {
    const events = await auditCount();
    expect((await setCategoryActive(db, ctx, GHOST, false)).ok).toBe(false);
    expect((await deleteCategory(db, ctx, GHOST)).ok).toBe(false);
    expect((await updateCategory(db, ctx, GHOST, input())).ok).toBe(false);
    expect(await auditCount()).toBe(events);
  });

  it("reorder refuses mixed parents, unknown ids and duplicates", async () => {
    const p1 = await created();
    const p2 = await created();
    const a = await created({ parentId: p1 });
    const events = await auditCount();
    expect((await reorderCategories(db, ctx, [a, p2])).ok).toBe(false);
    expect((await reorderCategories(db, ctx, [a, GHOST])).ok).toBe(false);
    expect((await reorderCategories(db, ctx, [a, a])).ok).toBe(false);
    expect(await auditCount()).toBe(events);
  });

  it("re-validates input on a direct service call", async () => {
    const res = await createCategory(db, ctx, input({ slug: "Bad Slug" }));
    expect(res).toMatchObject({ ok: false, field: "slug" });
  });
});

describe("categories fix round 1", () => {
  it("listLeafCategories excludes a parent whose only child is inactive; isLeaf agrees", async () => {
    const parent = await created({ name: "Lonely parent" });
    const child = await created({ parentId: parent, name: "Sleeping child" });
    expect((await setCategoryActive(db, ctx, child, false)).ok).toBe(true);
    const ids = (await listLeafCategories(db, "en")).map((l) => l.id);
    expect(ids).not.toContain(parent);
    expect(ids).not.toContain(child);
    expect(await isLeaf(db, parent)).toBe(false);
    expect(await isLeaf(db, child)).toBe(true);
  });

  async function categoryWithListing(): Promise<string> {
    const cat = await created();
    const owner = await makeUser(db);
    const vendor = await makeVendor(db, { ownerId: owner.id });
    await makeListing(db, { vendorId: vendor.id, categoryId: cat });
    return cat;
  }

  it("refuses a child under a category that has listings", async () => {
    const parent = await categoryWithListing();
    const rows = (await db.select().from(categories)).length;
    const events = await auditCount();
    const res = await createCategory(db, ctx, input({ parentId: parent }));
    expect(res).toMatchObject({ ok: false, field: "parentId" });
    expect((await db.select().from(categories)).length).toBe(rows);
    expect(await auditCount()).toBe(events);
  });

  it("refuses moving a category under a category that has listings", async () => {
    const parent = await categoryWithListing();
    const slug = `mv-${Math.random().toString(36).slice(2, 7)}`;
    const id = await created({ slug });
    const events = await auditCount();
    const res = await updateCategory(db, ctx, id, input({ slug, parentId: parent }));
    expect(res).toMatchObject({ ok: false, field: "parentId" });
    const [row] = await db.select().from(categories).where(eq(categories.id, id));
    expect(row.parentId).toBeNull();
    expect(await auditCount()).toBe(events);
  });
});
