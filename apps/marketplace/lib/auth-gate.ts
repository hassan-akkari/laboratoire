import { isLocale, localePath } from "./i18n";

const PROTECTED_SEGMENTS = new Set(["vendor", "admin", "account"]);

// Where a signed-out request to a protected area must go, or null to let it
// through. PRESENCE-ONLY: this checks that a session cookie exists, nothing
// more. It is never the only check; every page re-validates the session
// server-side through lib/authz.ts.
// Whole-segment match: `/en/vendors` is not covered by the `vendor` rule.
export function authGateRedirect(
  pathname: string,
  search: string,
  hasSessionCookie: boolean,
): string | null {
  if (hasSessionCookie) return null;
  const [, locale = "", area = ""] = pathname.split("/");
  if (!isLocale(locale) || !PROTECTED_SEGMENTS.has(area)) return null;
  return `${localePath(locale, "/sign-in")}?next=${encodeURIComponent(pathname + search)}`;
}
