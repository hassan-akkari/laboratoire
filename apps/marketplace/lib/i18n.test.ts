import { describe, expect, it } from "vitest";
import { isLocale, localePath, t } from "./i18n";

describe("i18n", () => {
  it("recognises only shipped locales", () => {
    expect(isLocale("en")).toBe(true);
    expect(isLocale("xx")).toBe(false);
  });

  it("prefixes paths with the locale", () => {
    expect(localePath("en", "/vendor")).toBe("/en/vendor");
    expect(localePath("en", "/")).toBe("/en");
  });

  it("looks up dictionary strings", () => {
    expect(t("en", "nav.signIn")).toBe("Sign in");
  });
});
