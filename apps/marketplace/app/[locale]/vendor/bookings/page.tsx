import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { listVendorBookings } from "@/features/bookings/queries";
import { canTransitionBooking } from "@/features/bookings/status";
import { STATUS_TABS, type BookingStatus } from "@/features/bookings/types";
import { requireVendorMember } from "@/lib/authz";
import { getDb } from "@/lib/db/client";
import { formatPrice } from "@/lib/format";
import { isLocale, localePath } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { BookingActions } from "./BookingActions";

export const metadata: Metadata = { title: "Booking requests" };

const LABEL: Record<BookingStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  completed: "Completed",
  declined: "Declined",
  cancelled: "Cancelled",
};
const ACTION_LABEL: Partial<Record<BookingStatus, string>> = {
  confirmed: "Confirm",
  declined: "Decline",
  completed: "Mark completed",
  cancelled: "Cancel",
};

export default async function VendorBookingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ status?: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const ctx = await requireVendorMember(locale, "staff");
  const { status } = await searchParams;
  const active = STATUS_TABS.find((s) => s === status) ?? "pending";
  const rows = await listVendorBookings(getDb(), ctx.vendorId, active);

  return (
    <main className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Booking requests</h1>
      <nav className="flex flex-wrap gap-2" aria-label="Status">
        {STATUS_TABS.map((s) => (
          <Link
            key={s}
            href={`${localePath(locale, "/vendor/bookings")}?status=${s}`}
            aria-current={s === active ? "page" : undefined}
            className={cn(
              "rounded-md border px-3 py-1 text-sm",
              s === active ? "bg-primary text-primary-foreground" : "hover:bg-muted",
            )}
          >
            {LABEL[s]}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <p className="text-muted-foreground">No {LABEL[active].toLowerCase()} requests.</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-md border">
          {rows.map((r) => {
            const options = STATUS_TABS.filter((to) => canTransitionBooking(r.status, to, "vendor")).map(
              (to) => ({ to, label: ACTION_LABEL[to] ?? to }),
            );
            return (
              <li key={r.id} className="flex flex-col gap-2 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{r.listingTitle}</span>
                  <Badge variant="secondary">{LABEL[r.status]}</Badge>
                  <span className="text-sm text-muted-foreground">{formatPrice(r, locale)}</span>
                </div>
                <p className="text-sm">
                  {r.preferredDate}
                  {r.preferredTime ? ` at ${r.preferredTime.slice(0, 5)}` : ""} ({r.vendorTimezone})
                </p>
                <p className="text-sm">From {r.buyerLabel}</p>
                {r.contactPhone ? <p className="text-sm">Phone: {r.contactPhone}</p> : null}
                {r.notes ? <p className="whitespace-pre-line text-sm">{r.notes}</p> : null}
                <BookingActions locale={locale} bookingId={r.id} options={options} />
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
