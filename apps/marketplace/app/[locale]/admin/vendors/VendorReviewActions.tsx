"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { reviewVendorAction } from "@/features/admin/actions";
import type { ReviewFormState } from "@/features/admin/types";

type Status = "draft" | "pending_review" | "approved" | "suspended" | "rejected";

/** One decision form. The note field keeps what was typed after a failed submit. */
function Decision({
  locale,
  vendorId,
  to,
  label,
  noteRequired,
  destructive = false,
}: {
  locale: string;
  vendorId: string;
  to: "approved" | "rejected" | "suspended";
  label: string;
  noteRequired: boolean;
  destructive?: boolean;
}) {
  const [state, action, pending] = useActionState(
    reviewVendorAction,
    null as ReviewFormState,
  );
  const failed = state && !state.ok ? state : null;
  return (
    <form
      action={action}
      key={failed ? `echo:${failed.error ?? ""}:${failed.note ?? ""}` : "initial"}
      className="flex flex-col gap-2"
    >
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="vendorId" value={vendorId} />
      <input type="hidden" name="to" value={to} />
      {noteRequired ? (
        <Textarea
          name="note"
          required
          maxLength={1000}
          rows={2}
          aria-label={`Note for ${label.toLowerCase()}`}
          placeholder="Note (required)"
          defaultValue={failed?.note ?? ""}
        />
      ) : null}
      {failed?.error ? (
        <p role="alert" className="text-sm text-destructive">
          {failed.error}
        </p>
      ) : null}
      <Button
        type="submit"
        size="sm"
        variant={destructive ? "destructive" : "default"}
        disabled={pending}
      >
        {label}
      </Button>
    </form>
  );
}

export function VendorReviewActions({
  locale,
  vendorId,
  status,
}: {
  locale: string;
  vendorId: string;
  status: Status;
}) {
  if (status === "pending_review") {
    return (
      <div className="flex flex-col gap-3">
        <Decision locale={locale} vendorId={vendorId} to="approved" label="Approve" noteRequired={false} />
        <Decision locale={locale} vendorId={vendorId} to="rejected" label="Reject" noteRequired destructive />
      </div>
    );
  }
  if (status === "approved") {
    return (
      <Decision locale={locale} vendorId={vendorId} to="suspended" label="Suspend" noteRequired destructive />
    );
  }
  if (status === "suspended") {
    return (
      <Decision locale={locale} vendorId={vendorId} to="approved" label="Reinstate" noteRequired={false} />
    );
  }
  return <span className="text-sm text-muted-foreground">No actions</span>;
}
