import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { requireVendorMember } from "@/lib/authz";
import { isLocale } from "@/lib/i18n";

export default async function VendorLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  // Layouts do not re-run on every client navigation, so pages and actions
  // re-check membership themselves.
  await requireVendorMember(locale);
  return <div className="mx-auto flex max-w-3xl flex-col gap-6 p-6">{children}</div>;
}
