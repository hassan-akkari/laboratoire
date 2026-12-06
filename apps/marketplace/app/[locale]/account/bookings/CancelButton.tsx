"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { cancelBookingAction } from "@/features/bookings/actions";
import type { FormState } from "@/features/bookings/types";

export function CancelButton({ locale, bookingId }: { locale: string; bookingId: string }) {
  const [state, action, pending] = useActionState(cancelBookingAction, null as FormState);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="bookingId" value={bookingId} />
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        Cancel request
      </Button>
      {state && !state.ok ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
