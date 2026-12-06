import Link from "next/link";
import { notFound } from "next/navigation";
import { ListingCard } from "@/components/ListingCard";
import { SiteHeader } from "@/components/SiteHeader";
import { getCategoryTree } from "@/features/categories/queries";
import { listRecentPublicListings } from "@/features/listings/public-queries";
import { dbReady, getDb } from "@/lib/db/client";
import { isLocale, localePath, t } from "@/lib/i18n";

// Rendered per request: the page reads the database and the session.
export const dynamic = "force-dynamic";

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();

  if (!dbReady) {
    return (
      <>
        <SiteHeader locale={locale} />
        <main className="mx-auto max-w-3xl p-8">
          <h1 className="text-3xl font-semibold">{t(locale, "home.title")}</h1>
          <p className="mt-2 text-muted-foreground">
            The marketplace is not configured yet: no database is connected.
          </p>
        </main>
      </>
    );
  }

  const db = getDb();
  const [tree, recent] = await Promise.all([
    getCategoryTree(db, locale, { activeOnly: true }),
    listRecentPublicListings(db, locale, 12),
  ]);

  return (
    <>
      <SiteHeader locale={locale} />
      <main className="mx-auto flex max-w-5xl flex-col gap-8 p-6">
        <h1 className="text-3xl font-semibold">{t(locale, "home.title")}</h1>
        {tree.length > 0 ? (
          <nav aria-label="Categories">
            <ul className="flex flex-wrap gap-3">
              {tree.map((c) => (
                <li key={c.id}>
                  <Link href={localePath(locale, `/c/${c.slug}`)} className="underline">
                    {c.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        <section className="flex flex-col gap-4">
          <h2 className="text-xl font-semibold">Recent listings</h2>
          {recent.length === 0 ? (
            <p className="text-muted-foreground">No listings yet.</p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {recent.map((l, i) => (
                <li key={l.id}>
                  <ListingCard listing={l} locale={locale} eager={i === 0} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </>
  );
}
