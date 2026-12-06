import { safeNext } from "@laboratoire/auth";
import { describe, expect, it } from "vitest";
import { SIGN_IN_NOTICES, signInHref, signInReason } from "./sign-in-target";

const parse = (href: string) => new URL(href, "http://localhost:3003");

describe("signInHref", () => {
  it("carries next and the passkey reason for the admin redirect", () => {
    const href = signInHref("en", { next: "/en/admin", reason: "passkey-required" });
    const url = parse(href);
    expect(url.pathname).toBe("/en/sign-in");
    expect(url.searchParams.get("reason")).toBe("passkey-required");
    // The sign-in page passes `next` through safeNext; the admin path survives it.
    expect(safeNext(url.searchParams.get("next"))).toBe("/en/admin");
  });

  it("carries next alone when there is no reason", () => {
    const url = parse(signInHref("en", { next: "/en/account" }));
    expect(url.searchParams.get("next")).toBe("/en/account");
    expect(url.searchParams.has("reason")).toBe(false);
  });

  it("encodes next so a query string inside it stays inside it", () => {
    const url = parse(signInHref("en", { next: "/en/c/plumbing?city=Zurich&x=1" }));
    expect(url.searchParams.get("next")).toBe("/en/c/plumbing?city=Zurich&x=1");
    expect(url.searchParams.has("x")).toBe(false);
  });
});

describe("signInReason", () => {
  it("accepts only the fixed allow-list", () => {
    expect(signInReason("passkey-required")).toBe("passkey-required");
    for (const bad of [
      undefined,
      "",
      "PASSKEY-REQUIRED",
      "passkey-required ",
      "<script>alert(1)</script>",
      "toString",
      "__proto__",
      ["passkey-required"],
    ]) {
      expect(signInReason(bad)).toBeNull();
    }
  });

  it("has fixed notice text for every allowed reason", () => {
    expect(SIGN_IN_NOTICES["passkey-required"]).toMatch(/passkey/i);
  });
});
