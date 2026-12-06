import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { moderateListingAction } from "@/features/admin/actions";
import { searchListingsForAdmin } from "@/features/admin/queries";
import { requirePlatformAdmin } from "@/lib/authz";
import { getDb } from "@/lib/db/client";
import { isLocale } from "@/lib/i18n";

export const metadata: Metadata = { title: "Listings" };

export default async function AdminListingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  await requirePlatformAdmin(locale);
  const { q } = await searchParams;
  const term = typeof q === "string" ? q : "";
  const rows = await searchListingsForAdmin(getDb(), term);

  return (
    <main className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Listings</h1>
      <form className="flex gap-2" role="search">
        <Input name="q" defaultValue={term} maxLength={100} placeholder="Title or vendor name" aria-label="Search listings" />
        <Button type="submit">Search</Button>
      </form>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No listings found.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-4 rounded-lg border p-4">
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium">{l.title}</span>
                  <Badge variant="outline">{l.status}</Badge>
                </div>
                <span className="text-sm text-muted-foreground">
                  {l.vendorName} · /{l.vendorSlug}/{l.slug}
                </span>
              </div>
              {l.status === "removed" ? (
                <form action={moderateListingAction}>
                  <input type="hidden" name="locale" value={locale} />
                  <input type="hidden" name="listingId" value={l.id} />
                  <input type="hidden" name="op" value="restore" />
                  <Button type="submit" size="sm" variant="outline">
                    Restore (to paused)
                  </Button>
                </form>
              ) : (
                <form action={moderateListingAction}>
                  <input type="hidden" name="locale" value={locale} />
                  <input type="hidden" name="listingId" value={l.id} />
                  <input type="hidden" name="op" value="remove" />
                  <Button type="submit" size="sm" variant="destructive">
                    Remove
                  </Button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
