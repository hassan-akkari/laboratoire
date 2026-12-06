"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { setListingStatusAction } from "@/features/listings/actions";
import type { FormState } from "@/features/listings/types";

type Status = "draft" | "published" | "paused" | "removed" | "archived";

const OPTIONS: Partial<Record<Status, { to: string; label: string }[]>> = {
  draft: [
    { to: "published", label: "Publish" },
    { to: "archived", label: "Archive" },
  ],
  published: [
    { to: "paused", label: "Pause" },
    { to: "archived", label: "Archive" },
  ],
  paused: [
    { to: "published", label: "Publish" },
    { to: "archived", label: "Archive" },
  ],
  archived: [{ to: "draft", label: "Restore as draft" }],
};

export function ListingRowActions({
  locale,
  listingId,
  status,
  canEdit,
}: {
  locale: string;
  listingId: string;
  status: Status;
  canEdit: boolean;
}) {
  const [state, action, pending] = useActionState(setListingStatusAction, null as FormState);
  const options = canEdit ? (OPTIONS[status] ?? []) : [];
  if (options.length === 0) return null;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="listingId" value={listingId} />
      {options.map((o) => (
        <Button
          key={o.to}
          type="submit"
          name="to"
          value={o.to}
          size="sm"
          variant={o.to === "archived" ? "outline" : "default"}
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
