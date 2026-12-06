import { describe, expect, it } from "vitest";
import { todayInZone } from "@/features/bookings/schemas";
import { isValidTimeZone, timezoneSchema } from "./schemas";

// Browsers suggest these, but Intl.supportedValuesOf("timeZone") on Node 24 lacks them.
const BROWSER_SUGGESTED = ["UTC", "Europe/Kyiv", "Asia/Kolkata"];

describe("vendor time zone", () => {
  it.each(BROWSER_SUGGESTED)("accepts %s", (tz) => {
    expect(isValidTimeZone(tz)).toBe(true);
    expect(timezoneSchema.safeParse(tz).success).toBe(true);
  });

  it("accepts ordinary IANA zones", () => {
    for (const tz of ["Europe/Zurich", "America/Argentina/Buenos_Aires", "Etc/GMT+5"]) {
      expect(timezoneSchema.safeParse(tz).success).toBe(true);
    }
  });

  it.each([
    ["an unknown zone", "Not/AZone"],
    ["an empty value", ""],
    ["blank", "   "],
    ["an over-long string", `Europe/${"A".repeat(80)}`],
    ["a bare offset", "+01:00"],
  ])("rejects %s", (_label, tz) => {
    expect(isValidTimeZone(tz)).toBe(false);
    expect(timezoneSchema.safeParse(tz).success).toBe(false);
  });

  it.each(BROWSER_SUGGESTED)("still gives the vendor's calendar day in %s", (tz) => {
    const now = new Date("2030-01-14T23:30:00Z");
    const expected = tz === "UTC" ? "2030-01-14" : "2030-01-15";
    expect(todayInZone(now, tz)).toBe(expected);
  });
});
