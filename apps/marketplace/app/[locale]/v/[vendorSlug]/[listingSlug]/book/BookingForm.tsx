"use client";

import { useActionState, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createBookingAction } from "@/features/bookings/actions";
import { formKey, type ListingFormState as FormState } from "@/features/listings/formState";

function newKeyStore() {
  const key = crypto.randomUUID();
  return { subscribe: () => () => {}, get: () => key };
}

export function BookingForm({
  locale,
  listingId,
  minDate,
  timezone,
}: {
  locale: string;
  listingId: string;
  minDate: string;
  timezone: string;
}) {
  // Generated in the browser when the form mounts (never in the server
  // payload, which the router may cache). The state lives outside the <form>,
  // which remounts after a failed submit, so a retry reuses the same key.
  // useSyncExternalStore serves "" on the server and during hydration (no
  // mismatch) and the client key afterwards; submit is disabled until then.
  const [store] = useState(newKeyStore);
  const idempotencyKey = useSyncExternalStore(store.subscribe, store.get, () => "");
  const [state, action, pending] = useActionState(createBookingAction, null as FormState);
  const e = state?.echo;
  const fieldError = (name: string) =>
    state && !state.ok && state.field === name ? (
      <p role="alert" className="text-sm text-destructive">
        {state.error}
      </p>
    ) : null;
  const formError = state && !state.ok && !state.field ? state.error : null;

  return (
    <form key={formKey(state)} action={action} className="flex flex-col gap-5">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="listingId" value={listingId} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="preferredDate">Preferred date</Label>
        <Input
          id="preferredDate"
          name="preferredDate"
          type="date"
          required
          min={minDate}
          defaultValue={e?.preferredDate ?? ""}
        />
        <p className="text-sm text-muted-foreground">Dates follow the vendor&apos;s time zone ({timezone}).</p>
        {fieldError("preferredDate")}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="preferredTime">Preferred time (optional)</Label>
        <Input id="preferredTime" name="preferredTime" type="time" defaultValue={e?.preferredTime ?? ""} />
        {fieldError("preferredTime")}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="contactPhone">Phone (optional)</Label>
        <Input
          id="contactPhone"
          name="contactPhone"
          type="tel"
          maxLength={30}
          defaultValue={e?.contactPhone ?? ""}
        />
        {fieldError("contactPhone")}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="notes">Notes (optional)</Label>
        <Textarea id="notes" name="notes" rows={4} maxLength={1000} defaultValue={e?.notes ?? ""} />
        {fieldError("notes")}
      </div>
      {formError ? (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      ) : null}
      <Button type="submit" disabled={pending || !idempotencyKey} className="self-start">
        {pending ? "Sending..." : "Send request"}
      </Button>
    </form>
  );
}
