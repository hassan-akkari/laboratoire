// Form state shared by every form that posts to a server action.
// Pure helpers (no next/* imports) so the echo behaviour is unit-testable.
//
// React 19 resets uncontrolled fields after a <form action> completes, so a
// failed submit hands the submitted strings back (`echo`) and the form remounts
// (`formKey`) with them as default values. Each form passes its own whitelist
// of field names; ids and the locale are never on one.

export type FormState = {
  ok: boolean;
  error?: string;
  field?: string;
  /** Raw strings the user submitted, only present on a failed submit. */
  echo?: Record<string, string>;
} | null;

/** What an action or service hands back: success, or a message for one field or the form. */
export type FormOutcome = { ok: true } | { ok: false; error: string; field?: string };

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
  res: FormOutcome,
  fd: FormData,
  keys: readonly string[],
): FormState {
  if (res.ok) return { ok: true };
  return { ok: false, error: res.error, field: res.field, echo: pickFields(fd, keys) };
}

/** Key that changes with every failed state so the form remounts with the echo. */
export function formKey(state: FormState): string {
  return state?.echo ? `echo:${state.error ?? ""}:${JSON.stringify(state.echo)}` : "initial";
}
