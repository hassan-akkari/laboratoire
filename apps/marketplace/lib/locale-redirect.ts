import { DEFAULT_LOCALE, isLocale } from "./i18n";

// Returns the path (with query string) a request should be redirected to so it
// carries a locale prefix, or null when it must pass through untouched.
// API routes, Next internals and files with an extension are never redirected.
export function localeRedirectTarget(
  pathname: string,
  search: string,
): string | null {
  const first = pathname.split("/")[1] ?? "";

  if (
    isLocale(first) ||
    first === "api" ||
    first === "_next" ||
    /\.[^/]+$/.test(pathname)
  ) {
    return null;
  }

  return `/${DEFAULT_LOCALE}${pathname === "/" ? "" : pathname}${search}`;
}
