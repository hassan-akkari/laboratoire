"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { transitionBookingAction } from "@/features/bookings/actions";
import type { FormState } from "@/features/bookings/types";

/** Targets already filtered by the page with `canTransitionBooking`; the service re-checks. */
export function BookingActions({
  locale,
  bookingId,
  options,
}: {
  locale: string;
  bookingId: string;
  options: { to: string; label: string }[];
}) {
  const [state, action, pending] = useActionState(transitionBookingAction, null as FormState);
  if (options.length === 0) return null;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="bookingId" value={bookingId} />
      {options.map((o) => (
        <Button
          key={o.to}
          type="submit"
          name="to"
          value={o.to}
          size="sm"
          variant={o.to === "confirmed" ? "default" : "outline"}
          disabled={pending}
        >
          {o.label}
        </Button>
      ))}
      {state && !state.ok ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
