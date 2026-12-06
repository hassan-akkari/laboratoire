import { describe, expect, it, vi } from "vitest";
import { MIN_SECRET_LENGTH, envValue, resolveAuthSecret } from "./auth-env";

const GOOD = "a".repeat(MIN_SECRET_LENGTH);
const EPHEMERAL = "e".repeat(64);
const ephemeral = () => EPHEMERAL;

describe("resolveAuthSecret", () => {
  it("refuses an empty, missing, blank or short secret when a database is configured", () => {
    for (const bad of [undefined, "", "   ", "short", "a".repeat(MIN_SECRET_LENGTH - 1)]) {
      expect(() => resolveAuthSecret(bad, true, ephemeral)).toThrow(/BETTER_AUTH_SECRET/);
    }
  });

  it("never falls back to a generated secret when a database is configured", () => {
    const make = vi.fn(ephemeral);
    expect(() => resolveAuthSecret(undefined, true, make)).toThrow();
    expect(make).not.toHaveBeenCalled();
  });

  it("names the variable but never echoes the value", () => {
    const secretish = "do-not-print-me";
    expect(() => resolveAuthSecret(secretish, true, ephemeral)).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining(secretish) }),
    );
  });

  it("does not throw without a database (build, Better Auth CLI without env)", () => {
    expect(() => resolveAuthSecret(undefined, false, ephemeral)).not.toThrow();
    expect(() => resolveAuthSecret("", false, ephemeral)).not.toThrow();
    expect(() => resolveAuthSecret("short", false, ephemeral)).not.toThrow();
  });

  it("uses the ephemeral value, not an empty string, when unset without a database", () => {
    expect(resolveAuthSecret(undefined, false, ephemeral)).toBe(EPHEMERAL);
    expect(resolveAuthSecret("", false, ephemeral)).toBe(EPHEMERAL);
  });

  it("passes a secret of at least 32 characters through", () => {
    expect(MIN_SECRET_LENGTH).toBe(32);
    expect(resolveAuthSecret(GOOD, true, ephemeral)).toBe(GOOD);
    expect(resolveAuthSecret(GOOD, false, ephemeral)).toBe(GOOD);
  });

  it("measures length after trimming", () => {
    expect(() =>
      resolveAuthSecret(`   ${"a".repeat(MIN_SECRET_LENGTH - 1)}   `, true, ephemeral),
    ).toThrow();
  });
});

describe("envValue", () => {
  it("treats empty and blank strings as unset", () => {
    expect(envValue(undefined)).toBeUndefined();
    expect(envValue("")).toBeUndefined();
    expect(envValue("   ")).toBeUndefined();
  });

  it("returns a set value trimmed", () => {
    expect(envValue(" http://localhost:3003 ")).toBe("http://localhost:3003");
  });

  it("lets ?? fall back for an empty BETTER_AUTH_URL", () => {
    const url = envValue("") ?? "http://localhost:3003";
    expect(() => new URL(url)).not.toThrow();
  });
});
