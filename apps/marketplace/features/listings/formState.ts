// Plain module (no "use client", no "use server"): the listing form's field
// whitelists and empty defaults, shared by the actions, the client forms and
// the server pages. The echo helpers themselves live in `lib/form-state.ts`.

export const MEDIA_ROWS = 12;

export const LISTING_FIELDS = [
  "title",
  "slug",
  "summary",
  "description",
  "categoryId",
  "priceModel",
  "priceFrom",
  "priceTo",
  "currency",
  "delivery",
  "durationMin",
] as const;

export const MEDIA_FIELDS: string[] = [
  "cover",
  ...Array.from({ length: MEDIA_ROWS }, (_, i) => [`mediaUrl_${i}`, `mediaAlt_${i}`]).flat(),
];

export type ListingFormValues = Record<(typeof LISTING_FIELDS)[number], string>;

export const EMPTY_LISTING: ListingFormValues = {
  title: "",
  slug: "",
  summary: "",
  description: "",
  categoryId: "",
  priceModel: "fixed",
  priceFrom: "",
  priceTo: "",
  currency: "EUR",
  delivery: "onsite",
  durationMin: "",
};
