import { describe, expect, it } from "vitest";
import { RESERVED_SLUGS, cityKey, isValidSlug, slugify } from "./slug";

describe("slugify", () => {
  it("lowercases, strips diacritics and punctuation", () => {
    expect(slugify("Studio Élan!")).toBe("studio-elan");
  });
  it("collapses runs and trims dashes", () => {
    expect(slugify("  --Hello   World--  ")).toBe("hello-world");
  });
});

describe("isValidSlug", () => {
  it("accepts well-formed slugs", () => {
    expect(isValidSlug("studio-elan")).toBe(true);
    expect(isValidSlug("abc")).toBe(true);
  });
  it("rejects reserved slugs", () => {
    for (const r of RESERVED_SLUGS) expect(isValidSlug(r)).toBe(false);
    expect(isValidSlug("admin")).toBe(false);
  });
  it("rejects bad length", () => {
    expect(isValidSlug("ab")).toBe(false);
    expect(isValidSlug("a".repeat(60))).toBe(true);
    expect(isValidSlug("a".repeat(61))).toBe(false);
  });
  it("rejects bad format", () => {
    for (const bad of ["Studio", "-abc", "abc-", "a--b", "a_b", "a b"]) {
      expect(isValidSlug(bad)).toBe(false);
    }
  });
});

describe("cityKey", () => {
  it("normalises case, diacritics and whitespace", () => {
    expect(cityKey(" Zürich ")).toBe("zurich");
    expect(cityKey("ZURICH")).toBe("zurich");
    expect(cityKey("São  Paulo")).toBe("sao paulo");
  });
});
