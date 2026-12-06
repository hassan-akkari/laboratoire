import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePlatformAdmin } from "@/lib/authz";
import { isLocale } from "@/lib/i18n";

export const metadata: Metadata = { title: "Admin" };

// Counts are placeholders until the review queues exist (Task 11).
const PLACEHOLDER_COUNTS = [
  { label: "Vendors awaiting review", value: "-" },
  { label: "Listings awaiting review", value: "-" },
  { label: "Open reports", value: "-" },
];

export default async function AdminHomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  await requirePlatformAdmin(locale);
  return (
    <main className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Admin</h1>
      <dl className="grid gap-4 sm:grid-cols-3">
        {PLACEHOLDER_COUNTS.map((c) => (
          <div key={c.label} className="rounded-lg border p-4">
            <dt className="text-sm text-muted-foreground">{c.label}</dt>
            <dd className="text-2xl font-semibold">{c.value}</dd>
          </div>
        ))}
      </dl>
    </main>
  );
}
