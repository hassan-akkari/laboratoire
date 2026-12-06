"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { replaceMediaAction } from "@/features/listings/actions";
import { MEDIA_ROWS as ROWS } from "@/features/listings/formState";
import { formKey, type FormState } from "@/lib/form-state";

type Item = { url: string; alt: string | null; isCover: boolean };

export function MediaEditor({
  locale,
  listingId,
  media,
  canEdit,
}: {
  locale: string;
  listingId: string;
  media: Item[];
  canEdit: boolean;
}) {
  const [state, action, pending] = useActionState(replaceMediaAction, null as FormState);
  const echo = state?.echo;
  const coverIndex = Math.max(
    0,
    media.findIndex((m) => m.isCover),
  );

  return (
    <form key={formKey(state)} action={action} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="listingId" value={listingId} />
      <p className="text-sm text-muted-foreground">
        Add up to {ROWS} images by https:// address. Images are shown in the order below; pick one
        as the cover. Leave a row empty to skip it.
      </p>
      <fieldset disabled={!canEdit} className="flex flex-col gap-4">
        {Array.from({ length: ROWS }, (_, i) => {
          const item = media[i];
          return (
            <div key={i} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`mediaUrl_${i}`}>Image {i + 1} URL</Label>
                <Input
                  id={`mediaUrl_${i}`}
                  name={`mediaUrl_${i}`}
                  type="url"
                  maxLength={2048}
                  placeholder="https://"
                  defaultValue={echo?.[`mediaUrl_${i}`] ?? item?.url ?? ""}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`mediaAlt_${i}`}>Description</Label>
                <Input
                  id={`mediaAlt_${i}`}
                  name={`mediaAlt_${i}`}
                  maxLength={200}
                  defaultValue={echo?.[`mediaAlt_${i}`] ?? item?.alt ?? ""}
                />
              </div>
              <label className="flex items-center gap-2 pb-2 text-sm">
                <input
                  type="radio"
                  name="cover"
                  value={String(i)}
                  defaultChecked={
                    echo ? echo.cover === String(i) : media.length > 0 && i === coverIndex
                  }
                />
                Cover
              </label>
            </div>
          );
        })}
      </fieldset>
      {state && !state.ok ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
      {state?.ok ? (
        <p role="status" className="text-sm">
          Images saved.
        </p>
      ) : null}
      {canEdit ? (
        <Button type="submit" disabled={pending} className="self-start">
          {pending ? "Saving..." : "Save images"}
        </Button>
      ) : null}
    </form>
  );
}
