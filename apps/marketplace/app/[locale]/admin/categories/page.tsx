import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCategoryTree } from "@/features/categories/queries";
import { requirePlatformAdmin } from "@/lib/authz";
import { getDb } from "@/lib/db/client";
import { isLocale } from "@/lib/i18n";
import { CategoryForm } from "./CategoryForm";
import { CategoryRow } from "./CategoryRow";

export const metadata: Metadata = { title: "Categories" };

export default async function AdminCategoriesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  await requirePlatformAdmin(locale);
  const tree = await getCategoryTree(getDb(), locale);
  const parents = tree.map((c) => ({ id: c.id, name: c.name }));
  const topIds = tree.map((c) => c.id);

  return (
    <main className="flex flex-col gap-6">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Categories</h1>
        <CategoryForm locale={locale} parents={parents} />
      </header>
      {tree.length === 0 ? (
        <p className="text-muted-foreground">No categories yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {tree.map((root, i) => (
            <li key={root.id} className="flex flex-col gap-2">
              <CategoryRow
                locale={locale}
                node={root}
                parentId=""
                siblingIds={topIds}
                index={i}
                parents={parents}
                hasChildren={root.children.length > 0}
              />
              {root.children.length > 0 ? (
                <ul className="ml-8 flex flex-col gap-2">
                  {root.children.map((child, j) => (
                    <li key={child.id}>
                      <CategoryRow
                        locale={locale}
                        node={child}
                        parentId={root.id}
                        siblingIds={root.children.map((c) => c.id)}
                        index={j}
                        parents={parents}
                        hasChildren={false}
                      />
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
