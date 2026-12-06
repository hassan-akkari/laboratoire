import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { listBuyerBookings } from "@/features/bookings/queries";
import { canTransitionBooking } from "@/features/bookings/status";
import { requireUser } from "@/lib/authz";
import { getDb } from "@/lib/db/client";
import { formatPrice } from "@/lib/format";
import { isLocale } from "@/lib/i18n";
import { CancelButton } from "./CancelButton";

export const metadata: Metadata = { title: "My booking requests" };

export default async function BuyerBookingsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const session = await requireUser(locale);
  const rows = await listBuyerBookings(getDb(), session.user.id);

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 p-6">
      <h1 className="text-2xl font-semibold">My booking requests</h1>
      {rows.length === 0 ? (
        <p className="text-muted-foreground">You have not sent any requests yet.</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-md border">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-col gap-2 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{r.listingTitle}</span>
                <Badge variant="secondary">{r.status}</Badge>
                <span className="text-sm text-muted-foreground">{formatPrice(r, locale)}</span>
              </div>
              <p className="text-sm">{r.vendorName}</p>
              <p className="text-sm">
                {r.preferredDate}
                {r.preferredTime ? ` at ${r.preferredTime.slice(0, 5)}` : ""} ({r.vendorTimezone})
              </p>
              {r.notes ? <p className="whitespace-pre-line text-sm">{r.notes}</p> : null}
              {canTransitionBooking(r.status, "cancelled", "buyer") ? (
                <CancelButton locale={locale} bookingId={r.id} />
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
