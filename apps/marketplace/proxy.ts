import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { localeRedirectTarget } from "./lib/locale-redirect";

// Redirects any page request lacking a locale prefix to the default locale.
// The decision lives in lib/locale-redirect.ts so it can be unit-tested.
export default function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const target = localeRedirectTarget(pathname, search);
  if (!target) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = target.split("?")[0];
  url.search = search;
  return NextResponse.redirect(url, 307);
}

// Whole-segment exclusions: `/api`, `/_next` and their sub-paths only.
export const config = {
  matcher: ["/((?!(?:api|_next)(?:/|$)).*)"],
};
