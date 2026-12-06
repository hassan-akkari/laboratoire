import { notFound } from "next/navigation";
import { ListingCard } from "@/components/ListingCard";
import { SiteHeader } from "@/components/SiteHeader";
import { getPublicVendor } from "@/features/vendors/public-queries";
import { dbReady, getDb } from "@/lib/db/client";
import { isLocale } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export default async function VendorPage({
  params,
}: {
  params: Promise<{ locale: string; vendorSlug: string }>;
}) {
  const { locale, vendorSlug } = await params;
  if (!isLocale(locale)) notFound();
  if (!dbReady) notFound();
  const vendor = await getPublicVendor(getDb(), vendorSlug);
  if (!vendor) notFound();

  return (
    <>
      <SiteHeader locale={locale} />
      <main className="mx-auto flex max-w-5xl flex-col gap-6 p-6">
        {vendor.coverUrl ? (
          <img
            src={vendor.coverUrl}
            alt=""
            width={1200}
            height={400}
            loading="eager"
            className="aspect-[3/1] w-full rounded-md object-cover"
          />
        ) : null}
        <header className="flex items-center gap-4">
          {vendor.logoUrl ? (
            <img
              src={vendor.logoUrl}
              alt=""
              width={64}
              height={64}
              loading="eager"
              className="size-16 rounded-md object-cover"
            />
          ) : null}
          <div>
            <h1 className="text-2xl font-semibold">{vendor.displayName}</h1>
            {vendor.tagline ? <p className="text-muted-foreground">{vendor.tagline}</p> : null}
          </div>
        </header>
        {vendor.description ? <p className="whitespace-pre-line">{vendor.description}</p> : null}
        {vendor.areas.length > 0 ? (
          <p className="text-sm text-muted-foreground">
            Serves: {vendor.areas.map((a) => `${a.city} (${a.country})`).join(", ")}
          </p>
        ) : null}
        <section className="flex flex-col gap-4">
          <h2 className="text-xl font-semibold">Listings</h2>
          {vendor.listings.length === 0 ? (
            <p className="text-muted-foreground">No listings yet.</p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {vendor.listings.map((l) => (
                <li key={l.id}>
                  <ListingCard listing={l} locale={locale} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </>
  );
}
