import { getSessionCookie } from "better-auth/cookies";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { authGateRedirect } from "./lib/auth-gate";
import { localeRedirectTarget } from "./lib/locale-redirect";

// 1. Redirects any page request lacking a locale prefix to the default locale.
// 2. Sends signed-out requests for vendor/admin/account pages to sign-in. That
//    check is cookie PRESENCE only; server-side guards re-validate the session.
// Both decisions live in pure helpers (lib/*) so they can be unit-tested.
export default function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const localeTarget = localeRedirectTarget(pathname, search);
  if (localeTarget) {
    const url = request.nextUrl.clone();
    url.pathname = localeTarget.split("?")[0];
    url.search = search;
    return NextResponse.redirect(url, 307);
  }

  const gateTarget = authGateRedirect(
    pathname,
    search,
    getSessionCookie(request) !== null,
  );
  if (gateTarget) {
    const url = request.nextUrl.clone();
    const [path, query] = gateTarget.split("?");
    url.pathname = path;
    url.search = `?${query}`;
    return NextResponse.redirect(url, 307);
  }

  return NextResponse.next();
}

// Whole-segment exclusions: `/api`, `/_next` and their sub-paths only.
export const config = {
  matcher: ["/((?!(?:api|_next)(?:/|$)).*)"],
};
