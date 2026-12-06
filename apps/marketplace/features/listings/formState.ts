import type { Result } from "@/lib/authz-core";

// Pure helpers (no next/* imports) so the echo behaviour is unit-testable.
// React 19 resets uncontrolled fields after a <form action> completes, so a
// failed submit hands the submitted strings back and the form re-renders them.

export const MEDIA_ROWS = 12;

export const LISTING_FIELDS = [
  "title",
  "slug",
  "summary",
  "description",
  "categoryId",
  "priceModel",
  "priceFrom",
  "priceTo",
  "currency",
  "delivery",
  "durationMin",
] as const;

export const MEDIA_FIELDS: string[] = [
  "cover",
  ...Array.from({ length: MEDIA_ROWS }, (_, i) => [`mediaUrl_${i}`, `mediaAlt_${i}`]).flat(),
];

export type ListingFormState = {
  ok: boolean;
  error?: string;
  field?: string;
  /** Raw strings the user submitted, only present on a failed submit. */
  echo?: Record<string, string>;
} | null;

/** Copies exactly the named string fields of a submitted form. */
export function pickFields(fd: FormData, keys: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of keys) {
    const v = fd.get(k);
    if (typeof v === "string") out[k] = v;
  }
  return out;
}

/** The next form state: success stays bare, failure carries the submitted values. */
export function nextFormState(
  res: Result<unknown>,
  fd: FormData,
  keys: readonly string[],
): ListingFormState {
  if (res.ok) return { ok: true };
  return { ok: false, error: res.error, field: res.field, echo: pickFields(fd, keys) };
}

/** Key that changes with every failed state so the form remounts with the echo. */
export function formKey(state: ListingFormState): string {
  return state?.echo ? `echo:${state.error ?? ""}:${JSON.stringify(state.echo)}` : "initial";
}
