import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  it("falls back to / for unsafe values", () => {
    for (const bad of [
      "//evil.example",
      "/\\evil.example",
      "https://evil.example",
      "",
      null,
      undefined,
      "javascript:alert(1)",
      "evil",
      "/a\\b",
      "/a\nb",
      "/a\u0000b",
    ]) {
      expect(safeNext(bad)).toBe("/");
    }
  });
  it("keeps same-origin paths", () => {
    expect(safeNext("/en/vendor?tab=1")).toBe("/en/vendor?tab=1");
    expect(safeNext("/")).toBe("/");
  });
});
