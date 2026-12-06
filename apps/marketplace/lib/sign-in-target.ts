import { localePath, type Locale } from "./i18n";

// Pure (no next/* imports) so the redirect target and the reason allow-list
// are unit-tested. The sign-in page renders only the fixed text below, never
// anything taken from the URL.

export const SIGN_IN_NOTICES = {
  "passkey-required":
    "The admin area needs a passkey sign-in. You are signed in with an email code: sign in with your passkey to continue.",
} as const;

export type SignInReason = keyof typeof SIGN_IN_NOTICES;

/** The reason from `?reason=`, or null unless it is exactly an allowed value. */
export function signInReason(v: unknown): SignInReason | null {
  return typeof v === "string" && Object.hasOwn(SIGN_IN_NOTICES, v) ? (v as SignInReason) : null;
}

/** `/{locale}/sign-in?next=…[&reason=…]`. `next` is still checked by safeNext on the page. */
export function signInHref(
  locale: Locale,
  { next, reason }: { next: string; reason?: SignInReason },
): string {
  const q = new URLSearchParams({ next });
  if (reason) q.set("reason", reason);
  return `${localePath(locale, "/sign-in")}?${q.toString()}`;
}
