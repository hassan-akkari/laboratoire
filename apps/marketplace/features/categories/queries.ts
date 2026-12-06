import { asc, eq, inArray } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { categories, categoryTranslations } from "@/lib/db/schema";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n";
import type { CategoryNode } from "./types";

export type { CategoryNode };

async function loadAll(db: Db, locale: Locale) {
  const rows = await db
    .select()
    .from(categories)
    .orderBy(asc(categories.sortOrder), asc(categories.createdAt));
  const locales = [...new Set<string>([locale, DEFAULT_LOCALE])];
  const translations = await db
    .select()
    .from(categoryTranslations)
    .where(inArray(categoryTranslations.locale, locales));
  const byCategory = new Map<string, Map<string, string>>();
  for (const t of translations) {
    const m = byCategory.get(t.categoryId) ?? new Map<string, string>();
    m.set(t.locale, t.name);
    byCategory.set(t.categoryId, m);
  }
  const nameOf = (c: { id: string; slug: string }) => {
    const m = byCategory.get(c.id);
    return m?.get(locale) ?? m?.get(DEFAULT_LOCALE) ?? c.slug;
  };
  return { rows, nameOf };
}

/** Two-level tree. With `activeOnly`, an inactive parent hides its children. */
export async function getCategoryTree(
  db: Db,
  locale: Locale,
  opts: { activeOnly?: boolean } = {},
): Promise<CategoryNode[]> {
  const { rows, nameOf } = await loadAll(db, locale);
  const visible = opts.activeOnly ? rows.filter((r) => r.active) : rows;
  const node = (r: (typeof rows)[number]): CategoryNode => ({
    id: r.id,
    slug: r.slug,
    name: nameOf(r),
    icon: r.icon,
    active: r.active,
    children: [],
  });
  const roots = visible.filter((r) => r.parentId === null).map(node);
  const rootById = new Map(roots.map((r) => [r.id, r]));
  for (const r of visible) {
    if (r.parentId === null) continue;
    rootById.get(r.parentId)?.children.push(node(r));
  }
  return roots;
}

/**
 * Active leaves, labelled "Parent › Child". Leaf-ness comes from the full
 * tree: a parent whose children are all inactive is still a parent.
 */
export async function listLeafCategories(
  db: Db,
  locale: Locale,
): Promise<{ id: string; label: string }[]> {
  const tree = await getCategoryTree(db, locale);
  const out: { id: string; label: string }[] = [];
  for (const root of tree) {
    if (!root.active) continue;
    if (root.children.length === 0) out.push({ id: root.id, label: root.name });
    for (const child of root.children) {
      if (child.active) out.push({ id: child.id, label: `${root.name} › ${child.name}` });
    }
  }
  return out;
}

export async function isLeaf(db: Db, categoryId: string): Promise<boolean> {
  const children = await db
    .select({ id: categories.id })
    .from(categories)
    .where(eq(categories.parentId, categoryId))
    .limit(1);
  return children.length === 0;
}
