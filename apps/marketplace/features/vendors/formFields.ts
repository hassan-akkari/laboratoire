// Plain module: which submitted fields each vendor form gets back after a
// failed save (see lib/form-state.ts). Never ids, the locale, status or role.

export const SERVICE_AREA_FIELDS = [
  "areaCountry",
  "areaCity",
  "areaPostalCode",
  "areaRadiusKm",
] as const;

export const CREATE_VENDOR_FIELDS = [
  "displayName",
  "slug",
  "description",
  "timezone",
  // A ticked checkbox submits "on"; an unticked one is absent and reads as unchecked.
  "worksOnSite",
  ...SERVICE_AREA_FIELDS,
] as const;

export const PROFILE_FIELDS = [
  "displayName",
  "slug",
  "tagline",
  "description",
  "timezone",
  "contactEmail",
  "contactPhone",
  "websiteUrl",
  "instagramUrl",
] as const;
