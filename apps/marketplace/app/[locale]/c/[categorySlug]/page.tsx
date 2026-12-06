import Link from "next/link";
import { notFound } from "next/navigation";
import { ListingCard } from "@/components/ListingCard";
import { SiteHeader } from "@/components/SiteHeader";
import { getCategoryTree } from "@/features/categories/queries";
import { listPublicListingsByCategory } from "@/features/listings/public-queries";
import { dbReady, getDb } from "@/lib/db/client";
import { isLocale, localePath } from "@/lib/i18n";

export const dynamic = "force-dynamic";

const first = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export default async function CategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; categorySlug: string }>;
  searchParams: Promise<{ country?: string | string[]; city?: string | string[] }>;
}) {
  const { locale, categorySlug } = await params;
  if (!isLocale(locale)) notFound();
  if (!dbReady) notFound();
  const sp = await searchParams;
  const db = getDb();

  const country = first(sp.country);
  const city = first(sp.city);
  const listings = await listPublicListingsByCategory(db, locale, categorySlug, { country, city });
  if (listings === null) notFound();

  const tree = await getCategoryTree(db, locale, { activeOnly: true });
  const root = tree.find(
    (c) => c.slug === categorySlug || c.children.some((k) => k.slug === categorySlug),
  );
  const current = root?.slug === categorySlug ? root : root?.children.find((k) => k.slug === categorySlug);
  const children = root && root.slug === categorySlug ? root.children : [];

  return (
    <>
      <SiteHeader locale={locale} />
      <main className="mx-auto flex max-w-5xl flex-col gap-6 p-6">
        <h1 className="text-2xl font-semibold">{current?.name ?? categorySlug}</h1>
        {children.length > 0 ? (
          <ul className="flex flex-wrap gap-3">
            {children.map((c) => (
              <li key={c.id}>
                <Link href={localePath(locale, `/c/${c.slug}`)} className="underline">
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm">
            Country (2 letters)
            <input
              name="country"
              defaultValue={country ?? ""}
              maxLength={2}
              className="rounded-md border px-2 py-1"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            City
            <input
              name="city"
              defaultValue={city ?? ""}
              maxLength={80}
              className="rounded-md border px-2 py-1"
            />
          </label>
          <button type="submit" className="rounded-md border px-3 py-1 text-sm">
            Filter
          </button>
        </form>
        {listings.length === 0 ? (
          <p className="text-muted-foreground">No listings match.</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {listings.map((l, i) => (
              <li key={l.id}>
                <ListingCard listing={l} locale={locale} eager={i === 0} />
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
