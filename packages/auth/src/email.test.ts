import { describe, expect, it } from "vitest";
import { normalizeEmail } from "./email";

describe("normalizeEmail", () => {
  it("trims and lower-cases", () => {
    expect(normalizeEmail("  Anna@Example.COM ")).toBe("anna@example.com");
  });
  it("leaves an already normal address unchanged", () => {
    expect(normalizeEmail("test@example.com")).toBe("test@example.com");
  });
});
