import { describe, expect, it } from "vitest";
import { localeRedirectTarget } from "./locale-redirect";

describe("localeRedirectTarget", () => {
  it.each([
    ["/", "", "/en"],
    ["/foo", "?x=1", "/en/foo?x=1"],
    ["/enx", "", "/en/enx"],
    ["/apiary", "", "/en/apiary"],
    ["/_nextfoo", "", "/en/_nextfoo"],
  ])("redirects %s%s to %s", (pathname, search, expected) => {
    expect(localeRedirectTarget(pathname, search)).toBe(expected);
  });

  it.each(["/en", "/en/x", "/api/auth/x", "/_next/static/a.js", "/favicon.ico"])(
    "passes %s through",
    (pathname) => {
      expect(localeRedirectTarget(pathname, "")).toBeNull();
    },
  );
});
