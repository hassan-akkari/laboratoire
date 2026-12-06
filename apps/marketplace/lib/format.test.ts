import { describe, expect, it } from "vitest";
import { formatPrice } from "./format";

const base = { priceFromMinor: null, priceToMinor: null, currency: "EUR" };

describe("formatPrice", () => {
  it("fixed", () => {
    expect(formatPrice({ ...base, priceModel: "fixed", priceFromMinor: 4500 }, "en")).toBe("€45.00");
  });
  it("from", () => {
    expect(formatPrice({ ...base, priceModel: "from", priceFromMinor: 4500 }, "en")).toBe("from €45.00");
  });
  it("range", () => {
    expect(
      formatPrice({ ...base, priceModel: "range", priceFromMinor: 4500, priceToMinor: 9000 }, "en"),
    ).toBe("€45.00 – €90.00");
  });
  it("range without upper bound falls back to from", () => {
    expect(formatPrice({ ...base, priceModel: "range", priceFromMinor: 4500 }, "en")).toBe("from €45.00");
  });
  it("quote", () => {
    expect(formatPrice({ ...base, priceModel: "quote" }, "en")).toBe("On request");
  });
  it("other currency", () => {
    const s = formatPrice({ ...base, priceModel: "fixed", priceFromMinor: 12000, currency: "CHF" }, "en");
    expect(s).toContain("120.00");
    expect(s).toContain("CHF");
  });
});
