import { describe, expect, it } from "vitest";
import { nextFormState } from "@/lib/form-state";
import { CREATE_VENDOR_FIELDS, PROFILE_FIELDS, SERVICE_AREA_FIELDS } from "./formFields";

const fail = { ok: false, error: "Choose a valid time zone.", field: "timezone" } as const;
const NEVER_ECHOED = ["locale", "areaId", "id", "vendorId", "userId", "status", "role"];

function roundTrip(keys: readonly string[]) {
  const fd = new FormData();
  const sent: Record<string, string> = {};
  keys.forEach((k, i) => {
    sent[k] = i % 2 ? ` typed ${k} <i>${i}</i> ` : "";
    fd.set(k, sent[k]);
  });
  for (const k of NEVER_ECHOED) fd.set(k, "must-not-echo");
  return { sent, state: nextFormState(fail, fd, keys) };
}

describe.each([
  ["create vendor", CREATE_VENDOR_FIELDS],
  ["vendor profile", PROFILE_FIELDS],
  ["service area", SERVICE_AREA_FIELDS],
])("%s form whitelist", (_name, keys) => {
  it("echoes every submitted field unchanged", () => {
    const { sent, state } = roundTrip(keys);
    expect(state).toEqual({ ...fail, echo: sent });
  });

  it("never echoes ids, locale, status or role", () => {
    const { state } = roundTrip(keys);
    for (const k of NEVER_ECHOED) expect(state?.echo).not.toHaveProperty(k);
  });
});

describe("create vendor whitelist contents", () => {
  it("covers the text inputs, the on-site checkbox and the four area inputs", () => {
    expect([...CREATE_VENDOR_FIELDS].sort()).toEqual(
      [
        "displayName",
        "slug",
        "description",
        "timezone",
        "worksOnSite",
        "areaCountry",
        "areaCity",
        "areaPostalCode",
        "areaRadiusKm",
      ].sort(),
    );
  });

  it("omits an unticked checkbox, which the form reads as unchecked", () => {
    const fd = new FormData();
    fd.set("displayName", "Studio");
    expect(nextFormState(fail, fd, CREATE_VENDOR_FIELDS)?.echo).toEqual({ displayName: "Studio" });
  });
});

describe("profile whitelist contents", () => {
  it("covers every profile input", () => {
    expect([...PROFILE_FIELDS].sort()).toEqual(
      [
        "displayName",
        "slug",
        "tagline",
        "description",
        "timezone",
        "contactEmail",
        "contactPhone",
        "websiteUrl",
        "instagramUrl",
      ].sort(),
    );
  });

  it("covers the four service-area inputs", () => {
    expect([...SERVICE_AREA_FIELDS].sort()).toEqual(
      ["areaCountry", "areaCity", "areaPostalCode", "areaRadiusKm"].sort(),
    );
  });
});
