import { describe, expect, it } from "vitest";
import { authGateRedirect } from "./auth-gate";

describe("authGateRedirect", () => {
  it.each([
    ["/en/vendor", "", "/en/sign-in?next=%2Fen%2Fvendor"],
    ["/en/vendor/listings/new", "?step=2", "/en/sign-in?next=%2Fen%2Fvendor%2Flistings%2Fnew%3Fstep%3D2"],
    ["/en/admin", "", "/en/sign-in?next=%2Fen%2Fadmin"],
    ["/en/admin/vendors", "", "/en/sign-in?next=%2Fen%2Fadmin%2Fvendors"],
    ["/en/account", "", "/en/sign-in?next=%2Fen%2Faccount"],
  ])("sends signed-out %s%s to %s", (pathname, search, expected) => {
    expect(authGateRedirect(pathname, search, false)).toBe(expected);
  });

  it.each(["/en/vendor", "/en/admin/vendors", "/en/account"])(
    "lets %s through when a session cookie is present",
    (pathname) => {
      expect(authGateRedirect(pathname, "", true)).toBeNull();
    },
  );

  // Whole-segment match: a sibling path that merely starts with a rule is public.
  it.each([
    "/en",
    "/en/vendors",
    "/en/vendor-terms",
    "/en/administrators",
    "/en/accounts",
    "/en/sign-in",
    "/en/sell",
    "/vendor",
    "/xx/vendor",
  ])("never gates %s", (pathname) => {
    expect(authGateRedirect(pathname, "", false)).toBeNull();
  });
});
