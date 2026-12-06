import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { requirePlatformAdmin } from "@/lib/authz";
import { isLocale, localePath } from "@/lib/i18n";

export default async function AdminLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  // Layouts do not re-run on every client navigation, so pages and actions
  // call requirePlatformAdmin themselves.
  await requirePlatformAdmin(locale);
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 p-6">
      <nav className="flex gap-4 border-b pb-3 text-sm">
        <Link href={localePath(locale, "/admin")}>Overview</Link>
        <Link href={localePath(locale, "/admin/categories")}>Categories</Link>
        <Link href={localePath(locale, "/admin/vendors")}>Vendors</Link>
        <Link href={localePath(locale, "/admin/listings")}>Listings</Link>
        <Link href={localePath(locale, "/admin/users")}>Users</Link>
        <Link href={localePath(locale, "/admin/audit")}>Audit</Link>
      </nav>
      {children}
    </div>
  );
}
